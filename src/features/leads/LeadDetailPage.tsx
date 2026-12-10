import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/features/auth/useAuth';
import { useCampaigns } from '@/features/campaigns/api';
import { useClient } from '@/features/clients/api';
import { errorMessage } from '@/lib/errors';
import {
  ACTIVITY_LABELS, formatDate, formatDateTime, formatMoney, LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS, LEAD_STATUSES, toLocalInput,
} from '@/lib/format';
import { countryOptions } from '@/lib/locale';
import { cn } from '@/lib/utils';
import type { ActivityVisibility, CustomerRow, LeadActivityType, LeadOverviewRow, LeadSource, LeadStatus, ProfileRow } from '@/types/database';
import {
  addActivity, deleteLead, refreshLeadData, updateCustomer, updateLead, useAssignees, useCustomer, useLead, useLeadActivities,
  type LeadPatch,
} from './api';
import { isOverdue, LeadStatusPill, LostReasonModal } from './parts';

const ACTIVITY_ICON: Record<LeadActivityType, string> = {
  created: 'add_circle', note: 'sticky_note_2', call: 'call', whatsapp: 'chat', email: 'mail', meeting: 'groups',
  status_change: 'sync_alt', assignment: 'person', follow_up: 'event',
};
const MANUAL_TYPES: LeadActivityType[] = ['note', 'call', 'whatsapp', 'email', 'meeting'];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wider text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-ink">{children || '—'}</dd>
    </div>
  );
}

function EditLeadModal({ lead, assignees, campaigns, currency, onClose }: {
  lead: LeadOverviewRow; assignees: ProfileRow[]; campaigns: { id: string; name: string }[]; currency?: string; onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [source, setSource] = useState<LeadSource>(lead.source);
  const [campaignId, setCampaignId] = useState(lead.campaign_id ?? '');
  const [assignedTo, setAssignedTo] = useState(lead.assigned_to ?? '');
  const [followUp, setFollowUp] = useState(toLocalInput(lead.follow_up_at));
  const [value, setValue] = useState(lead.estimated_value === null ? '' : String(lead.estimated_value));
  const [t, setT] = useState({
    utm_source: lead.utm_source ?? '', utm_medium: lead.utm_medium ?? '', utm_campaign: lead.utm_campaign ?? '',
    utm_content: lead.utm_content ?? '', utm_term: lead.utm_term ?? '', click_id: lead.click_id ?? '', landing_page: lead.landing_page ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const closed = lead.status === 'won' || lead.status === 'lost';

  const save = useMutation({
    mutationFn: async () => {
      const n = value.trim() === '' ? null : Number(value.replace(/,/g, ''));
      if (n !== null && (!Number.isFinite(n) || n < 0)) throw new Error('Estimated value must be a number of 0 or more.');
      const patch: LeadPatch = {
        source, campaign_id: campaignId || null, assigned_to: assignedTo || null,
        follow_up_at: followUp ? new Date(followUp).toISOString() : null, estimated_value: n,
        utm_source: t.utm_source.trim() || null, utm_medium: t.utm_medium.trim() || null, utm_campaign: t.utm_campaign.trim() || null,
        utm_content: t.utm_content.trim() || null, utm_term: t.utm_term.trim() || null, click_id: t.click_id.trim() || null,
        landing_page: t.landing_page.trim() || null,
      };
      await updateLead(lead.id, patch);
    },
    onSuccess: async () => { await refreshLeadData(queryClient); onClose(); },
    onError: (e) => setError(errorMessage(e)),
  });

  return (
    <Modal open onClose={onClose} title="Edit lead">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(null); save.mutate(); }}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select label="Source" value={source} onChange={(e) => setSource(e.target.value as LeadSource)}>
            {Object.entries(LEAD_SOURCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select label="Campaign" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
            <option value="">None</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select label="Assigned to" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
            <option value="">Unassigned</option>
            {assignees.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}
          </Select>
          <Input label="Follow-up" type="datetime-local" value={followUp} onChange={(e) => setFollowUp(e.target.value)} disabled={closed} hint={closed ? 'Closed leads have no follow-up.' : undefined} />
          <Input label={`Estimated value${currency ? ` (${currency})` : ''}`} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        <details className="rounded-lg border border-line p-3">
          <summary className="cursor-pointer text-sm font-semibold text-navy">Tracking details</summary>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'click_id', 'landing_page'] as const).map((k) => (
              <Input key={k} label={k === 'click_id' ? 'Platform click ID' : k} className="font-mono text-sm" value={t[k]} onChange={(e) => setT((p) => ({ ...p, [k]: e.target.value }))} />
            ))}
          </div>
        </details>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.isPending}>Save changes</Button>
        </div>
      </form>
    </Modal>
  );
}

