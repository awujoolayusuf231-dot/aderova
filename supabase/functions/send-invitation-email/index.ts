// Sends the invitation email through OneSignal.
// The invitation itself (and its secret token) is created by the create_invitation SQL function;
// this function only delivers the link and refuses anyone who cannot see the invitation under RLS.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

const ROLE_LABELS: Record<string, string> = {
  agency_admin: 'Agency Administrator',
  agency_staff: 'Agency Staff',
  client_owner: 'Client Owner',
  client_member: 'Client Member',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const authHeader = req.headers.get('Authorization') ?? '';

    const body = await req.json().catch(() => null);
    const invitationId = body?.invitation_id;
    const token = body?.token;
    if (typeof invitationId !== 'string' || typeof token !== 'string') return json({ error: 'invalid_request' }, 400);

    // Act as the caller: Row Level Security decides whether they may see this invitation.
    const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return json({ error: 'unauthorized' }, 401);

    const { data: invitation } = await userClient
      .from('invitations')
      .select('id, email, role, organization_id, status')
      .eq('id', invitationId)
      .maybeSingle();
    if (!invitation || invitation.status !== 'pending') return json({ error: 'not_found' }, 404);

    // Service role is used only to compare the token hash, which clients can never read.
    const admin = createClient(url, serviceKey);
    const { data: secret } = await admin.from('invitations').select('token_hash').eq('id', invitationId).single();
    if (!secret || secret.token_hash !== (await sha256Hex(token))) return json({ error: 'invalid_token' }, 403);

    const oneSignalAppId = Deno.env.get('ONESIGNAL_APP_ID');
    const oneSignalRestKey = Deno.env.get('ONESIGNAL_REST_API_KEY');
    const appUrl = Deno.env.get('APP_URL');
    if (!oneSignalAppId || !oneSignalRestKey || !appUrl) return json({ sent: false, reason: 'email_not_configured' });

    const [{ data: org }, { data: inviter }] = await Promise.all([
      admin.from('organizations').select('name').eq('id', invitation.organization_id).single(),
      admin.from('profiles').select('full_name, email').eq('id', userData.user.id).single(),
    ]);
    const orgName = org?.name ?? 'Aderova Pulse';
    const inviterName = inviter?.full_name || inviter?.email || 'Your Aderova Digital contact';
    const roleLabel = ROLE_LABELS[invitation.role] ?? 'team member';
    const link = `${appUrl.replace(/\/$/, '')}/accept-invite?token=${encodeURIComponent(token)}`;

    const html = `<!doctype html><html><body style="margin:0;background:#F5F7FB;font-family:Inter,Arial,sans-serif;color:#182230">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:#fff;border:1px solid #E5E9F0;border-radius:12px">
<tr><td style="background:#101B35;padding:20px 24px;border-radius:12px 12px 0 0;color:#fff;font-weight:800;letter-spacing:.12em">ADEROVA PULSE</td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 12px;font-size:20px;color:#101B35">You're invited to ${esc(orgName)}</h1>
<p style="margin:0 0 16px;line-height:1.5">${esc(inviterName)} invited you to join <strong>${esc(orgName)}</strong> on Aderova Pulse as <strong>${esc(roleLabel)}</strong>.</p>
<p style="margin:0 0 24px"><a href="${esc(link)}" style="display:inline-block;background:#3158D5;color:#fff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">Accept invitation</a></p>
<p style="margin:0;font-size:13px;color:#667085;line-height:1.5">This link is personal to you and expires in 7 days. Sign in with this email address (${esc(invitation.email)}) to accept. Your inviter will share your initial password separately; it is never sent by email. You will be asked to change it after your first sign-in. If you already have an Aderova Pulse account, use your existing password or request a sign-in link. If you weren't expecting this, you can ignore the message.</p>
</td></tr></table>
<p style="font-size:12px;color:#667085">Aderova Digital &middot; We Build. We Market. We Measure.</p>
</td></tr></table></body></html>`;

    const emailPayload: Record<string, unknown> = {
      app_id: oneSignalAppId,
      email_to: [invitation.email],
      target_channel: 'email',
      email_subject: `${inviterName} invited you to ${orgName} on Aderova Pulse`,
      email_body: html,
      email_from_name: 'Aderova Pulse',
      idempotency_key: invitationId,
    };
    const fromAddress = Deno.env.get('ONESIGNAL_EMAIL_FROM_ADDRESS');
    const replyToAddress = Deno.env.get('ONESIGNAL_EMAIL_REPLY_TO_ADDRESS');
    if (fromAddress) emailPayload.email_from_address = fromAddress;
    if (replyToAddress) emailPayload.email_reply_to_address = replyToAddress;

    const res = await fetch('https://api.onesignal.com/notifications?c=email', {
      method: 'POST',
      headers: { Authorization: `Key ${oneSignalRestKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(emailPayload),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok || typeof result.id !== 'string') return json({ sent: false, reason: 'provider_error' });
    return json({ sent: true });
  } catch (_err) {
    return json({ error: 'internal_error' }, 500);
  }
});
