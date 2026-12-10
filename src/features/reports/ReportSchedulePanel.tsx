import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Select } from '@/components/ui/Select';
import { useAuth } from '@/features/auth/useAuth';
import { useAssignments } from '@/features/clients/api';
import { useMembers } from '@/features/team/api';
import { supabase } from '@/lib/supabase';

type Schedule = { id: string; client_org_id: string; frequency: 'weekly' | 'monthly'; day_of_week: number | null; day_of_month: number | null; send_hour: number; timezone: string; enabled: boolean; next_run_at: string; last_run_at: string | null };
type Run = { id: string; schedule_id: string; period_from: string; period_to: string; status: string; recipients_count: number; sent_count: number; error_message: string | null; started_at: string };
type Person = { id: string; name: string; email: string };

function zonedLocalToUtc(year: number, month: number, day: number, hour: number, timezone: string) {
  const guess = new Date(Date.UTC(year, month - 1, day, hour));
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(guess);
  const get = (key: string) => Number(parts.find((p) => p.type === key)?.value ?? 0);
  const represented = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return new Date(guess.getTime() + Date.UTC(year, month - 1, day, hour) - represented);
}
function nextScheduleRun(frequency: 'weekly' | 'monthly', dayOfWeek: number, dayOfMonth: number, hour: number, timezone: string) {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (key: string) => Number(parts.find((p) => p.type === key)?.value ?? 1);
  const start = new Date(Date.UTC(get('year'), get('month') - 1, get('day')));
  for (let offset = 1; offset <= 35; offset++) {
    const candidate = new Date(start); candidate.setUTCDate(start.getUTCDate() + offset);
    const weekday = candidate.getUTCDay() || 7;
    if ((frequency === 'weekly' && weekday === dayOfWeek) || (frequency === 'monthly' && candidate.getUTCDate() === dayOfMonth)) {
      return zonedLocalToUtc(candidate.getUTCFullYear(), candidate.getUTCMonth() + 1, candidate.getUTCDate(), hour, timezone).toISOString();
    }
  }
  return new Date(now.getTime() + 7 * 86400000).toISOString();
}

