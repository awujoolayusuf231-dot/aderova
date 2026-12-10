import { useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { useMarkNotificationRead, useMyNotifications } from '@/features/work/api';
import type { NotificationRow } from '@/types/database';

const dateLabel = (value: string) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
const categoryLabel: Record<NotificationRow['category'], string> = { task: 'Task', approval: 'Approval', system: 'System' };

export function NotificationBell({ base, showTasks = true }: { base: string; showTasks?: boolean }) {
  const [open, setOpen] = useState(false);
  const notifications = useMyNotifications();
  const markRead = useMarkNotificationRead();
  const rows = notifications.data ?? [];
  const unread = rows.filter((item) => !item.read_at).length;

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open} className="relative flex h-10 w-10 items-center justify-center rounded-lg text-muted transition-colors hover:bg-cloud hover:text-navy">
        <Icon name="notifications" className="text-[22px]" />
        {unread > 0 ? <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-white">{unread > 9 ? '9+' : unread}</span> : null}
      </button>
      {open ? (
        <>
          <button type="button" aria-label="Close notifications" className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
          <section aria-label="Notifications" className="absolute right-0 top-12 z-40 w-[min(92vw,380px)] overflow-hidden rounded-xl border border-line bg-white shadow-modal">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div><h2 className="text-sm font-semibold text-navy">Notifications</h2><p className="text-xs text-muted">{unread ? `${unread} unread` : 'You are all caught up'}</p></div>
              {showTasks ? <Link to={`${base}/tasks`} onClick={() => setOpen(false)} className="text-xs font-semibold text-cobalt hover:underline">View tasks</Link> : null}
            </div>
            <div className="max-h-[min(65dvh,420px)] overflow-y-auto">
              {notifications.isPending ? <p className="px-4 py-8 text-center text-sm text-muted">Loading notifications…</p> : notifications.isError ? <p className="px-4 py-8 text-center text-sm text-danger">Could not load notifications.</p> : rows.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted">No notifications yet.</p> : (
                <ul className="divide-y divide-line">
                  {rows.slice(0, 12).map((item) => (
                    <li key={item.id}>
                      <button type="button" onClick={() => { if (!item.read_at) markRead.mutate(item.id); }} className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-cloud">
                        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.read_at ? 'bg-transparent' : 'bg-cobalt'}`} />
                        <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold text-ink">{item.title}</span><span className="shrink-0 text-[10px] uppercase tracking-wide text-muted">{categoryLabel[item.category]}</span></span>{item.body ? <span className="mt-0.5 block line-clamp-2 text-xs text-muted">{item.body}</span> : null}<span className="mt-1 block text-[10px] text-muted">{dateLabel(item.created_at)}</span></span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {rows.some((item) => !item.read_at) ? <div className="border-t border-line px-4 py-2"><button type="button" onClick={() => rows.filter((item) => !item.read_at).forEach((item) => markRead.mutate(item.id))} disabled={markRead.isPending} className="text-xs font-semibold text-cobalt hover:underline disabled:opacity-50">Mark all as read</button></div> : null}
          </section>
        </>
      ) : null}
    </div>
  );
}
