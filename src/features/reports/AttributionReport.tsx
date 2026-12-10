import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatMoney, formatNumber, LEAD_SOURCE_LABELS, PLATFORM_LABELS } from '@/lib/format';
import { supabase } from '@/lib/supabase';

type Campaign = { id: string; name: string; platform: string; currency: string };
type Metric = { campaign_id: string; spend: number; impressions: number; clicks: number; platform_conversions: number };
type Lead = { id: string; campaign_id: string | null; status: string; source: string; source_label: string | null; qualified_at: string | null; estimated_value: number | null; created_at: string; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null };
type Order = { id: string; campaign_id: string | null; currency: string; total_amount: number; refunded_amount: number; counted: boolean; order_date: string };
type ReportSlice = { metrics: Metric[]; leads: Lead[]; orders: Order[] };
type ReportData = { campaigns: Campaign[]; current: ReportSlice; previous: ReportSlice; previousFrom: string; previousTo: string };
type CampaignReportRow = Campaign & { spend: number; impressions: number; clicks: number; platformConversions: number; leads: number; qualified: number; won: number; orders: number; revenue: [string, number][]; roas: number | null; ctr: number | null; cpc: number | null; cpl: number | null; costPerWon: number | null };

async function fetchAllPages<T>(makeQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; page < 20; page += 1) {
    const { data, error } = await makeQuery(page * 1000, page * 1000 + 999);
    if (error) throw new Error(error.message);
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < 1000) return rows;
  }
  throw new Error('This report contains more than 20,000 records. Narrow the reporting period and try again.');
}

function safeRatio(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

function percentChange(current: number, previous: number): string {
  if (previous === 0) return current === 0 ? 'No change' : 'New activity';
  const change = ((current - previous) / Math.abs(previous)) * 100;
  return `${change > 0 ? '+' : ''}${change.toFixed(1)}% vs previous period`;
}

function exportCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  const cell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const csv = [keys.map(cell).join(','), ...rows.map((row) => keys.map((key) => cell(row[key])).join(','))].join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url);
}

function currencyTotals(rows: CampaignReportRow[], key: 'spend' | 'revenue') {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (key === 'spend') totals.set(row.currency, (totals.get(row.currency) ?? 0) + row.spend);
    else for (const [currency, amount] of row.revenue) totals.set(currency, (totals.get(currency) ?? 0) + amount);
  }
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function MetricTile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <Card className="p-4"><p className="text-xs font-medium text-muted">{label}</p><p className="mt-2 text-2xl font-semibold tracking-tight text-navy">{value}</p>{detail ? <p className="mt-1 text-xs text-muted">{detail}</p> : null}</Card>;
}