export function ReportSchedulePanel({ clientId, timezone }: { clientId: string | undefined; timezone: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const members = useMembers(clientId ?? '');
  const assignments = useAssignments(clientId ?? '');
  const [frequency, setFrequency] = useState<'weekly' | 'monthly'>('weekly');
  const [dayOfWeek, setDayOfWeek] = useState('1');
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [sendHour, setSendHour] = useState('9');
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const schedules = useQuery({
    queryKey: ['report-schedules', clientId], enabled: Boolean(clientId),
    queryFn: async () => {
      const { data, error } = await supabase.from('report_schedules').select('*').eq('client_org_id', clientId as string).order('frequency');
      if (error) throw error; return (data ?? []) as Schedule[];
    },
  });
  const people = useMemo(() => {
    const map = new Map<string, Person>();
    for (const item of members.data ?? []) if (item.membership.status === 'active' && item.profile?.is_active && item.profile.email) map.set(item.profile.id, { id: item.profile.id, name: item.profile.full_name || item.profile.email, email: item.profile.email });
    for (const item of assignments.data ?? []) if (item.profile?.is_active && item.profile.email) map.set(item.profile.id, { id: item.profile.id, name: item.profile.full_name || item.profile.email, email: item.profile.email });
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [members.data, assignments.data]);
  const history = useQuery({
    queryKey: ['report-schedule-runs', clientId, (schedules.data ?? []).map((schedule) => schedule.id).join(',')], enabled: Boolean(clientId),
    queryFn: async () => {
      const ids = (schedules.data ?? []).map((s) => s.id);
      if (!ids.length) return [] as Run[];
      const { data, error } = await supabase.from('report_schedule_runs').select('*').in('schedule_id', ids).order('started_at', { ascending: false }).limit(10);
      if (error) throw error; return (data ?? []) as Run[];
    },
  });
  async function refresh() {
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['report-schedules', clientId] }), queryClient.invalidateQueries({ queryKey: ['report-schedule-runs', clientId] })]);
  }
  async function createSchedule() {
    if (!clientId || !user || selectedRecipients.length === 0) { setMessage('Choose at least one report recipient.'); return; }
    setBusy(true); setMessage('');
    const day = Number(frequency === 'weekly' ? dayOfWeek : dayOfMonth);
    const hour = Number(sendHour);
    const nextRun = nextScheduleRun(frequency, day, day, hour, timezone);
    try {
      const { data, error } = await supabase.from('report_schedules').insert({
        client_org_id: clientId, frequency, day_of_week: frequency === 'weekly' ? day : null,
        day_of_month: frequency === 'monthly' ? day : null, send_hour: hour, timezone,
        next_run_at: nextRun, created_by: user.id,
      }).select('id').single();
      if (error) throw error;
      const { error: recipientError } = await supabase.from('report_schedule_recipients').insert(selectedRecipients.map((user_id) => ({ schedule_id: data.id, user_id })));
      if (recipientError) {
        await supabase.from('report_schedules').delete().eq('id', data.id);
        throw recipientError;
      }
      setMessage('Schedule saved. Email delivery will begin once the OneSignal report worker is configured and enabled.');
      setSelectedRecipients([]); await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save this report schedule.'); }
    finally { setBusy(false); }
  }
  async function toggleSchedule(schedule: Schedule) {
    setBusy(true); setMessage('');
    const { error } = await supabase.from('report_schedules').update({ enabled: !schedule.enabled }).eq('id', schedule.id);
    if (error) setMessage(error.message); else await refresh();
    setBusy(false);
  }
  async function deleteSchedule(schedule: Schedule) {
    if (!window.confirm(`Delete the ${schedule.frequency} report schedule?`)) return;
    setBusy(true); setMessage('');
    const { error } = await supabase.from('report_schedules').delete().eq('id', schedule.id);
    if (error) setMessage(error.message); else await refresh();
    setBusy(false);
  }
  if (!clientId) return null;
  return (
    <section className="mt-6 space-y-4">
      <div><h2 className="text-lg font-semibold text-navy">Scheduled client reports</h2><p className="mt-1 text-sm text-muted">Configure weekly or monthly report emails for active workspace members and assigned agency staff.</p></div>
      <Card className="space-y-4 p-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Select label="Frequency" value={frequency} onChange={(e) => setFrequency(e.target.value as 'weekly' | 'monthly')}><option value="weekly">Weekly · previous week</option><option value="monthly">Monthly · previous month</option></Select>
          {frequency === 'weekly' ? <Select label="Send on" value={dayOfWeek} onChange={(e) => setDayOfWeek(e.target.value)}>{[['1','Monday'],['2','Tuesday'],['3','Wednesday'],['4','Thursday'],['5','Friday'],['6','Saturday'],['7','Sunday']].map(([v,l]) => <option key={v} value={v}>{l}</option>)}</Select> : <Select label="Send on" value={dayOfMonth} onChange={(e) => setDayOfMonth(e.target.value)}><option value="1">1st day of month</option><option value="7">7th day of month</option><option value="14">14th day of month</option><option value="21">21st day of month</option><option value="28">28th day of month</option></Select>}
          <Select label="Local delivery time" value={sendHour} onChange={(e) => setSendHour(e.target.value)}>{Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour}>{`${String(hour).padStart(2,'0')}:00`}</option>)}</Select>
          <div className="flex items-end pb-2 text-xs text-muted">Timezone: {timezone}</div>
        </div>
        <div><p className="mb-2 text-sm font-semibold text-navy">Email recipients</p>{people.length ? <div className="grid gap-1 sm:grid-cols-2">{people.map((person) => <Checkbox key={person.id} label={person.name} description={person.email} checked={selectedRecipients.includes(person.id)} onChange={(e) => setSelectedRecipients((current) => e.target.checked ? [...current, person.id] : current.filter((id) => id !== person.id))} />)}</div> : <p className="text-sm text-muted">No eligible workspace members or assigned agency staff with email addresses were found.</p>}</div>
        <Button onClick={() => void createSchedule()} loading={busy} disabled={!people.length || !selectedRecipients.length}>Save report schedule</Button>
      </Card>
      <Card className="overflow-hidden">
        <div className="border-b border-line px-4 py-3"><h3 className="text-sm font-semibold text-navy">Active schedules</h3></div>
        {!schedules.data?.length ? <p className="p-4 text-sm text-muted">No report schedules have been created for this workspace.</p> : <div className="divide-y divide-line">{schedules.data.map((schedule) => <div key={schedule.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><div><p className="text-sm font-semibold text-navy">{schedule.frequency === 'weekly' ? `Weekly · ${['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][(schedule.day_of_week ?? 1) - 1]}` : `Monthly · day ${schedule.day_of_month}`}</p><p className="mt-1 text-xs text-muted">{schedule.send_hour.toString().padStart(2,'0')}:00 · {schedule.timezone} · Next run {new Date(schedule.next_run_at).toLocaleString()}</p></div><div className="flex items-center gap-2"><span className={`rounded-full px-2 py-1 text-xs ${schedule.enabled ? 'bg-green-50 text-green-700' : 'bg-cloud text-muted'}`}>{schedule.enabled ? 'Enabled' : 'Paused'}</span><Button size="md" variant="secondary" onClick={() => void toggleSchedule(schedule)} disabled={busy}>{schedule.enabled ? 'Pause' : 'Enable'}</Button><Button size="md" variant="danger" onClick={() => void deleteSchedule(schedule)} disabled={busy}>Delete</Button></div></div>)}</div>}
      </Card>
      <Card className="overflow-hidden"><div className="border-b border-line px-4 py-3"><h3 className="text-sm font-semibold text-navy">Delivery history</h3></div>{!history.data?.length ? <p className="p-4 text-sm text-muted">No scheduled reports have been delivered yet.</p> : <div className="divide-y divide-line">{history.data.map((run) => <div key={run.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"><div><p className="text-sm font-medium text-navy">{run.period_from} to {run.period_to}</p><p className="text-xs text-muted">{new Date(run.started_at).toLocaleString()} · {run.sent_count}/{run.recipients_count} recipients</p>{run.error_message ? <p className="mt-1 text-xs text-danger">{run.error_message}</p> : null}</div><span className="text-xs font-semibold capitalize text-muted">{run.status}</span></div>)}</div>}</Card>
      {message ? <p role="status" className="rounded-lg bg-cloud px-4 py-3 text-sm text-muted">{message}</p> : null}
      <p className="text-xs text-muted">Reports are sent as a secure sign-in link to Aderova Pulse, not as email attachments. Recipients must have access to this workspace and an eligible OneSignal email subscription.</p>
    </section>
  );
}
