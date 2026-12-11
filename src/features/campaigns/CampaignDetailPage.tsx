import { useMemo, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { KpiCard } from '@/components/ui/KpiCard';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusPill, type PillTone } from '@/components/ui/StatusPill';
import { SpendChart } from '@/features/dashboard/charts';
import { errorMessage } from '@/lib/errors';
import {
  formatDate, formatMoney, formatNumber, formatPercent, OBJECTIVE_LABELS, PLATFORM_LABELS, ratio, STATUS_LABELS, toISODate,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CampaignEventType, CampaignStatus, EventVisibility, MetricRow } from '@/types/database';
import {
  addCampaignNote, deleteCampaign, deleteMetric, saveMetric, useCampaign, useCampaignEvents, useCampaignMetrics, useCampaignAdPerformance,
  type MetricInput,
} from './api';
import { useCampaignRights } from './permissions';
import { refreshCampaignData } from './refresh';

const STATUS_TONE: Record<CampaignStatus, PillTone> = { draft: 'neutral', active: 'success', paused: 'warning', completed: 'info', archived: 'neutral' };
const EVENT_ICON: Record<CampaignEventType, string> = { created: 'add_circle', note: 'sticky_note_2', status_change: 'sync_alt', budget_change: 'payments' };

type Tab = 'overview' | 'daily' | 'timeline';

function toNumber(raw: string, label: string, whole: boolean): number {
  const n = Number(raw.replace(/,/g, '').trim() || '0');
  if (!Number.isFinite(n) || n < 0) throw new Error(`${label} must be a number of 0 or more`);
  if (whole && !Number.isInteger(n)) throw new Error(`${label} must be a whole number`);
  return n;
}

