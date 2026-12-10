import { useDeferredValue, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { useCampaigns } from '@/features/campaigns/api';
import { useClients } from '@/features/clients/api';
import { errorMessage } from '@/lib/errors';
import { formatDate, LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS } from '@/lib/format';
import { cn, initials } from '@/lib/utils';
import type { LeadOverviewRow, LeadSource, LeadStatus } from '@/types/database';
import { BOARD_LIMIT, PAGE_SIZE, refreshLeadData, updateLead, useAssignees, useBoardLeads, useLeads, type LeadFilters } from './api';
import { LeadBoard } from './LeadBoard';
import { isOverdue, LeadStatusPill, LostReasonModal } from './parts';

interface LeadsPageProps {
  /** Route prefix, e.g. /agency/leads or /portal/acme/leads. */
  base: string;
  /** Set in the client portal to scope everything to one organization. */
  clientId?: string;
  agencyMode: boolean;
}

export function LeadsPage({ base, clientId, agencyMode }: LeadsPageProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const clients = useClients();
  const [view, setView] = useState<'list' | 'board'>('list');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | LeadStatus>('');
  const [source, setSource] = useState<'' | LeadSource>('');
  const [clientFilter, setClientFilter] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [assigned, setAssigned] = useState('');
  const [followUpDue, setFollowUpDue] = useState(false);
  const [page, setPage] = useState(0);
  const [lostTarget, setLostTarget] = useState<LeadOverviewRow | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);

  const effectiveClient = clientId ?? (clientFilter || undefined);
  const deferredSearch = useDeferredValue(search);
  const filters: LeadFilters = {
    clientId: effectiveClient, status, source, campaignId, followUpDue, search: deferredSearch,
    assignedTo: assigned === 'me' ? user?.id : assigned,
  };

  const list = useLeads(filters, page);
  const board = useBoardLeads(filters);
  const campaigns = useCampaigns(effectiveClient);
  const assignees = useAssignees(effectiveClient);
  const clientName = new Map((clients.data ?? []).map((c) => [c.id, c.name]));

  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };

  const move = useMutation({
    mutationFn: ({ lead, to, reason }: { lead: LeadOverviewRow; to: LeadStatus; reason?: string }) =>
      updateLead(lead.id, to === 'lost' ? { status: to, lost_reason: reason ? reason : null } : { status: to }),
    onSuccess: async () => { setLostTarget(null); await refreshLeadData(queryClient); },
    onError: (e) => { setLostTarget(null); setMoveError(errorMessage(e)); },
  });
  const requestMove = (lead: LeadOverviewRow, to: LeadStatus) => {
    setMoveError(null);
    if (to === lead.status) return;
    if (to === 'lost') setLostTarget(lead);
    else move.mutate({ lead, to });
  };

  const newLink = `${base}/new${agencyMode && effectiveClient ? `?client=${effectiveClient}` : ''}`;
  const count = list.data?.count ?? 0;
  const from = count === 0 ? 0 : page * PAGE_SIZE + 1;
  const to = Math.min(count, (page + 1) * PAGE_SIZE);
  const q = view === 'list' ? list : board;

  return (
    <>
      <PageHeader
        title="Leads"
        description="Every enquiry, from first contact to won or lost."
        actions={<LinkButton to={newLink} icon="add">New lead</LinkButton>}
      />

      <Card className="mb-4 p-4 md:p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input label="Search" type="search" placeholder="Name, email, phone or company" value={search} onChange={(e) => reset(setSearch)(e.target.value)} />
          {agencyMode ? (
            <Select label="Client" value={clientFilter} onChange={(e) => { reset(setClientFilter)(e.target.value); setCampaignId(''); setAssigned(''); }}>
              <option value="">All clients</option>
              {(clients.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          ) : null}
          {view === 'list' ? (
            <Select label="Status" value={status} onChange={(e) => reset(setStatus)(e.target.value as '' | LeadStatus)}>
              <option value="">All statuses</option>
              {Object.entries(LEAD_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          ) : null}
          <Select label="Source" value={source} onChange={(e) => reset(setSource)(e.target.value as '' | LeadSource)}>
            <option value="">All sources</option>
            {Object.entries(LEAD_SOURCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          {effectiveClient ? (
            <Select label="Campaign" value={campaignId} onChange={(e) => reset(setCampaignId)(e.target.value)}>
              <option value="">All campaigns</option>
              {(campaigns.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          ) : null}
          <Select label="Assigned to" value={assigned} onChange={(e) => reset(setAssigned)(e.target.value)}>
            <option value="">Anyone</option>
            <option value="me">Me</option>
            <option value="unassigned">Unassigned</option>
            {(assignees.data ?? []).filter((p) => p.id !== user?.id).map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}
          </Select>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <Checkbox label="Follow-ups due or overdue" checked={followUpDue} onChange={(e) => reset(setFollowUpDue)(e.target.checked)} />
          <div role="group" aria-label="View" className="flex gap-1 rounded-lg bg-cloud p-1">
            {(['list', 'board'] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
                className={cn('flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-semibold', view === v ? 'bg-white text-navy shadow-card' : 'text-muted')}>
                <Icon name={v === 'list' ? 'view_list' : 'view_kanban'} className="text-[18px]" />{v === 'list' ? 'List' : 'Board'}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {moveError ? <p role="alert" className="mb-3 text-sm text-danger">{moveError}</p> : null}

      {q.isError ? (
        <Card><ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} /></Card>
      ) : q.isPending ? (
        <Card><div className="space-y-3 p-4"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div></Card>
      ) : view === 'board' ? (
        <>
          <LeadBoard rows={board.data?.rows ?? []} base={base} movingId={move.isPending ? (move.variables?.lead.id ?? null) : null} onMove={requestMove} />
          {(board.data?.count ?? 0) > BOARD_LIMIT ? <p className="mt-2 text-xs text-muted">Showing the {BOARD_LIMIT} most recently updated leads of {board.data?.count}. Use filters to narrow the board.</p> : null}
        </>
      ) : (list.data?.rows ?? []).length === 0 ? (
        <Card>
          <EmptyState icon="contacts" title={count === 0 && !search && !status && !source && !followUpDue && !assigned && !campaignId ? 'No leads yet' : 'No matching leads'} description="Add a lead manually, or adjust the filters." action={<LinkButton to={newLink} icon="add">New lead</LinkButton>} />
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {(list.data?.rows ?? []).map((l) => (
              <li key={l.id}>
                <Link to={`${base}/${l.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-cloud md:px-5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cobalt-subtle text-sm font-semibold text-cobalt" aria-hidden="true">{initials(l.customer_name)}</span>
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate text-sm font-semibold text-ink">{l.customer_name}{l.customer_company ? <span className="font-normal text-muted"> · {l.customer_company}</span> : null}</p>
                    <p className="truncate text-xs text-muted">{[l.customer_email, l.customer_phone].filter(Boolean).join(' · ')}</p>
                    <p className="truncate text-xs text-muted">
                      {[agencyMode && !clientId ? clientName.get(l.client_org_id) : null, LEAD_SOURCE_LABELS[l.source], l.source_label, l.campaign_name].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <LeadStatusPill status={l.status} />
                    {l.follow_up_at ? (
                      <span className={cn('flex items-center gap-1 text-xs', isOverdue(l.follow_up_at, l.status) ? 'font-semibold text-danger' : 'text-muted')}>
                        <Icon name="event" className="text-[14px]" />{isOverdue(l.follow_up_at, l.status) ? 'Overdue ' : ''}{formatDate(l.follow_up_at)}
                      </span>
                    ) : null}
                    <span className="text-xs text-muted">{l.assigned_to ? `→ ${l.assigned_name ?? l.assigned_email}` : 'Unassigned'}</span>
                  </div>
                  <Icon name="chevron_right" className="text-muted" />
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-muted md:px-5">
            <span>Showing {from}–{to} of {count}</span>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Previous</Button>
              <Button variant="secondary" disabled={to >= count} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        </Card>
      )}

      <LostReasonModal
        key={lostTarget?.id ?? 'none'}
        open={lostTarget !== null}
        busy={move.isPending}
        onCancel={() => setLostTarget(null)}
        onConfirm={(reason) => { if (lostTarget) move.mutate({ lead: lostTarget, to: 'lost', reason }); }}
      />
    </>
  );
}