export function AttributionReport({ clientId, clientName, from, to }: { clientId?: string; clientName?: string; from: string; to: string }) {
  const report = useQuery({
    queryKey: ['campaign-attribution', clientId, from, to],
    enabled: Boolean(clientId && from && to && from <= to),
    queryFn: async (): Promise<ReportData> => {
      const dayMs = 86400000;
      const fromDate = new Date(`${from}T00:00:00.000Z`);
      const toDate = new Date(`${to}T00:00:00.000Z`);
      const periodDays = Math.round((toDate.getTime() - fromDate.getTime()) / dayMs) + 1;
      const previousToDate = new Date(fromDate.getTime() - dayMs);
      const previousFromDate = new Date(previousToDate.getTime() - (periodDays - 1) * dayMs);
      const previousFrom = previousFromDate.toISOString().slice(0, 10);
      const previousTo = previousToDate.toISOString().slice(0, 10);
      const [campaigns, currentMetrics, currentLeads, currentOrders, previousMetrics, previousLeads, previousOrders] = await Promise.all([
        fetchAllPages<Campaign>((start, end) => supabase.from('campaigns').select('id,name,platform,currency').eq('client_org_id', clientId as string).range(start, end)),
        fetchAllPages<Metric>((start, end) => supabase.from('campaign_daily_metrics').select('campaign_id,spend,impressions,clicks,platform_conversions').eq('client_org_id', clientId as string).gte('metric_date', from).lte('metric_date', to).range(start, end)),
        fetchAllPages<Lead>((start, end) => supabase.from('leads').select('id,campaign_id,status,source,source_label,qualified_at,estimated_value,created_at,utm_source,utm_medium,utm_campaign').eq('client_org_id', clientId as string).gte('created_at', `${from}T00:00:00`).lte('created_at', `${to}T23:59:59.999`).range(start, end)),
        fetchAllPages<Order>((start, end) => supabase.from('order_overview').select('id,campaign_id,currency,total_amount,refunded_amount,counted,order_date').eq('client_org_id', clientId as string).gte('order_date', from).lte('order_date', to).range(start, end)),
        fetchAllPages<Metric>((start, end) => supabase.from('campaign_daily_metrics').select('campaign_id,spend,impressions,clicks,platform_conversions').eq('client_org_id', clientId as string).gte('metric_date', previousFrom).lte('metric_date', previousTo).range(start, end)),
        fetchAllPages<Lead>((start, end) => supabase.from('leads').select('id,campaign_id,status,source,source_label,qualified_at,estimated_value,created_at,utm_source,utm_medium,utm_campaign').eq('client_org_id', clientId as string).gte('created_at', `${previousFrom}T00:00:00`).lte('created_at', `${previousTo}T23:59:59.999`).range(start, end)),
        fetchAllPages<Order>((start, end) => supabase.from('order_overview').select('id,campaign_id,currency,total_amount,refunded_amount,counted,order_date').eq('client_org_id', clientId as string).gte('order_date', previousFrom).lte('order_date', previousTo).range(start, end)),
      ]);
      return { campaigns, current: { metrics: currentMetrics, leads: currentLeads, orders: currentOrders }, previous: { metrics: previousMetrics, leads: previousLeads, orders: previousOrders }, previousFrom, previousTo };
    },
  });

  const rows = useMemo<CampaignReportRow[]>(() => {
    const data = report.data;
    if (!data) return [];
    return data.campaigns.map((campaign) => {
      const metrics = data.current.metrics.filter((m) => m.campaign_id === campaign.id);
      const spend = metrics.reduce((sum, m) => sum + Number(m.spend || 0), 0);
      const impressions = metrics.reduce((sum, m) => sum + Number(m.impressions || 0), 0);
      const clicks = metrics.reduce((sum, m) => sum + Number(m.clicks || 0), 0);
      const platformConversions = metrics.reduce((sum, m) => sum + Number(m.platform_conversions || 0), 0);
      const leads = data.current.leads.filter((lead) => lead.campaign_id === campaign.id);
      const orders = data.current.orders.filter((order) => order.campaign_id === campaign.id && order.counted);
      const revenueByCurrency = new Map<string, number>();
      for (const order of orders) revenueByCurrency.set(order.currency, (revenueByCurrency.get(order.currency) ?? 0) + Number(order.total_amount) - Number(order.refunded_amount));
      const revenue = [...revenueByCurrency.entries()];
      const roas = revenue.length === 1 && revenue[0][0] === campaign.currency && spend > 0 ? revenue[0][1] / spend : null;
      const won = leads.filter((lead) => lead.status === 'won').length;
      return { ...campaign, spend, impressions, clicks, platformConversions, leads: leads.length, qualified: leads.filter((lead) => Boolean(lead.qualified_at)).length, won, orders: orders.length, revenue, roas, ctr: safeRatio(clicks, impressions), cpc: safeRatio(spend, clicks), cpl: safeRatio(spend, leads.length), costPerWon: safeRatio(spend, won) };
    }).sort((a, b) => b.spend - a.spend);
  }, [report.data]);

  const sourceRows = useMemo(() => {
    const groups = new Map<string, { source: string; leads: number; qualified: number; won: number }>();
    for (const lead of report.data?.current.leads ?? []) {
      const source = lead.source_label?.trim() || LEAD_SOURCE_LABELS[lead.source as keyof typeof LEAD_SOURCE_LABELS] || lead.source;
      const row = groups.get(source) ?? { source, leads: 0, qualified: 0, won: 0 };
      row.leads += 1;
      if (lead.qualified_at) row.qualified += 1;
      if (lead.status === 'won') row.won += 1;
      groups.set(source, row);
    }
    return [...groups.values()].sort((a, b) => b.leads - a.leads);
  }, [report.data]);

  const unlinked = useMemo(() => {
    const groups = new Map<string, { source: string; medium: string; campaign: string; count: number }>();
    for (const lead of report.data?.current.leads ?? []) {
      if (lead.campaign_id || !(lead.utm_source || lead.utm_medium || lead.utm_campaign)) continue;
      const source = lead.utm_source || '—', medium = lead.utm_medium || '—', campaign = lead.utm_campaign || '—';
      const key = `${source}\u0000${medium}\u0000${campaign}`;
      const item = groups.get(key) ?? { source, medium, campaign, count: 0 };
      item.count += 1; groups.set(key, item);
    }
    return [...groups.values()].sort((a, b) => b.count - a.count);
  }, [report.data]);

  const totals = useMemo(() => {
    const leads = rows.reduce((sum, row) => sum + row.leads, 0);
    const qualified = rows.reduce((sum, row) => sum + row.qualified, 0);
    const won = rows.reduce((sum, row) => sum + row.won, 0);
    const orders = rows.reduce((sum, row) => sum + row.orders, 0);
    return { leads, qualified, won, orders, spend: currencyTotals(rows, 'spend'), revenue: currencyTotals(rows, 'revenue') };
  }, [rows]);

  const previousTotals = useMemo(() => {
    const previous = report.data?.previous;
    if (!previous) return { leads: 0, won: 0, orders: 0, spend: [] as [string, number][] };
    const currencyByCampaign = new Map((report.data?.campaigns ?? []).map((campaign) => [campaign.id, campaign.currency]));
    const spendByCurrency = new Map<string, number>();
    for (const metric of previous.metrics) {
      const currency = currencyByCampaign.get(metric.campaign_id) ?? 'Unknown currency';
      spendByCurrency.set(currency, (spendByCurrency.get(currency) ?? 0) + Number(metric.spend || 0));
    }
    return {
      leads: previous.leads.filter((lead) => Boolean(lead.campaign_id)).length,
      won: previous.leads.filter((lead) => Boolean(lead.campaign_id) && lead.status === 'won').length,
      orders: previous.orders.filter((order) => Boolean(order.campaign_id) && order.counted).length,
      spend: [...spendByCurrency.entries()],
    };
  }, [report.data]);

  if (!clientId) return <Card className="mt-5 p-5"><p className="text-sm text-muted">Choose a client workspace to view campaign attribution.</p></Card>;
  if (report.isPending) return <Card className="mt-5 space-y-3 p-5"><Skeleton className="h-6 w-48" /><Skeleton className="h-12" /><Skeleton className="h-12" /></Card>;
  if (report.isError) return <div className="mt-5"><ErrorState message={report.error.message} onRetry={() => void report.refetch()} /></div>;

  return (
    <div className="report-print-root mt-6 space-y-5">
      <div className="report-no-print flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-semibold text-navy">Campaign performance & attribution</h2><p className="mt-1 text-sm text-muted">Track advertising costs through CRM leads and paid orders for {from} to {to}.</p><p className="mt-1 text-xs text-muted">Compared with the previous equal-length period: {report.data.previousFrom} to {report.data.previousTo}.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => window.print()} className="rounded-lg bg-cobalt px-3 py-2 text-sm font-medium text-white hover:opacity-90">Print / Save PDF</button><button type="button" onClick={() => exportCsv(`aderova-campaign-attribution-${from}-to-${to}.csv`, rows.map((row) => ({ campaign: row.name, platform: PLATFORM_LABELS[row.platform] ?? row.platform, currency: row.currency, spend: row.spend, impressions: row.impressions, clicks: row.clicks, platform_reported_conversions: row.platformConversions, ctr_percent: row.ctr === null ? '' : (row.ctr * 100).toFixed(2), cpc: row.cpc ?? '', crm_leads: row.leads, qualified_leads: row.qualified, won_leads: row.won, cost_per_lead: row.cpl ?? '', cost_per_won: row.costPerWon ?? '', paid_orders: row.orders, net_revenue: row.revenue.map(([currency, amount]) => `${currency} ${amount.toFixed(2)}`).join(' | '), roas: row.roas ?? '' })))} disabled={!rows.length} className="rounded-lg border border-line px-3 py-2 text-sm font-medium text-navy hover:bg-cloud disabled:opacity-50">Export attribution CSV</button></div></div>
      <header className="report-print-only border-b-2 border-navy pb-4">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-cobalt">ADEROVA DIGITAL · ADEROVA PULSE</p>
        <h1 className="mt-2 text-2xl font-bold text-navy">Campaign performance report</h1>
        <p className="mt-1 text-base font-semibold text-ink">{clientName || 'Client workspace'}</p>
        <p className="mt-1 text-sm text-muted">Reporting period: {from} to {to}</p>
        <p className="text-sm text-muted">Comparison period: {report.data.previousFrom} to {report.data.previousTo}</p>
        <p className="mt-2 text-xs text-muted">Generated {new Date().toLocaleString()}</p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricTile label="CRM leads" value={formatNumber(totals.leads)} detail={`${formatNumber(totals.qualified)} qualified · ${percentChange(totals.leads, previousTotals.leads)}`} />
        <MetricTile label="Won leads" value={formatNumber(totals.won)} detail={`${totals.leads ? `${((totals.won / totals.leads) * 100).toFixed(1)}% of attributed leads` : 'No attributed leads'} · ${percentChange(totals.won, previousTotals.won)}`} />
        <MetricTile label="Paid orders" value={formatNumber(totals.orders)} detail={`Attributed orders · ${percentChange(totals.orders, previousTotals.orders)}`} />
        <MetricTile label="Ad spend" value={totals.spend.length ? totals.spend.map(([currency, amount]) => formatMoney(amount, currency)).join(' · ') : '—'} detail={`Previous period: ${previousTotals.spend.length ? previousTotals.spend.map(([currency, amount]) => formatMoney(amount, currency)).join(' · ') : '—'}`} />
      </div>
      {totals.revenue.length ? <Card className="px-4 py-3"><p className="text-xs font-medium text-muted">Net attributed revenue</p><p className="mt-1 text-lg font-semibold text-navy">{totals.revenue.map(([currency, amount]) => formatMoney(amount, currency)).join(' · ')}</p><p className="mt-1 text-xs text-muted">Paid, non-cancelled orders less recorded refunds. Currency totals are kept separate.</p></Card> : null}

      <Card className="overflow-hidden">
        <div className="border-b border-line px-4 py-3">
          <h3 className="text-sm font-semibold text-navy">Lead performance by form / source</h3>
          <p className="mt-1 text-xs text-muted">All CRM leads for this client workspace, including leads not assigned to an advertising campaign. Separate iframe forms remain visible as separate sources.</p>
        </div>
        {sourceRows.length === 0 ? <p className="p-5 text-sm text-muted">No CRM leads recorded for this period.</p> : (
          <div className="overflow-x-auto" data-horizontal-scroll>
            <table className="min-w-[620px] w-full text-left text-sm">
              <thead className="bg-cloud text-xs text-muted"><tr>{['Form / source','Leads','Qualified','Won','Lead-to-won rate'].map((label) => <th key={label} className="whitespace-nowrap px-4 py-3 font-medium">{label}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {sourceRows.map((row) => <tr key={row.source}>
                  <td className="px-4 py-3 font-medium text-ink">{row.source}</td>
                  <td className="px-4 py-3">{formatNumber(row.leads)}</td>
                  <td className="px-4 py-3">{formatNumber(row.qualified)}</td>
                  <td className="px-4 py-3">{formatNumber(row.won)}</td>
                  <td className="px-4 py-3">{row.leads ? `${((row.won / row.leads) * 100).toFixed(1)}%` : '—'}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3"><div><h3 className="text-sm font-semibold text-navy">Campaign funnel & efficiency</h3><p className="mt-1 text-xs text-muted">CRM-attributed leads and paid orders are kept separate from platform-reported conversions.</p></div><span className="text-xs text-muted">{formatNumber(rows.length)} campaigns</span></div>
        {rows.length === 0 ? <p className="p-5 text-sm text-muted">No campaign records found for this workspace.</p> : (
          <div className="overflow-x-auto"><table className="min-w-[1420px] w-full text-left text-sm"><thead className="bg-cloud text-xs text-muted"><tr>{['Campaign','Spend','Impressions','Clicks','Platform conversions','CTR','CPC','CRM leads','Qualified','Won','Cost / lead','Cost / won','Paid orders','Net revenue','ROAS'].map((label) => <th key={label} className="whitespace-nowrap px-3 py-3 font-medium">{label}</th>)}</tr></thead><tbody className="divide-y divide-line">{rows.map((row) => <tr key={row.id}><td className="px-3 py-3"><p className="font-medium text-ink">{row.name}</p><p className="text-xs text-muted">{PLATFORM_LABELS[row.platform] ?? row.platform}</p></td><td className="whitespace-nowrap px-3 py-3">{formatMoney(row.spend,row.currency)}</td><td className="px-3 py-3">{formatNumber(row.impressions)}</td><td className="px-3 py-3">{formatNumber(row.clicks)}</td><td className="px-3 py-3">{formatNumber(row.platformConversions)}</td><td className="px-3 py-3">{row.ctr === null ? '—' : `${(row.ctr * 100).toFixed(2)}%`}</td><td className="whitespace-nowrap px-3 py-3">{row.cpc === null ? '—' : formatMoney(row.cpc,row.currency)}</td><td className="px-3 py-3">{formatNumber(row.leads)}</td><td className="px-3 py-3">{formatNumber(row.qualified)}</td><td className="px-3 py-3">{formatNumber(row.won)}</td><td className="whitespace-nowrap px-3 py-3">{row.cpl === null ? '—' : formatMoney(row.cpl,row.currency)}</td><td className="whitespace-nowrap px-3 py-3">{row.costPerWon === null ? '—' : formatMoney(row.costPerWon,row.currency)}</td><td className="px-3 py-3">{formatNumber(row.orders)}</td><td className="whitespace-nowrap px-3 py-3">{row.revenue.length ? row.revenue.map(([currency,value]) => formatMoney(value,currency)).join(' · ') : '—'}</td><td className="px-3 py-3">{row.roas === null ? '—' : `${row.roas.toFixed(2)}x`}</td></tr>)}</tbody></table></div>
        )}
      </Card>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3"><div><h3 className="text-sm font-semibold text-navy">UTM leads not linked to a campaign</h3><p className="mt-1 text-xs text-muted">Tracking parameters are present, but the CRM campaign field is empty. No automatic campaign matching is assumed.</p></div><button type="button" onClick={() => exportCsv(`aderova-unlinked-utm-leads-${from}-to-${to}.csv`, unlinked)} disabled={!unlinked.length} className="rounded-lg border border-line px-3 py-2 text-xs font-medium text-navy hover:bg-cloud disabled:opacity-50">Export UTM CSV</button></div>
        {unlinked.length === 0 ? <p className="p-5 text-sm text-muted">No unlinked UTM leads in this reporting period.</p> : <div className="overflow-x-auto"><table className="min-w-[560px] w-full text-left text-sm"><thead className="bg-cloud text-xs text-muted"><tr>{['UTM source','UTM medium','UTM campaign','Leads'].map((label) => <th key={label} className="px-4 py-3 font-medium">{label}</th>)}</tr></thead><tbody className="divide-y divide-line">{unlinked.map((item) => <tr key={`${item.source}-${item.medium}-${item.campaign}`}><td className="px-4 py-3">{item.source}</td><td className="px-4 py-3">{item.medium}</td><td className="px-4 py-3">{item.campaign}</td><td className="px-4 py-3 font-medium">{formatNumber(item.count)}</td></tr>)}</tbody></table></div>}
      </Card>
      <p className="text-xs text-muted">CTR = clicks ÷ impressions. CPC = ad spend ÷ clicks. Cost per lead and cost per won use CRM-linked leads. ROAS is shown only when attributed order currency matches campaign currency; it is net paid revenue ÷ ad spend, not profit. Platform-reported conversions are not treated as verified CRM leads or orders.</p>
    </div>
  );
}
