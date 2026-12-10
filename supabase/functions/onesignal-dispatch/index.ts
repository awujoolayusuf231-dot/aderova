import { createClient } from 'npm:@supabase/supabase-js@2';

type Delivery = {
  delivery_id: string;
  user_id: string;
  channel: 'email' | 'push';
  title: string;
  body: string | null;
  category: string;
  entity_id: string | null;
  email: string | null;
  channel_enabled: boolean;
  attempts: number;
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char] as string));

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const appId = Deno.env.get('ONESIGNAL_APP_ID');
  const restApiKey = Deno.env.get('ONESIGNAL_REST_API_KEY');
  if (!supabaseUrl || !serviceKey) return json({ error: 'delivery_backend_not_configured' }, 503);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const secret = req.headers.get('x-onesignal-dispatch-secret') ?? '';
  if (!secret) return json({ error: 'unauthorized' }, 401);
  const { data: authorized, error: authError } = await admin.rpc('is_onesignal_dispatch_secret', { p_secret: secret });
  if (authError || authorized !== true) return json({ error: 'unauthorized' }, 401);
  if (!appId || !restApiKey) return json({ error: 'onesignal_not_configured' }, 503);

  const body = await req.json().catch(() => ({}));
  if (body?.mode !== 'scheduled') return json({ error: 'invalid_mode' }, 400);

  const { data: deliveries, error: claimError } = await admin.rpc('claim_onesignal_notification_deliveries', { p_limit: 25 });
  if (claimError) return json({ error: 'queue_claim_failed' }, 500);

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const delivery of (deliveries ?? []) as Delivery[]) {
    if (!delivery.channel_enabled || (delivery.channel === 'email' && !delivery.email)) {
      await admin.from('notification_deliveries').update({ status: 'skipped', last_error: 'Channel is disabled or recipient email is unavailable.', updated_at: new Date().toISOString() }).eq('id', delivery.delivery_id);
      skipped++;
      continue;
    }

    const message: Record<string, unknown> = {
      app_id: appId,
      include_aliases: { external_id: [delivery.user_id] },
      target_channel: delivery.channel,
      name: `Aderova Pulse ${delivery.category} ${delivery.channel}`,
      idempotency_key: delivery.delivery_id,
    };
    const appUrl = Deno.env.get('APP_URL')?.replace(/\/$/, '');
    if (delivery.channel === 'email') {
      const title = escapeHtml(delivery.title);
      const messageBody = escapeHtml(delivery.body ?? 'There is a new update in your Aderova Pulse workspace.');
      const link = appUrl ? `<p style="margin:24px 0 0"><a href="${escapeHtml(appUrl)}" style="display:inline-block;padding:12px 18px;border-radius:8px;background:#3158D5;color:#fff;text-decoration:none;font-weight:600">Open Aderova Pulse</a></p>` : '';
      message.email_subject = delivery.title.slice(0, 160);
      message.email_body = `<!doctype html><html><body style="margin:0;background:#F5F7FB;font-family:Arial,sans-serif;color:#182230"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 14px"><table role="presentation" width="100%" style="max-width:560px;background:#fff;border:1px solid #E5E9F0;border-radius:12px"><tr><td style="background:#101B35;padding:18px 22px;color:#fff;font-weight:800;letter-spacing:.12em">ADEROVA PULSE</td></tr><tr><td style="padding:24px"><h1 style="font-size:20px;line-height:1.3;margin:0 0 12px;color:#101B35">${title}</h1><p style="font-size:15px;line-height:1.6;margin:0">${messageBody}</p>${link}<p style="margin:24px 0 0;font-size:12px;color:#667085">You are receiving this operational update because you enabled email notifications in Aderova Pulse.</p></td></tr></table></td></tr></table></body></html>`;
      message.email_from_name = 'Aderova Pulse';
      const fromAddress = Deno.env.get('ONESIGNAL_EMAIL_FROM_ADDRESS');
      const replyToAddress = Deno.env.get('ONESIGNAL_EMAIL_REPLY_TO_ADDRESS');
      if (fromAddress) message.email_from_address = fromAddress;
      if (replyToAddress) message.email_reply_to_address = replyToAddress;
    } else {
      message.headings = { en: delivery.title.slice(0, 80) };
      message.contents = { en: (delivery.body || delivery.title).slice(0, 240) };
      if (appUrl) message.url = appUrl;
      message.data = { notification_id: delivery.delivery_id, category: delivery.category, entity_id: delivery.entity_id };
    }

    let response: Response;
    let providerResult: Record<string, unknown> = {};
    try {
      const endpoint = delivery.channel === 'email' ? 'https://api.onesignal.com/notifications?c=email' : 'https://api.onesignal.com/notifications';
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Key ${restApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(message),
      });
      providerResult = await response.json().catch(() => ({}));
    } catch (_error) {
      response = new Response(null, { status: 503 });
    }

    const now = new Date().toISOString();
    const providerId = typeof providerResult.id === 'string' ? providerResult.id : null;
    if (response.ok && providerId) {
      const { error: updateError } = await admin.from('notification_deliveries').update({
        status: 'sent', onesignal_message_id: providerId, sent_at: now, updated_at: now, last_error: null,
      }).eq('id', delivery.delivery_id);
      if (updateError) failed++; else sent++;
      continue;
    }

    if (response.ok && !providerId) {
      await admin.from('notification_deliveries').update({ status: 'skipped', last_error: 'OneSignal accepted the request but found no eligible subscription.', updated_at: now }).eq('id', delivery.delivery_id);
      skipped++;
      continue;
    }

    const providerMessage = typeof providerResult.errors === 'string'
      ? providerResult.errors
      : `OneSignal request failed with HTTP ${response.status}.`;
    const retryable = response.status === 429 || response.status >= 500;
    const canRetry = retryable && delivery.attempts < 5;
    const delayMinutes = Math.min(60, 2 ** Math.max(0, delivery.attempts - 1));
    await admin.from('notification_deliveries').update({
      status: canRetry ? 'pending' : 'failed',
      next_attempt_at: canRetry ? new Date(Date.now() + delayMinutes * 60_000).toISOString() : now,
      last_error: providerMessage.slice(0, 500), updated_at: now,
    }).eq('id', delivery.delivery_id);
    failed++;
  }

  return json({ ok: failed === 0, processed: (deliveries ?? []).length, sent, skipped, failed });
});
