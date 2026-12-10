import { useEffect, useRef, useState, type DragEvent, type TouchEvent } from 'react';
import { Link } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { cn, initials } from '@/lib/utils';
import { formatDate, LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS, LEAD_STATUSES } from '@/lib/format';
import type { LeadOverviewRow, LeadStatus } from '@/types/database';
import { isOverdue, LEAD_TONE } from './parts';

const COLUMN_ACCENT: Record<LeadStatus, string> = {
  new: 'border-t-cobalt', contacted: 'border-t-muted', qualified: 'border-t-teal', follow_up: 'border-t-warning', won: 'border-t-success', lost: 'border-t-danger',
};

interface LeadBoardProps {
  rows: LeadOverviewRow[];
  base: string;
  movingId: string | null;
  onMove: (lead: LeadOverviewRow, status: LeadStatus) => void;
}

interface TouchOrigin { id: string; x: number; y: number }

/** Desktop uses native drag-and-drop. Touch users can swipe a card horizontally into another status column. */
export function LeadBoard({ rows, base, movingId, onMove }: LeadBoardProps) {
  const [dragOver, setDragOver] = useState<LeadStatus | null>(null);
  const [nativeDrag, setNativeDrag] = useState(false);
  const touchOrigin = useRef<TouchOrigin | null>(null);

  useEffect(() => {
    const media = window.matchMedia('(hover: hover) and (pointer: fine)');
    const update = () => setNativeDrag(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const drop = (status: LeadStatus, e: DragEvent) => {
    e.preventDefault();
    setDragOver(null);
    const id = e.dataTransfer.getData('text/plain');
    const lead = rows.find((r) => r.id === id);
    if (lead && lead.status !== status) onMove(lead, status);
  };

  const touchStart = (lead: LeadOverviewRow, e: TouchEvent<HTMLLIElement>) => {
    const touch = e.touches[0];
    touchOrigin.current = { id: lead.id, x: touch.clientX, y: touch.clientY };
  };

  const touchEnd = (e: TouchEvent<HTMLLIElement>) => {
    const origin = touchOrigin.current;
    touchOrigin.current = null;
    if (!origin) return;
    const touch = e.changedTouches[0];
    if (Math.abs(touch.clientX - origin.x) < 48 || Math.abs(touch.clientY - origin.y) > 90) return;
    const target = document.elementFromPoint(touch.clientX, touch.clientY)?.closest<HTMLElement>('[data-lead-status]');
    const status = target?.dataset.leadStatus as LeadStatus | undefined;
    const lead = rows.find((r) => r.id === origin.id);
    if (lead && status && status !== lead.status && LEAD_STATUSES.includes(status)) onMove(lead, status);
  };

  return (
    <div className="-mx-3 overflow-x-auto px-3 pb-3 sm:-mx-4 sm:px-4 md:mx-0 md:px-0" data-horizontal-scroll>
      <p className="mb-2 text-xs text-muted md:hidden">Swipe sideways to see every status. Swipe a card into another column to move it, or use its status selector.</p>
      <div className="grid min-w-[1080px] grid-cols-6 gap-3">
        {LEAD_STATUSES.map((status) => {
          const items = rows.filter((r) => r.status === status);
          return (
            <section key={status} data-lead-status={status} aria-label={`${LEAD_STATUS_LABELS[status]} leads`}
              onDragOver={(e) => { e.preventDefault(); setDragOver(status); }}
              onDragLeave={() => setDragOver((s) => (s === status ? null : s))}
              onDrop={(e) => drop(status, e)}
              className={cn('flex min-h-[320px] flex-col rounded-xl border border-line border-t-4 bg-cloud p-2', COLUMN_ACCENT[status], dragOver === status && 'ring-2 ring-cobalt')}>
              <header className="mb-2 flex items-center justify-between px-1">
                <h3 className="text-sm font-semibold text-navy">{LEAD_STATUS_LABELS[status]}</h3>
                <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-muted">{items.length}</span>
              </header>
              <ul className="space-y-2">
                {items.map((lead) => (
                  <li key={lead.id} draggable={nativeDrag} onTouchStart={(e) => touchStart(lead, e)} onTouchEnd={touchEnd}
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', lead.id); e.dataTransfer.effectAllowed = 'move'; }}
                    className={cn('cursor-grab rounded-lg border border-line bg-white p-3 shadow-card active:cursor-grabbing', movingId === lead.id && 'opacity-60')}>
                    <Link to={`${base}/${lead.id}`} draggable={false} className="block text-sm font-semibold text-ink hover:text-cobalt">{lead.customer_name}</Link>
                    {lead.customer_company ? <p className="truncate text-xs text-muted">{lead.customer_company}</p> : null}
                    <p className="mt-1 text-xs text-muted">{LEAD_SOURCE_LABELS[lead.source]}{lead.source_label ? ` · ${lead.source_label}` : ''}{lead.campaign_name ? ` · ${lead.campaign_name}` : ''}</p>
                    {lead.follow_up_at ? (
                      <p className={cn('mt-1 flex items-center gap-1 text-xs', isOverdue(lead.follow_up_at, lead.status) ? 'font-semibold text-danger' : 'text-muted')}>
                        <Icon name="event" className="text-[14px]" />{isOverdue(lead.follow_up_at, lead.status) ? 'Overdue ' : ''}{formatDate(lead.follow_up_at)}
                      </p>
                    ) : null}
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className={cn('flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold', lead.assigned_to ? 'bg-cobalt-subtle text-cobalt' : 'bg-cloud text-muted')} title={lead.assigned_name ?? 'Unassigned'}>
                        {lead.assigned_to ? initials(lead.assigned_name ?? lead.assigned_email) : '–'}
                      </span>
                      <label className="sr-only" htmlFor={`move-${lead.id}`}>Move {lead.customer_name} to</label>
                      <select id={`move-${lead.id}`} value={lead.status} onChange={(e) => onMove(lead, e.target.value as LeadStatus)}
                        className={cn('min-h-9 max-w-[132px] rounded-md border border-line-strong bg-white px-2 text-xs', LEAD_TONE[lead.status] === 'danger' && 'text-danger')}>
                        {LEAD_STATUSES.map((s) => <option key={s} value={s}>{LEAD_STATUS_LABELS[s]}</option>)}
                      </select>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