function EditCustomerModal({ customer, onClose }: { customer: CustomerRow; onClose: () => void }) {
  const queryClient = useQueryClient();
  const countries = useMemo(() => countryOptions(), []);
  const [v, setV] = useState({
    full_name: customer.full_name, email: customer.email ?? '', phone: customer.phone ?? '', company: customer.company ?? '',
    country_code: customer.country_code ?? '', city: customer.city ?? '', notes: customer.notes ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((p) => ({ ...p, [k]: e.target.value }));

  const save = useMutation({
    mutationFn: async () => {
      if (v.full_name.trim().length < 2) throw new Error("Enter the customer's name.");
      if (!v.email.trim() && !v.phone.trim()) throw new Error('Keep an email address or a phone number.');
      await updateCustomer(customer.id, {
        full_name: v.full_name.trim(), email: v.email.trim() || null, phone: v.phone.trim() || null, company: v.company.trim() || null,
        country_code: v.country_code || null, city: v.city.trim() || null, notes: v.notes.trim() || null,
      });
    },
    onSuccess: async () => { await refreshLeadData(queryClient); onClose(); },
    onError: (e) => setError(errorMessage(e)),
  });

  return (
    <Modal open onClose={onClose} title="Edit customer">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(null); save.mutate(); }}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Full name" value={v.full_name} onChange={set('full_name')} />
          <Input label="Company" value={v.company} onChange={set('company')} />
          <Input label="Email" type="email" value={v.email} onChange={set('email')} />
          <Input label="Phone / WhatsApp" type="tel" value={v.phone} onChange={set('phone')} />
          <Select label="Country" value={v.country_code} onChange={set('country_code')}>
            <option value="">Not specified</option>
            {countries.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </Select>
          <Input label="City" value={v.city} onChange={set('city')} />
        </div>
        <div>
          <label htmlFor="cust-notes" className="mb-1.5 block text-sm font-medium text-ink">Notes about the customer</label>
          <textarea id="cust-notes" rows={3} maxLength={2000} value={v.notes} onChange={set('notes')} className="block w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-base text-ink focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt-ring md:text-sm" />
        </div>
        <p className="text-xs text-muted">Changes apply to this customer across all of their leads.</p>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.isPending}>Save changes</Button>
        </div>
      </form>
    </Modal>
  );
}

interface LeadDetailPageProps {
  base: string;
  campaignsBase: string;
  agencyMode: boolean;
}

