import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { supabase } from '@/lib/supabase';

const CATEGORIES = [
  { key: 'task', title: 'Task updates', description: 'When a task is assigned to you.' },
  { key: 'approval', title: 'Client approvals', description: 'When an approval request needs attention.' },
  { key: 'system', title: 'System updates', description: 'Important workspace and account notices.' },
] as const;
type Category = typeof CATEGORIES[number]['key'];
type Preference = { category: Category; in_app_enabled: boolean };

export function NotificationPreferences({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [saving, setSaving] = useState<Category | null>(null);
  const [error, setError] = useState('');
  const prefs = useQuery({
    queryKey: ['notification-preferences', userId],
    queryFn: async (): Promise<Preference[]> => {
      const { data, error: queryError } = await supabase.from('notification_preferences').select('category,in_app_enabled').eq('user_id', userId);
      if (queryError) throw new Error(queryError.message);
      return (data ?? []) as Preference[];
    },
  });

  async function toggle(category: Category, enabled: boolean) {
    setSaving(category); setError('');
    const { error: saveError } = await supabase.from('notification_preferences').upsert(
      { user_id: userId, category, in_app_enabled: enabled }, { onConflict: 'user_id,category' },
    );
    setSaving(null);
    if (saveError) { setError(saveError.message); return; }
    await qc.invalidateQueries({ queryKey: ['notification-preferences', userId] });
  }

  return (
    <Card className="p-4 md:p-5">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-navy">Notification preferences</h2>
        <p className="mt-1 text-sm text-muted">Choose which in-app alerts appear in your notification centre. Email and push delivery are not changed here.</p>
      </div>
      {prefs.isPending ? <p className="text-sm text-muted">Loading preferences…</p> : prefs.isError ? <p role="alert" className="text-sm text-danger">{prefs.error.message}</p> : (
        <div className="divide-y divide-line">
          {CATEGORIES.map((item) => {
            const saved = prefs.data.find((p) => p.category === item.key);
            const enabled = saved?.in_app_enabled ?? true;
            return (
              <label key={item.key} className="flex cursor-pointer items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <span className="min-w-0"><span className="block text-sm font-medium text-ink">{item.title}</span><span className="mt-0.5 block text-xs text-muted">{item.description}</span></span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-xs text-muted">{saving === item.key ? 'Saving…' : enabled ? 'On' : 'Off'}</span>
                  <input type="checkbox" className="h-4 w-4 accent-cobalt" checked={enabled} disabled={saving !== null} onChange={(e) => void toggle(item.key, e.target.checked)} aria-label={`${item.title} notifications`} />
                </span>
              </label>
            );
          })}
        </div>
      )}
      {error ? <p role="alert" className="mt-3 text-xs text-danger">{error}</p> : null}
    </Card>
  );
}
