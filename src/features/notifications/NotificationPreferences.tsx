import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { supabase } from '@/lib/supabase';
import { isOneSignalConfigured, syncOneSignalPreferences } from './onesignal';

const CATEGORIES = [
  { key: 'task', title: 'Task updates', description: 'When a task is assigned to you.' },
  { key: 'approval', title: 'Client approvals', description: 'When an approval request needs attention.' },
  { key: 'system', title: 'System updates', description: 'Important workspace and account notices.' },
] as const;
type Category = typeof CATEGORIES[number]['key'];
type Channel = 'in_app_enabled' | 'email_enabled' | 'push_enabled';
type Preference = { category: Category; in_app_enabled: boolean; email_enabled: boolean; push_enabled: boolean };
const CHANNELS: { key: Channel; label: string; detail: string }[] = [
  { key: 'in_app_enabled', label: 'In-app', detail: 'Notification centre' },
  { key: 'email_enabled', label: 'Email', detail: 'OneSignal email' },
  { key: 'push_enabled', label: 'Pop-up', detail: 'Browser push' },
];

export function NotificationPreferences({ userId, userEmail, userEmailVerified = false }: { userId: string; userEmail?: string | null; userEmailVerified?: boolean }) {
  const qc = useQueryClient();
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const prefs = useQuery({
    queryKey: ['notification-preferences', userId],
    queryFn: async (): Promise<Preference[]> => {
      const { data, error: queryError } = await supabase
        .from('notification_preferences')
        .select('category,in_app_enabled,email_enabled,push_enabled')
        .eq('user_id', userId);
      if (queryError) throw new Error(queryError.message);
      return (data ?? []) as Preference[];
    },
  });

  async function toggle(category: Category, channel: Channel, enabled: boolean) {
    const key = `${category}:${channel}`;
    setSaving(key); setError('');
    const current = prefs.data?.find((item) => item.category === category);
    const row: { user_id: string; category: Category; in_app_enabled: boolean; email_enabled: boolean; push_enabled: boolean } = {
      user_id: userId,
      category,
      in_app_enabled: current?.in_app_enabled ?? true,
      email_enabled: current?.email_enabled ?? false,
      push_enabled: current?.push_enabled ?? false,
    };
    row[channel] = enabled;
    if (channel === 'email_enabled' && enabled && !userEmailVerified) {
      setSaving(null);
      setError('Verify your account email before enabling email notifications.');
      return;
    }
    if (channel !== 'in_app_enabled' && !isOneSignalConfigured && enabled) {
      setSaving(null);
      setError('OneSignal is not configured yet. Add VITE_ONESIGNAL_APP_ID to your frontend environment first.');
      return;
    }
    const { error: saveError } = await supabase.from('notification_preferences').upsert(row, { onConflict: 'user_id,category' });
    if (saveError) { setSaving(null); setError(saveError.message); return; }

    try {
      if (channel !== 'in_app_enabled' && isOneSignalConfigured) {
        const { data: all, error: readError } = await supabase
          .from('notification_preferences')
          .select('email_enabled,push_enabled')
          .eq('user_id', userId);
        if (readError) throw new Error(readError.message);
        const emailEnabled = (all ?? []).some((item) => item.email_enabled);
        const pushEnabled = (all ?? []).some((item) => item.push_enabled);
        const result = await syncOneSignalPreferences({
          userId,
          email: userEmail,
          emailEnabled,
          pushEnabled,
          requestPushPermission: channel === 'push_enabled' && enabled,
        });
        if (channel === 'push_enabled' && enabled && !result.pushPermissionGranted) {
          row.push_enabled = false;
          await supabase.from('notification_preferences').upsert(row, { onConflict: 'user_id,category' });
          throw new Error('Browser permission was not granted. Allow notifications in your browser to enable pop-ups.');
        }
      }
      await qc.invalidateQueries({ queryKey: ['notification-preferences', userId] });
    } catch (syncError) {
      // Keep the saved preference visible only when the provider sync succeeded.
      row[channel] = !enabled;
      await supabase.from('notification_preferences').upsert(row, { onConflict: 'user_id,category' });
      await qc.invalidateQueries({ queryKey: ['notification-preferences', userId] });
      setError(syncError instanceof Error ? syncError.message : 'Could not update OneSignal preferences.');
    } finally {
      setSaving(null);
    }
  }

  return (
    <Card className="p-4 md:p-5">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-navy">Notification preferences</h2>
        <p className="mt-1 text-sm text-muted">Choose how Aderova Pulse reaches you. Email and browser pop-ups are delivered through OneSignal and require your consent.</p>
      </div>
      {!isOneSignalConfigured ? <p className="mb-4 rounded-lg border border-line bg-cloud px-3 py-2 text-xs text-muted">OneSignal setup is pending. In-app alerts remain available; email and browser pop-ups will become available after the OneSignal App ID is configured.</p> : null}
      {!userEmailVerified ? <p className="mb-4 rounded-lg border border-line bg-cloud px-3 py-2 text-xs text-muted">Verify your account email before opting into email notifications.</p> : null}
      {prefs.isPending ? <p className="text-sm text-muted">Loading preferences…</p> : prefs.isError ? <p role="alert" className="text-sm text-danger">{prefs.error.message}</p> : (
        <div className="space-y-4">
          {CATEGORIES.map((item) => {
            const saved = prefs.data.find((p) => p.category === item.key);
            return (
              <section key={item.key} className="rounded-lg border border-line p-3">
                <div className="mb-3"><h3 className="text-sm font-semibold text-ink">{item.title}</h3><p className="mt-0.5 text-xs text-muted">{item.description}</p></div>
                <div className="grid grid-cols-3 gap-2">
                  {CHANNELS.map((channel) => {
                    const enabled = saved?.[channel.key] ?? (channel.key === 'in_app_enabled');
                    const disabled = saving !== null || (channel.key !== 'in_app_enabled' && !isOneSignalConfigured && !enabled) || (channel.key === 'email_enabled' && !userEmailVerified && !enabled);
                    return (
                      <label key={channel.key} className={`flex min-w-0 items-center gap-2 rounded-md bg-cloud px-2 py-2 ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
                        <input type="checkbox" className="h-4 w-4 shrink-0 accent-cobalt" checked={enabled} disabled={disabled} onChange={(event) => void toggle(item.key, channel.key, event.target.checked)} aria-label={`${item.title}: ${channel.label}`} />
                        <span className="min-w-0"><span className="block text-xs font-semibold text-ink">{channel.label}</span><span className="hidden text-[10px] text-muted sm:block">{channel.detail}</span></span>
                        {saving === `${item.key}:${channel.key}` ? <span className="ml-auto text-[10px] text-muted">Saving</span> : null}
                      </label>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {error ? <p role="alert" className="mt-3 text-xs text-danger">{error}</p> : null}
    </Card>
  );
}
