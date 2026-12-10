import { useState } from 'react';
import { useOutletContext } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { useClients } from '@/features/clients/api';
import { supabase } from '@/lib/supabase';
import type { PortalContext } from '@/app/portal-context';
import { AttributionReport } from './AttributionReport';
import { ReportSchedulePanel } from './ReportSchedulePanel';

type ExportKind = 'campaigns' | 'leads' | 'sales';
const columns: Record<ExportKind, { key: string; label: string }[]> = {
  campaigns: [
    { key: 'campaign_name', label: 'Campaign' }, { key: 'platform', label: 'Platform' }, { key: 'metric_date', label: 'Date' },
    { key: 'spend', label: 'Spend' }, { key: 'impressions', label: 'Impressions' }, { key: 'reach', label: 'Reach' },
    { key: 'clicks', label: 'Clicks' }, { key: 'platform_leads', label: 'Platform leads' }, { key: 'platform_conversions', label: 'Platform conversions' },
    { key: 'platform_conversion_value', label: 'Platform conversion value' },
  ],
  leads: [
    { key: 'customer_name', label: 'Customer' }, { key: 'customer_email', label: 'Email' }, { key: 'customer_phone', label: 'Phone' },
    { key: 'status', label: 'Status' }, { key: 'source', label: 'Source' }, { key: 'campaign_name', label: 'Campaign' },
    { key: 'utm_source', label: 'UTM source' }, { key: 'utm_medium', label: 'UTM medium' }, { key: 'utm_campaign', label: 'UTM campaign' },
    { key: 'estimated_value', label: 'Estimated value' }, { key: 'created_at', label: 'Created at' },
  ],
  sales: [
    { key: 'order_number', label: 'Order number' }, { key: 'customer_name', label: 'Customer' }, { key: 'order_date', label: 'Order date' },
    { key: 'payment_status', label: 'Payment status' }, { key: 'fulfilment_status', label: 'Fulfilment status' }, { key: 'currency', label: 'Currency' },
    { key: 'total_amount', label: 'Total amount' }, { key: 'refunded_amount', label: 'Refunded amount' }, { key: 'campaign_name', label: 'Campaign' },
    { key: 'attribution_status', label: 'Attribution' }, { key: 'counted', label: 'Counted as revenue' },
  ],
};

function csvCell(value: unknown) {
  const raw = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return `"${raw.replaceAll('"', '""')}"`;
}
function downloadCsv(filename: string, rows: Record<string, unknown>[], kind: ExportKind) {
  const fields = columns[kind];
  const csv = [fields.map((f) => csvCell(f.label)).join(','), ...rows.map((row) => fields.map((f) => csvCell(row[f.key])).join(','))].join('\r\n');
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url);
}

export function ReportsPage({ mode }: { mode: 'agency' | 'portal' }) {
  const outlet = useOutletContext<PortalContext | undefined>();
  const clients = useClients();
  const [selectedClient, setSelectedClient] = useState('');
  const clientId = mode === 'portal' ? outlet?.access.organization.id : selectedClient || clients.data?.[0]?.id;
  const clientName = mode === 'portal' ? outlet?.access.organization.name : clients.data?.find((client) => client.id === clientId)?.name;
  const [from, setFrom] = useState(() => new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState<ExportKind | null>(null);
  const [message, setMessage] = useState('');

  async function exportReport(kind: ExportKind) {
    if (!clientId || !from || !to || from > to) return;
    setLoading(kind); setMessage('');
    try {
      let rows: Record<string, unknown>[] = [];
      if (kind === 'campaigns') {
        const [campaignResult, metricsResult] = await Promise.all([
          supabase.from('campaigns').select('id,name,platform').eq('client_org_id', clientId),
          supabase.from('campaign_daily_metrics').select('campaign_id,metric_date,spend,impressions,reach,clicks,platform_leads,platform_conversions,platform_conversion_value').eq('client_org_id', clientId).gte('metric_date', from).lte('metric_date', to).order('metric_date', { ascending: false }),
        ]);
        if (campaignResult.error) throw campaignResult.error;
        if (metricsResult.error) throw metricsResult.error;
        const lookup = new Map((campaignResult.data ?? []).map((c) => [c.id, c]));
        rows = (metricsResult.data ?? []).map((m) => ({ ...m, campaign_name: lookup.get(m.campaign_id)?.name ?? 'Unknown campaign', platform: lookup.get(m.campaign_id)?.platform ?? '' }));
      } else if (kind === 'leads') {
        const { data, error } = await supabase.from('lead_overview').select('*').eq('client_org_id', clientId).gte('created_at', `${from}T00:00:00`).lte('created_at', `${to}T23:59:59.999`).order('created_at', { ascending: false });
        if (error) throw error;
        rows = (data ?? []) as unknown as Record<string, unknown>[];
      } else {
        const { data, error } = await supabase.from('order_overview').select('*').eq('client_org_id', clientId).gte('order_date', from).lte('order_date', to).order('order_date', { ascending: false });
        if (error) throw error;
        rows = (data ?? []) as unknown as Record<string, unknown>[];
      }
      const safeName = kind === 'campaigns' ? 'campaign-performance' : kind === 'leads' ? 'lead-register' : 'sales-orders';
      downloadCsv(`aderova-pulse-${safeName}-${from}-to-${to}.csv`, rows, kind);
      setMessage(`${rows.length} rows exported successfully.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'The report could not be exported.');
    } finally { setLoading(null); }
  }

  return (
    <>
      <PageHeader title="Reports" description="Export campaign performance, lead records and sales data for the selected reporting period." />
      {mode === 'agency' ? <div className="mb-4 max-w-sm"><Select label="Client workspace" value={clientId ?? ''} onChange={(e) => setSelectedClient(e.target.value)}>{(clients.data ?? []).map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</Select></div> : null}
      <Card className="mb-4 p-5"><h2 className="mb-3 text-sm font-semibold text-navy">Reporting period</h2><div className="grid gap-3 sm:grid-cols-2 sm:max-w-xl"><Input label="From" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /><Input label="To" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></div></Card>
      <div className="grid gap-4 md:grid-cols-3">
        {([['campaigns','Campaign performance','Daily spend, impressions, clicks and platform-reported results.','campaign'],['leads','Lead register','Customer contact, source, campaign and lead status.','contacts'],['sales','Sales & orders','Payment, fulfilment, revenue, refunds and attribution.','receipt_long']] as const).map(([kind,title,description,icon]) => (
          <Card key={kind} className="flex flex-col p-5"><div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-cobalt-subtle text-cobalt"><span className="material-symbols-rounded">{icon}</span></div><h2 className="font-semibold text-navy">{title}</h2><p className="mt-1 mb-5 flex-1 text-sm text-muted">{description}</p><Button onClick={() => void exportReport(kind)} loading={loading === kind} disabled={!clientId || !from || !to || from > to}>Export CSV</Button></Card>
        ))}
      </div>
      {message ? <p role="status" className="mt-4 rounded-lg bg-cloud px-4 py-3 text-sm text-muted">{message}</p> : null}
      <AttributionReport clientId={clientId} clientName={clientName} from={from} to={to} />
      <ReportSchedulePanel clientId={clientId} timezone={mode === 'portal' ? outlet?.access.organization.timezone ?? 'UTC' : clients.data?.find((client) => client.id === clientId)?.timezone ?? 'UTC'} />
      <p className="mt-4 text-xs text-muted">Exports are generated in your browser. Only records visible to your account's workspace permissions are included.</p>
    </>
  );
}