export function LeadDetailPage({ base, campaignsBase, agencyMode }: LeadDetailPageProps) {
  const { leadId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { agency } = useAuth();
  const lead = useLead(leadId);
  const customer = useCustomer(lead.data?.customer_id);
  const client = useClient(lead.data?.client_org_id);
  const activities = useLeadActivities(leadId);
  const assignees = useAssignees(lead.data?.client_org_id);
  const campaigns = useCampaigns(lead.data?.client_org_id);

  const [editing, setEditing] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(false);
  const [lostOpen, setLostOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actType, setActType] = useState<LeadActivityType>('note');
  const [actBody, setActBody] = useState('');
  const [actVisibility, setActVisibility] = useState<ActivityVisibility>('shared');
  const [error, setError] = useState<string | null>(null);

  const role = agency?.membership.role;
  const canDelete = agencyMode && (role === 'agency_owner' || role === 'agency_admin');

  const changeStatus = useMutation({
    mutationFn: ({ to, reason }: { to: LeadStatus; reason?: string }) =>
      updateLead(leadId as string, to === 'lost' ? { status: to, lost_reason: reason ? reason : null } : { status: to }),
    onSuccess: async () => { setLostOpen(false); await refreshLeadData(queryClient); },
    onError: (e) => { setLostOpen(false); setError(errorMessage(e)); },
  });
  const log = useMutation({
    mutationFn: () => addActivity(leadId as string, actType, actBody.trim(), actVisibility),
    onSuccess: async () => { setActBody(''); await refreshLeadData(queryClient); },
    onError: (e) => setError(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => deleteLead(leadId as string),
    onSuccess: async () => { await refreshLeadData(queryClient); navigate(base); },
    onError: (e) => { setDeleting(false); setError(errorMessage(e)); },
  });

  if (lead.isPending) return <Skeleton className="h-48" />;
  if (lead.isError) return <Card><ErrorState message={errorMessage(lead.error)} onRetry={() => void lead.refetch()} /></Card>;
  if (!lead.data) {
    return <Card><EmptyState icon="search_off" title="Lead not found" description="It may have been deleted, or you may not have access." action={<LinkButton to={base} variant="secondary">Back to leads</LinkButton>} /></Card>;
  }
  const l = lead.data;
  const currency = client.data?.base_currency;
  const digits = (l.customer_phone ?? '').replace(/\D/g, '');
  const overdue = isOverdue(l.follow_up_at, l.status);

  return (
    <>
      <Link to={base} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-cobalt hover:underline">
        <Icon name="arrow_back" className="text-[18px]" /> Leads
      </Link>
      <PageHeader
        title={l.customer_name}
        description={[l.customer_company, `Created ${formatDate(l.created_at)}`].filter(Boolean).join(' · ')}
        actions={
          <>
            <LeadStatusPill status={l.status} />
            <Button variant="secondary" icon="edit" onClick={() => setEditing(true)}>Edit</Button>
            {canDelete ? <Button variant="ghost" icon="delete" className="hover:!text-danger" onClick={() => setDeleting(true)}>Delete</Button> : null}
          </>
        }
      />
      {error ? <p role="alert" className="mb-3 text-sm text-danger">{error}</p> : null}

      <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-5">
        <div className="space-y-4 md:space-y-6 lg:col-span-2">
          <Card className="p-4 md:p-5">
            <Select label="Status" value={l.status} disabled={changeStatus.isPending}
              onChange={(e) => { setError(null); const to = e.target.value as LeadStatus; if (to === 'lost') setLostOpen(true); else changeStatus.mutate({ to }); }}>
              {LEAD_STATUSES.map((s) => <option key={s} value={s}>{LEAD_STATUS_LABELS[s]}</option>)}
            </Select>
            {l.status === 'lost' && l.lost_reason ? <p className="mt-2 text-sm text-muted">Reason: {l.lost_reason}</p> : null}
            {l.follow_up_at ? (
              <p className={cn('mt-3 flex items-center gap-1.5 text-sm', overdue ? 'font-semibold text-danger' : 'text-ink')}>
                <Icon name="event" className="text-[18px]" />{overdue ? 'Follow-up overdue: ' : 'Follow-up: '}{formatDateTime(l.follow_up_at)}
              </p>
            ) : null}
          </Card>

          <Card className="p-4 md:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-navy">Customer</h2>
              {customer.data ? <Button variant="ghost" className="!min-h-9 !px-3" onClick={() => setEditingCustomer(true)}>Edit</Button> : null}
            </div>
            <dl className="space-y-3">
              <Field label="Email">{l.customer_email ? <a className="text-cobalt hover:underline" href={`mailto:${l.customer_email}`}>{l.customer_email}</a> : null}</Field>
              <Field label="Phone">
                {l.customer_phone ? (
                  <span className="flex flex-wrap items-center gap-x-3">
                    <a className="text-cobalt hover:underline" href={`tel:${l.customer_phone}`}>{l.customer_phone}</a>
                    {digits.length >= 7 ? <a className="text-cobalt hover:underline" href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer">WhatsApp</a> : null}
                  </span>
                ) : null}
              </Field>
              <Field label="Location">{[customer.data?.city, customer.data?.country_code].filter(Boolean).join(', ')}</Field>
              {customer.data?.notes ? <Field label="Notes"><span className="whitespace-pre-wrap">{customer.data.notes}</span></Field> : null}
            </dl>
          </Card>

          <Card className="p-4 md:p-5">
            <h2 className="mb-3 text-base font-semibold text-navy">Lead details</h2>
            <dl className="space-y-3">
              <Field label="Source">{LEAD_SOURCE_LABELS[l.source]}</Field>
              <Field label="Campaign">{l.campaign_name && l.campaign_id ? <Link className="text-cobalt hover:underline" to={`${campaignsBase}/${l.campaign_id}`}>{l.campaign_name}</Link> : null}</Field>
              <Field label="Assigned to">{l.assigned_name ?? l.assigned_email}</Field>
              <Field label="Estimated value">{l.estimated_value !== null ? formatMoney(l.estimated_value, currency ?? 'USD') : null}</Field>
              <Field label="Qualified">{l.qualified_at ? formatDate(l.qualified_at) : null}</Field>
              {l.won_at ? <Field label="Won">{formatDate(l.won_at)}</Field> : null}
              {l.lost_at ? <Field label="Lost">{formatDate(l.lost_at)}</Field> : null}
            </dl>
          </Card>

          <Card className="p-4 md:p-5">
            <h2 className="mb-3 text-base font-semibold text-navy">Tracking</h2>
            <dl className="space-y-3 font-mono text-xs">
              {[['utm_source', l.utm_source], ['utm_medium', l.utm_medium], ['utm_campaign', l.utm_campaign], ['utm_content', l.utm_content], ['utm_term', l.utm_term], ['click ID', l.click_id], ['landing page', l.landing_page]].map(([k, v]) => (
                <div key={k}><dt className="text-muted">{k}</dt><dd className="break-all text-ink">{v || '—'}</dd></div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-muted">Recorded manually for now. Automatic capture from your website arrives with website tracking (Stage 3).</p>
          </Card>

          <Card className="p-4 md:p-5">
            <h2 className="mb-1 text-base font-semibold text-navy">Orders</h2>
            <p className="text-sm text-muted">Order records and their link to this lead arrive in Phase 2.5. Nothing is shown here until real orders are recorded.</p>
          </Card>
        </div>

        <Card className="h-fit lg:col-span-3">
          <div className="border-b border-line px-4 py-3 md:px-5"><h2 className="text-base font-semibold text-navy">Activity</h2></div>
          <form className="space-y-3 border-b border-line p-4 md:px-5" onSubmit={(e) => { e.preventDefault(); setError(null); if (actBody.trim()) log.mutate(); }}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select label="Type" value={actType} onChange={(e) => setActType(e.target.value as LeadActivityType)}>
                {MANUAL_TYPES.map((t) => <option key={t} value={t}>{ACTIVITY_LABELS[t]}</option>)}
              </Select>
              {agencyMode ? (
                <Select label="Who can see it" value={actVisibility} onChange={(e) => setActVisibility(e.target.value as ActivityVisibility)}>
                  <option value="shared">Agency and client</option>
                  <option value="internal">Agency only</option>
                </Select>
              ) : null}
            </div>
            <label htmlFor="act-body" className="sr-only">Activity details</label>
            <textarea id="act-body" rows={3} maxLength={2000} placeholder="What happened?" value={actBody} onChange={(e) => setActBody(e.target.value)} className="block w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-base text-ink focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt-ring md:text-sm" />
            <div className="flex justify-end"><Button type="submit" disabled={!actBody.trim()} loading={log.isPending}>Log activity</Button></div>
          </form>
          {activities.isPending ? <div className="p-4"><Skeleton className="h-24" /></div> : activities.isError ? <ErrorState message={errorMessage(activities.error)} /> : (activities.data ?? []).length === 0 ? (
            <EmptyState icon="history" title="No activity yet" />
          ) : (
            <ul className="divide-y divide-line">
              {(activities.data ?? []).map((a) => (
                <li key={a.id} className="flex gap-3 px-4 py-3 md:px-5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cobalt-subtle text-cobalt"><Icon name={ACTIVITY_ICON[a.activity_type]} className="text-[18px]" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-wrap break-words text-sm text-ink">{a.body}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                      {ACTIVITY_LABELS[a.activity_type]} · {formatDateTime(a.created_at)}
                      {a.visibility === 'internal' ? <StatusPill tone="neutral">Agency only</StatusPill> : null}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {editing ? <EditLeadModal lead={l} assignees={assignees.data ?? []} campaigns={(campaigns.data ?? []).map((c) => ({ id: c.id, name: c.name }))} currency={currency} onClose={() => setEditing(false)} /> : null}
      {editingCustomer && customer.data ? <EditCustomerModal customer={customer.data} onClose={() => setEditingCustomer(false)} /> : null}
      <LostReasonModal key={String(lostOpen)} open={lostOpen} busy={changeStatus.isPending} onCancel={() => setLostOpen(false)} onConfirm={(reason) => changeStatus.mutate({ to: 'lost', reason })} />
      <Modal open={deleting} onClose={() => setDeleting(false)} title="Delete this lead?" footer={<><Button variant="secondary" onClick={() => setDeleting(false)}>Cancel</Button><Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>Delete lead</Button></>}>
        <p className="text-sm text-ink">The lead and its activity history will be permanently deleted. The customer record is kept.</p>
      </Modal>
    </>
  );
}
