import { createClient } from 'npm:@supabase/supabase-js@2';

type DueSchedule = { schedule_id: string; client_org_id: string; frequency: 'weekly' | 'monthly'; day_of_week: number | null; day_of_month: number | null; send_hour: number; timezone: string; recipient_ids: string[] };
type Profile = { id: string; email: string; full_name: string | null };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const esc = (value: string) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
function dateParts(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const get = (key: string) => parts.find((p) => p.type === key)?.value ?? '01';
  return { year: Number(get('year')), month: Number(get('month')), day: Number(get('day')) };
}
function periodFor(frequency: 'weekly' | 'monthly', timezone: string, now = new Date()) {
  const local = dateParts(now, timezone);
  if (frequency === 'monthly') {
    const end = new Date(Date.UTC(local.year, local.month - 1, 0));
    const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1));
    return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
  }
  const today = new Date(Date.UTC(local.year, local.month - 1, local.day));
  const weekday = today.getUTCDay() || 7;
  const monday = new Date(today); monday.setUTCDate(today.getUTCDate() - weekday - 6);
  const sunday = new Date(monday); sunday.setUTCDate(monday.getUTCDate() + 6);
  return { from: monday.toISOString().slice(0, 10), to: sunday.toISOString().slice(0, 10) };
}
function zonedLocalToUtc(year: number, month: number, day: number, hour: number, timezone: string) {
  const guess = new Date(Date.UTC(year, month - 1, day, hour));
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(guess);
  const get = (key: string) => Number(parts.find((p) => p.type === key)?.value ?? 0);
  const represented = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  const wanted = Date.UTC(year, month - 1, day, hour);
  return new Date(guess.getTime() + wanted - represented);
}
function nextRun(schedule: DueSchedule, now = new Date()) {
  const current = dateParts(now, schedule.timezone);
  const start = new Date(Date.UTC(current.year, current.month - 1, current.day));
  for (let offset = 1; offset <= 35; offset++) {
    const candidate = new Date(start); candidate.setUTCDate(start.getUTCDate() + offset);
    const weekday = candidate.getUTCDay() || 7;
    const matches = schedule.frequency === 'weekly'
      ? weekday === schedule.day_of_week
      : candidate.getUTCDate() === schedule.day_of_month;
    if (matches) return zonedLocalToUtc(candidate.getUTCFullYear(), candidate.getUTCMonth() + 1, candidate.getUTCDate(), schedule.send_hour, schedule.timezone).toISOString();
  }
  return new Date(now.getTime() + 7 * 86400000).toISOString();
}
Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const url = Deno.env.get('SUPABASE_URL'); const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const appId = Deno.env.get('ONESIGNAL_APP_ID'); const restKey = Deno.env.get('ONESIGNAL_REST_API_KEY');
  if (!url || !key || !appId || !restKey) return json({ error: 'report_delivery_not_configured' }, 503);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const secret = req.headers.get('x-report-schedule-secret') ?? '';
  const { data: valid } = await admin.rpc('is_report_schedule_worker_secret', { p_secret: secret });
  if (valid !== true) return json({ error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => ({}));
  if (body?.mode !== 'scheduled') return json({ error: 'invalid_mode' }, 400);
  const { data: schedules, error } = await admin.rpc('claim_due_report_schedules', { p_limit: 10 });
  if (error) return json({ error: 'schedule_claim_failed' }, 500);
  let sent = 0; let failed = 0; let skipped = 0;
  for (const schedule of (schedules ?? []) as DueSchedule[]) {
    const period = periodFor(schedule.frequency, schedule.timezone);
    const { data: run, error: runError } = await admin.from('report_schedule_runs').insert({ schedule_id: schedule.schedule_id, period_from: period.from, period_to: period.to, recipients_count: schedule.recipient_ids.length, status: 'sending' }).select('id').single();
    if (runError || !run) { failed++; await admin.from('report_schedules').update({ locked_until: null, next_run_at: new Date(Date.now() + 3600000).toISOString() }).eq('id', schedule.schedule_id); continue; }
    const { data: profiles } = schedule.recipient_ids.length ? await admin.from('profiles').select('id,email,full_name').in('id', schedule.recipient_ids) : { data: [] as Profile[] };
    const recipients = (profiles ?? []) as Profile[];
    const appUrl = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '');
    const reportUrl = `${appUrl}/`;
    const names = recipients.map((p) => p.full_name?.trim()).filter(Boolean);
    const greeting = names.length === 1 ? `Hello ${esc(names[0])},` : 'Hello, team,';
    let providerId: string | null = null; let errorMessage: string | null = null;
    if (!recipients.length) { skipped++; errorMessage = 'No recipients are selected.'; }
    else {
      try {
        const response = await fetch('https://api.onesignal.com/notifications?c=email', {
          method: 'POST', headers: { Authorization: `Key ${restKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ app_id: appId, include_aliases: { external_id: recipients.map((p) => p.id) }, target_channel: 'email',
            name: `Aderova Pulse scheduled ${schedule.frequency} report`, idempotency_key: run.id,
            email_subject: `Your ${schedule.frequency} Aderova Pulse report (${period.from} – ${period.to})`,
            email_from_name: 'Aderova Pulse',
            email_body: `<!doctype html><html><body style="margin:0;background:#F5F7FB;font-family:Arial,sans-serif;color:#182230"><table role="presentation" width="100%"><tr><td align="center" style="padding:28px 14px"><table role="presentation" width="100%" style="max-width:580px;background:#fff;border:1px solid #E5E9F0;border-radius:12px"><tr><td style="background:#101B35;padding:18px 22px;color:#fff;font-weight:800;letter-spacing:.12em">ADEROVA PULSE</td></tr><tr><td style="padding:24px"><h1 style="font-size:21px;color:#101B35">Your performance report is ready</h1><p>${greeting}</p><p>Your ${schedule.frequency} report covers <strong>${period.from}</strong> to <strong>${period.to}</strong>. Open your workspace and select Reports to review campaign performance, leads, sales and attribution for this period.</p><p style="margin:24px 0"><a href="${esc(reportUrl)}" style="padding:12px 18px;background:#3158D5;color:#fff;text-decoration:none;border-radius:8px;font-weight:600">Open report</a></p><p style="font-size:12px;color:#667085">This report was scheduled by your Aderova Pulse workspace administrator.</p></td></tr></table></td></tr></table></body></html>` })
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok && typeof result.id === 'string') { providerId = result.id; sent += recipients.length; }
        else errorMessage = `OneSignal returned HTTP ${response.status}.`;
      } catch { errorMessage = 'Unable to reach OneSignal.'; }
    }
    await admin.from('report_schedule_runs').update({ status: providerId ? 'sent' : recipients.length ? 'failed' : 'partial', sent_count: providerId ? recipients.length : 0, error_message: errorMessage, finished_at: new Date().toISOString() }).eq('id', run.id);
    await admin.from('report_schedules').update({ last_run_at: new Date().toISOString(), next_run_at: nextRun(schedule), locked_until: null }).eq('id', schedule.schedule_id);
    if (!providerId && recipients.length) failed++;
  }
  return json({ ok: failed === 0, processed: (schedules ?? []).length, sent, skipped, failed });
});