function MetricModal({ campaignId, row, onClose }: { campaignId: string; row: MetricRow | 'new' | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const editing = row !== null && row !== 'new' ? row : null;
  const [date, setDate] = useState(editing?.metric_date ?? toISODate(new Date()));
  const [v, setV] = useState({
    spend: String(editing?.spend ?? ''), impressions: String(editing?.impressions ?? ''), reach: String(editing?.reach ?? ''),
    clicks: String(editing?.clicks ?? ''), leads: String(editing?.platform_leads ?? ''),
    conversions: String(editing?.platform_conversions ?? ''), value: String(editing?.platform_conversion_value ?? ''),
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: ChangeEvent<HTMLInputElement>) => setV((p) => ({ ...p, [k]: e.target.value }));

  const save = useMutation({
    mutationFn: async () => {
      const input: MetricInput = {
        campaign_id: campaignId,
        metric_date: date,
        spend: toNumber(v.spend, 'Spend', false),
        impressions: toNumber(v.impressions, 'Impressions', true),
        reach: toNumber(v.reach, 'Reach', true),
        clicks: toNumber(v.clicks, 'Clicks', true),
        platform_leads: toNumber(v.leads, 'Platform-reported leads', true),
        platform_conversions: toNumber(v.conversions, 'Platform-reported conversions', true),
        platform_conversion_value: toNumber(v.value, 'Platform-reported conversion value', false),
      };
      await saveMetric(input);
    },
    onSuccess: async () => {
      await refreshCampaignData(queryClient);
      onClose();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  if (row === null) return null;
  const tomorrow = toISODate(new Date(Date.now() + 86_400_000));
  return (
    <Modal open onClose={onClose} title={editing ? 'Edit daily metrics' : 'Add daily metrics'}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(null); save.mutate(); }}>
        <Input label="Date" type="date" required value={date} min="2000-01-01" max={tomorrow} disabled={editing !== null} onChange={(e) => setDate(e.target.value)} hint={editing ? undefined : 'Saving a date that already has data replaces it.'} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Ad spend" inputMode="decimal" value={v.spend} onChange={set('spend')} />
          <Input label="Impressions" inputMode="numeric" value={v.impressions} onChange={set('impressions')} />
          <Input label="Reach" inputMode="numeric" value={v.reach} onChange={set('reach')} />
          <Input label="Link clicks" inputMode="numeric" value={v.clicks} onChange={set('clicks')} />
          <Input label="Platform-reported leads" inputMode="numeric" value={v.leads} onChange={set('leads')} />
          <Input label="Platform-reported conversions" inputMode="numeric" value={v.conversions} onChange={set('conversions')} />
          <Input label="Platform-reported conversion value" inputMode="decimal" value={v.value} onChange={set('value')} hint="Not confirmed revenue." />
        </div>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.isPending}>Save</Button>
        </div>
      </form>
    </Modal>
  );
}

interface CampaignDetailPageProps {
  /** Route prefix of the campaign list, used for the back link. */
  base: string;
  mode: 'agency' | 'client';
}

export function CampaignDetailPage({ base, mode }: CampaignDetailPageProps) {
  const { campaignId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const campaign = useCampaign(campaignId);
  const metrics = useCampaignMetrics(campaignId);
  const events = useCampaignEvents(campaignId);
  const { canWrite: agencyWrite, canDelete } = useCampaignRights();
  const canWrite = mode === 'agency' && agencyWrite;
  const [tab, setTab] = useState<Tab>('overview');
  const [editing, setEditing] = useState<MetricRow | 'new' | null>(null);
  const [removing, setRemoving] = useState<MetricRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [note, setNote] = useState('');
  const [noteVisibility, setNoteVisibility] = useState<EventVisibility>('internal');
  const [actionError, setActionError] = useState<string | null>(null);

  const sums = useMemo(() => {
    const rows = metrics.data ?? [];
    return rows.reduce(
      (a, r) => ({
        spend: a.spend + r.spend, impressions: a.impressions + r.impressions, reach: a.reach + r.reach, clicks: a.clicks + r.clicks,
        leads: a.leads + r.platform_leads, conversions: a.conversions + r.platform_conversions, value: a.value + r.platform_conversion_value,
      }),
      { spend: 0, impressions: 0, reach: 0, clicks: 0, leads: 0, conversions: 0, value: 0 },
    );
  }, [metrics.data]);

  const series = useMemo(
    () => [...(metrics.data ?? [])].reverse().map((r) => ({
      metric_date: r.metric_date, spend: r.spend, impressions: r.impressions, clicks: r.clicks,
      platform_leads: r.platform_leads, platform_conversion_value: r.platform_conversion_value,
    })),
    [metrics.data],
  );

  const removeMetric = useMutation({
    mutationFn: (id: string) => deleteMetric(id),
    onSuccess: async () => { await refreshCampaignData(queryClient); setRemoving(null); },
    onError: (e) => setActionError(errorMessage(e)),
  });
  const removeCampaign = useMutation({
    mutationFn: () => deleteCampaign(campaignId as string),
    onSuccess: async () => { await refreshCampaignData(queryClient); navigate(base); },
    onError: (e) => setActionError(errorMessage(e)),
  });
  const addNote = useMutation({
    mutationFn: () => addCampaignNote(campaignId as string, note.trim(), noteVisibility),
    onSuccess: async () => { setNote(''); await queryClient.invalidateQueries({ queryKey: ['campaign-events', campaignId] }); },
    onError: (e) => setActionError(errorMessage(e)),
  });

  if (campaign.isPending) return <Skeleton className="h-48" />;
  if (campaign.isError) return <Card><ErrorState message={errorMessage(campaign.error)} onRetry={() => void campaign.refetch()} /></Card>;
  if (!campaign.data) {
    return <Card><EmptyState icon="search_off" title="Campaign not found" description="It may not exist, or you may not have access to it." action={<LinkButton to={base} variant="secondary">Back to campaigns</LinkButton>} /></Card>;
  }
  const c = campaign.data;
  const money = (v: number) => formatMoney(v, c.currency);
  const costPerLead = ratio(sums.spend, sums.leads);
  const ctr = ratio(sums.clicks, sums.impressions);
  const cpc = ratio(sums.spend, sums.clicks);
  const platformReturn = ratio(sums.value, sums.spend);

  const tabButton = (id: Tab, label: string) => (
    <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
      className={cn('min-h-10 shrink-0 rounded-md px-4 text-sm font-semibold transition-colors', tab === id ? 'bg-cobalt text-white' : 'text-muted hover:text-ink')}>
      {label}
    </button>
  );

  return (
    <>
      <Link to={base} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-cobalt hover:underline">
        <Icon name="arrow_back" className="text-[18px]" /> Campaigns
      </Link>
      <PageHeader
        title={c.name}
        description={`${PLATFORM_LABELS[c.platform]} · ${OBJECTIVE_LABELS[c.objective]} · ${c.currency}`}
        actions={
          <>
            <StatusPill tone={STATUS_TONE[c.status]}>{c.platform === 'meta' && c.status === 'archived' ? 'Inactive' : STATUS_LABELS[c.status]}</StatusPill>
            {canWrite ? <LinkButton to={`/agency/campaigns/${c.id}/edit`} variant="secondary" icon="edit">Edit</LinkButton> : null}
            {canDelete && mode === 'agency' ? <Button variant="ghost" icon="delete" className="hover:!text-danger" onClick={() => setDeleting(true)}>Delete</Button> : null}
          </>
        }
      />

      <div role="tablist" aria-label="Campaign sections" className="mb-4 flex gap-1 overflow-x-auto rounded-lg bg-white p-1 shadow-card ring-1 ring-line">
        {tabButton('overview', 'Overview')}
        {tabButton('daily', 'Daily data')}
        {tabButton('timeline', 'Timeline')}
      </div>

      <div role="tabpanel" className="space-y-4 md:space-y-6">
        {actionError ? <p role="alert" className="text-sm text-danger">{actionError}</p> : null}

        {tab === 'overview' ? (
          <>
            {metrics.isPending ? <Skeleton className="h-28" /> : metrics.isError ? <ErrorState message={errorMessage(metrics.error)} onRetry={() => void metrics.refetch()} /> : (
              <>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 md:gap-4">
                  <KpiCard label="Ad spend" icon="payments" value={money(sums.spend)} />
                  <KpiCard label="Impressions" icon="visibility" value={formatNumber(sums.impressions, true)} />
                  <KpiCard label="Link clicks" icon="ads_click" value={formatNumber(sums.clicks, true)} hint={ctr !== null ? `CTR ${formatPercent(ctr)}` : undefined} />
                  <KpiCard label="Cost per click" icon="ads_click" value={cpc !== null ? money(cpc) : '—'} />
                  <KpiCard label="Platform-reported leads" icon="contact_page" value={formatNumber(sums.leads)} hint="As reported by the ad platform" />
                  <KpiCard label="Cost per platform lead" icon="price_check" value={costPerLead !== null ? money(costPerLead) : '—'} />
                  <KpiCard label="Platform-reported value" icon="monetization_on" value={money(sums.value)} hint="Not confirmed revenue" />
                  <KpiCard label="Platform-reported return" icon="trending_up" value={platformReturn !== null ? `${platformReturn.toFixed(2)}x` : '—'} hint="Reported value ÷ spend. Not ROAS." />
                </div>
                {series.length > 0 ? (
                  <Card className="p-4 md:p-5">
                    <h2 className="text-base font-semibold text-navy">Spend over time</h2>
                    <p className="mb-3 text-xs text-muted">Source: Meta/TikTok/Google sync, manual entry and CSV import. Reported conversion value is not confirmed revenue.</p>
                    <SpendChart data={series} currency={c.currency} />
                  </Card>
                ) : (
                  <Card><EmptyState icon="monitoring" title="No metrics recorded yet" description={canWrite ? 'Add the first day of data, or import a CSV.' : 'Your agency will record performance here.'} action={canWrite ? <Button icon="add" onClick={() => { setTab('daily'); setEditing('new'); }}>Add daily metrics</Button> : undefined} /></Card>
                )}
              </>
            )}
            <Card className="p-4 md:p-5">
              <h2 className="mb-3 text-base font-semibold text-navy">Details</h2>
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ['Budget', c.budget_amount !== null ? `${money(c.budget_amount)} (${c.budget_type})` : 'Not set'],
                  ['Start', formatDate(c.start_date)], ['End', formatDate(c.end_date)], ['Created', formatDate(c.created_at)],
                ].map(([k, val]) => <div key={k}><dt className="text-xs font-semibold uppercase tracking-wider text-muted">{k}</dt><dd className="mt-1 text-sm text-ink">{val}</dd></div>)}
              </dl>
              {c.notes ? <p className="mt-4 whitespace-pre-wrap text-sm text-ink">{c.notes}</p> : null}
            </Card>

            <AdPerformanceSection campaignId={c.id} currency={c.currency} />
          </>
        ) : null}

        {tab === 'daily' ? (
          <Card>
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 md:px-5">
              <h2 className="text-base font-semibold text-navy">Daily data</h2>
              {canWrite ? <Button icon="add" onClick={() => setEditing('new')}>Add day</Button> : null}
            </div>
            {metrics.isPending ? <div className="p-4"><Skeleton className="h-32" /></div> : (metrics.data ?? []).length === 0 ? (
              <EmptyState icon="table_chart" title="No daily data yet" description={canWrite ? 'Add a day manually or import a CSV from Campaigns.' : undefined} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wider text-muted">
                      {['Date', 'Spend', 'Impr.', 'Reach', 'Clicks', 'Leads*', 'Conv.*', 'Value*', 'Source', ''].map((h) => <th key={h} className={cn('px-4 py-2.5', h !== 'Date' && h !== 'Source' && h !== '' && 'text-right')}>{h}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {(metrics.data ?? []).map((r) => (
                      <tr key={r.id}>
                        <td className="whitespace-nowrap px-4 py-2.5 font-medium text-ink">{formatDate(r.metric_date)}</td>
                        <td className="px-4 py-2.5 text-right">{money(r.spend)}</td>
                        <td className="px-4 py-2.5 text-right">{formatNumber(r.impressions)}</td>
                        <td className="px-4 py-2.5 text-right">{formatNumber(r.reach)}</td>
                        <td className="px-4 py-2.5 text-right">{formatNumber(r.clicks)}</td>
                        <td className="px-4 py-2.5 text-right">{formatNumber(r.platform_leads)}</td>
                        <td className="px-4 py-2.5 text-right">{formatNumber(r.platform_conversions)}</td>
                        <td className="px-4 py-2.5 text-right">{money(r.platform_conversion_value)}</td>
                        <td className="px-4 py-2.5"><StatusPill tone={r.source === 'csv' ? 'teal' : 'neutral'}>{r.source}</StatusPill></td>
                        <td className="whitespace-nowrap px-2 py-1 text-right">
                          {canWrite ? (
                            <>
                              <Button variant="ghost" className="!px-2.5" aria-label={`Edit ${formatDate(r.metric_date)}`} onClick={() => setEditing(r)}><Icon name="edit" /></Button>
                              <Button variant="ghost" className="!px-2.5 hover:!text-danger" aria-label={`Delete ${formatDate(r.metric_date)}`} onClick={() => setRemoving(r)}><Icon name="delete" /></Button>
                            </>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="px-4 py-3 text-xs text-muted">* Platform-reported: not confirmed leads, orders or revenue.</p>
              </div>
            )}
          </Card>
        ) : null}

        {tab === 'timeline' ? (
          <Card>
            <div className="border-b border-line px-4 py-3 md:px-5"><h2 className="text-base font-semibold text-navy">Timeline</h2></div>
            {canWrite ? (
              <form className="space-y-3 border-b border-line p-4 md:px-5" onSubmit={(e) => { e.preventDefault(); setActionError(null); if (note.trim()) addNote.mutate(); }}>
                <label htmlFor="note" className="block text-sm font-medium text-ink">Add a note</label>
                <textarea id="note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className="block w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-base text-ink focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt-ring md:text-sm" />
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div className="sm:w-64">
                    <Select label="Who can see it" value={noteVisibility} onChange={(e) => setNoteVisibility(e.target.value as EventVisibility)}>
                      <option value="internal">Agency only</option>
                      <option value="client">Agency and client</option>
                    </Select>
                  </div>
                  <Button type="submit" disabled={!note.trim()} loading={addNote.isPending}>Add note</Button>
                </div>
              </form>
            ) : null}
            {events.isPending ? <div className="p-4"><Skeleton className="h-24" /></div> : events.isError ? <ErrorState message={errorMessage(events.error)} /> : (events.data ?? []).length === 0 ? (
              <EmptyState icon="history" title="Nothing here yet" />
            ) : (
              <ul className="divide-y divide-line">
                {(events.data ?? []).map((ev) => (
                  <li key={ev.id} className="flex gap-3 px-4 py-3 md:px-5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cobalt-subtle text-cobalt"><Icon name={EVENT_ICON[ev.event_type]} className="text-[18px]" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="whitespace-pre-wrap break-words text-sm text-ink">{ev.body}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                        {formatDate(ev.created_at)}
                        {mode === 'agency' ? <StatusPill tone={ev.visibility === 'client' ? 'teal' : 'neutral'}>{ev.visibility === 'client' ? 'Client can see' : 'Agency only'}</StatusPill> : null}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}
      </div>

      <MetricModal key={editing === 'new' ? 'new' : editing?.id ?? 'none'} campaignId={c.id} row={editing} onClose={() => setEditing(null)} />
      <Modal open={removing !== null} onClose={() => setRemoving(null)} title="Delete this day?" footer={<><Button variant="secondary" onClick={() => setRemoving(null)}>Cancel</Button><Button variant="danger" loading={removeMetric.isPending} onClick={() => { setActionError(null); if (removing) removeMetric.mutate(removing.id); }}>Delete</Button></>}>
        <p className="text-sm text-ink">The figures for {removing ? formatDate(removing.metric_date) : ''} will be removed from every report.</p>
      </Modal>
      <Modal open={deleting} onClose={() => setDeleting(false)} title="Delete campaign?" footer={<><Button variant="secondary" onClick={() => setDeleting(false)}>Cancel</Button><Button variant="danger" loading={removeCampaign.isPending} onClick={() => { setActionError(null); removeCampaign.mutate(); }}>Delete campaign</Button></>}>
        <p className="text-sm text-ink">This permanently deletes {c.name} and all of its recorded daily metrics and timeline. Consider setting the status to Archived instead.</p>
      </Modal>
    </>
  );
}

function AdPerformanceSection({campaignId,currency}:{campaignId:string;currency:string}) {
  const query=useCampaignAdPerformance(campaignId);
  const money=(value:number)=>formatMoney(value,currency);
  if(query.isPending)return <Card className="p-4"><Skeleton className="h-24"/></Card>;
  if(query.isError)return <Card><ErrorState message={errorMessage(query.error)} onRetry={()=>void query.refetch()}/></Card>;
  const ads=query.data??[];
  if(!ads.length)return <Card className="p-4 md:p-5"><h2 className="mb-1 text-base font-semibold text-navy">Individual ad performance</h2><p className="text-sm text-muted">Ad-level Meta reporting will appear here after the next successful sync. Landing-page views require Meta to report the landing_page_view action.</p></Card>;
  const rows=ads.map(ad=>({ad,metrics:ad.ad_daily_metrics??[]}));
  const hasInsights=rows.some(({metrics})=>metrics.length>0);
  const totals=rows.reduce((a,x)=>{for(const m of x.metrics){a.spend+=Number(m.spend??0);a.views+=Number(m.landing_page_views??0);a.clicks+=Number(m.clicks??0);a.impressions+=Number(m.impressions??0);a.reach+=Number(m.reach??0);a.leads+=Number(m.platform_leads??0);a.conversions+=Number(m.platform_conversions??0);}return a;},{spend:0,views:0,clicks:0,impressions:0,reach:0,leads:0,conversions:0});
  return <Card className="min-w-0 overflow-hidden">
    <div className="border-b border-line px-4 py-3 md:px-5"><h2 className="text-base font-semibold text-navy">Individual ad performance</h2><p className="text-xs text-muted">Meta-reported daily results, refreshed automatically every five minutes.</p></div>
    <div className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-4 md:p-4">
      <KpiCard label="Ad spend" value={hasInsights?money(totals.spend):'—'}/>
      <KpiCard label="Landing-page views" value={hasInsights?formatNumber(totals.views):'—'}/>
      <KpiCard label="Cost per landing-page view" value={hasInsights&&totals.views>0?money(totals.spend/totals.views):'—'}/>
      <KpiCard label="Link clicks" value={hasInsights?formatNumber(totals.clicks):'—'}/>
    </div>
    <div className="overflow-x-auto"><table className="w-full min-w-[1400px] text-sm"><thead className="bg-cloud text-left text-xs uppercase tracking-wide text-muted"><tr><th className="px-4 py-3">Ad / ad set</th><th className="px-4 py-3">Ad set budget</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Spend</th><th className="px-4 py-3 text-right">Landing views</th><th className="px-4 py-3 text-right">Cost / view</th><th className="px-4 py-3 text-right">Clicks</th><th className="px-4 py-3 text-right">Impressions</th><th className="px-4 py-3 text-right">Reach</th><th className="px-4 py-3 text-right">CTR</th><th className="px-4 py-3 text-right">CPC</th><th className="px-4 py-3 text-right">CPM</th><th className="px-4 py-3 text-right">Leads</th><th className="px-4 py-3 text-right">Conversions</th></tr></thead><tbody className="divide-y divide-line">{rows.map(({ad,metrics})=>{const spend=metrics.reduce((v,m)=>v+Number(m.spend??0),0);const views=metrics.reduce((v,m)=>v+Number(m.landing_page_views??0),0);const clicks=metrics.reduce((v,m)=>v+Number(m.clicks??0),0);const impressions=metrics.reduce((v,m)=>v+Number(m.impressions??0),0);const reach=metrics.reduce((v,m)=>v+Number(m.reach??0),0);const leads=metrics.reduce((v,m)=>v+Number(m.platform_leads??0),0);const conversions=metrics.reduce((v,m)=>v+Number(m.platform_conversions??0),0);const ctr=impressions>0?clicks/impressions:null;const hasData=metrics.length>0;return <tr key={ad.id}><td className="max-w-[240px] px-4 py-3"><p className="truncate font-medium text-ink">{ad.name}</p><p className="truncate text-xs text-muted">{ad.ad_set?.name??'Ad set not available'}</p>{ad.landing_page_url?<a className="block max-w-[220px] truncate text-xs text-cobalt underline" href={ad.landing_page_url} target="_blank" rel="noreferrer">Landing page</a>:null}</td><td className="px-4 py-3 text-right tabular-nums">{ad.ad_set?.budget_amount!=null?`${money(Number(ad.ad_set.budget_amount))} / ${ad.ad_set.budget_type??'budget'} (ad set)`:ad.campaign?.budget_amount!=null?`${money(Number(ad.campaign.budget_amount))} / ${ad.campaign.budget_type??'budget'} (campaign)`:'—'}</td><td className="px-4 py-3"><StatusPill tone={ad.status==='active'?'success':ad.status==='paused'?'warning':'neutral'}>{ad.status==='active'?'Active':ad.status==='paused'?'Paused':'Inactive'}</StatusPill></td><td className="px-4 py-3 text-right tabular-nums">{hasData?money(spend):'—'}</td><td className="px-4 py-3 text-right tabular-nums">{hasData?formatNumber(views):'—'}</td><td className="px-4 py-3 text-right tabular-nums">{hasData&&views?money(spend/views):'—'}</td><td className="px-4 py-3 text-right tabular-nums">{hasData?formatNumber(clicks):'—'}</td><td className="px-4 py-3 text-right tabular-nums">{hasData?formatNumber(impressions):'—'}</td><td className="px-4 py-3 text-right tabular-nums">{hasData?formatNumber(reach):'—'}</td><td className="px-4 py-3 text-right tabular-nums">{hasData&&ctr!==null?formatPercent(ctr):'—'}</td><td className="px-4 py-3 text-right tabular-nums">{hasData&&clicks?money(spend/clicks):'—'}</td><td className="px-4 py-3 text-right tabular-nums">{hasData&&impressions?money(spend/impressions*1000):'—'}</td><td className="px-4 py-3 text-right tabular-nums">{hasData?formatNumber(leads):'—'}</td><td className="px-4 py-3 text-right tabular-nums">{hasData?formatNumber(conversions):'—'}</td></tr>})}</tbody></table></div>
    <p className="px-4 py-3 text-xs text-muted">{hasInsights?'Costs are calculated from Meta-reported spend and landing-page views.':'Meta returned ad names, delivery statuses and budgets, but no daily ad-level insight rows for this reporting window. Blank metrics are intentionally not shown as zero.'} Results may be delayed by Meta reporting.</p>
  </Card>;
}
