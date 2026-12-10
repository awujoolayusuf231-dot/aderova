import { useMemo, useState, type ReactNode } from 'react';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { KpiCard } from '@/components/ui/KpiCard';
import { LinkButton } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusPill } from '@/components/ui/StatusPill';
import { useClients } from '@/features/clients/api';
import { useAuth } from '@/features/auth/useAuth';
import { errorMessage } from '@/lib/errors';
import {
  formatDate, formatMoney, formatNumber, PLATFORM_LABELS, rangeFor, ratio, STATUS_LABELS, type RangePreset,
} from '@/lib/format';
import type { AdPlatform } from '@/types/database';
import { useCommerceSummary, useDashboardBreakdowns, useDashboardTotals, useEnsureExchangeRates, useLeadSeries, useLeadStats, useOrderCount, useStatusCounts, useWebsiteAnalyticsSummary, type DashboardFilters } from './api';
import { ClientChart, LeadChart, PlatformChart, SpendChart } from './charts';

interface DashboardViewProps {
  scope: 'agency' | 'client';
  /** Required for the client portal. */
  clientId?: string;
  baseCurrency?: string;
}

const PRESETS: { id: RangePreset; label: string }[] = [
  { id: '7d', label: 'Last 7 days' }, { id: '30d', label: 'Last 30 days' }, { id: '90d', label: 'Last 90 days' },
  { id: 'month', label: 'This month' }, { id: 'custom', label: 'Custom range' },
];

function ChartCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <Card className="p-4 md:p-5">
      <h2 className="text-base font-semibold text-navy">{title}</h2>
      {subtitle ? <p className="mb-3 text-xs text-muted">{subtitle}</p> : <div className="mb-3" />}
      {children}
    </Card>
  );
}

export function DashboardView({ scope, clientId, baseCurrency }: DashboardViewProps) {
  const isAgency = scope === 'agency';
  const [preset, setPreset] = useState<RangePreset>('30d');
  const [customFrom, setCustomFrom] = useState(() => rangeFor('30d').from);
  const [customTo, setCustomTo] = useState(() => rangeFor('30d').to);
  const [platform, setPlatform] = useState<AdPlatform | ''>('');
  const [clientFilter, setClientFilter] = useState('');
  const [currencyChoice, setCurrencyChoice] = useState('');

  const clients = useClients();
  const { agency } = useAuth();
  const preferredCurrency = baseCurrency ?? agency?.organization.base_currency ?? 'NGN';
  const range = useMemo(() => (preset === 'custom' ? { from: customFrom, to: customTo } : rangeFor(preset)), [preset, customFrom, customTo]);
  const rangeInvalid = range.from > range.to;

  const baseFilters: DashboardFilters = {
    from: range.from,
    to: range.to,
    clientId: isAgency ? clientFilter || null : (clientId ?? null),
    platform: platform || null,
    currency: null,
  };

  const sourceTotals = useDashboardTotals(baseFilters);
  const sourceCurrencies = (sourceTotals.data ?? []).map((t) => t.currency);
  const currencies = [...new Set([...sourceCurrencies, preferredCurrency])];
  const currency = currencies.includes(currencyChoice) ? currencyChoice : preferredCurrency;
  const hasSourceData = sourceCurrencies.length > 0;
  const fxRates = useEnsureExchangeRates(range.from, range.to, hasSourceData && Boolean(currency));
  const totals = useDashboardTotals({ ...baseFilters, reportCurrency: currency }, hasSourceData && fxRates.isSuccess);
  const row = totals.data?.[0] ?? null;
  const { series, platforms, clients: byClient } = useDashboardBreakdowns(baseFilters, currency, isAgency && !clientFilter, fxRates.isSuccess);
  const singleClient = baseFilters.clientId !== null;
  const status = useStatusCounts(baseFilters.clientId);
  const leadStats = useLeadStats({ from: range.from, to: range.to, clientId: baseFilters.clientId });
  const leadSeries = useLeadSeries({ from: range.from, to: range.to, clientId: baseFilters.clientId });
  const commerce = useCommerceSummary({ from: range.from, to: range.to, clientId: baseFilters.clientId, currency });
  const orderCount = useOrderCount({ from: range.from, to: range.to, clientId: baseFilters.clientId });
  const websiteAnalytics = useWebsiteAnalyticsSummary(singleClient ? baseFilters.clientId : null, range.from, range.to);
  const stats = leadStats.data ?? null;
  const commerceRow = commerce.data?.[0] ?? null;
  const attributedRoas = ratio(commerceRow?.attributed_revenue ?? 0, commerceRow?.ad_spend ?? 0);
  const platformFiltered = platform !== '';

  const activeClients = (clients.data ?? []).filter((c) => c.status === 'active').length;
  const stale = row?.last_updated ? Date.now() - new Date(row.last_updated).getTime() > 7 * 86_400_000 : false;
  const money = (v: number) => formatMoney(v, currency ?? 'USD', v >= 1_000_000);

  return (
    <div className="space-y-4 md:space-y-6">
      <Card className="p-4 md:p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select label="Date range" value={preset} onChange={(e) => setPreset(e.target.value as RangePreset)}>
            {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </Select>
          {isAgency ? (
            <Select label="Client" value={clientFilter} onChange={(e) => setClientFilter(e.target.value)}>
              <option value="">All clients</option>
              {(clients.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          ) : null}
          <Select label="Platform" value={platform} onChange={(e) => setPlatform(e.target.value as AdPlatform | '')}>
            <option value="">All platforms</option>
            {Object.entries(PLATFORM_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          {currencies.length > 1 ? (
            <Select label="Currency" value={currency ?? ''} onChange={(e) => setCurrencyChoice(e.target.value)} hint="Converts source currencies using daily historical rates.">
              {currencies.map((c) => <option key={c} value={c}>{c}{c === preferredCurrency ? ' · workspace' : ''}</option>)}
            </Select>
          ) : null}
        </div>
        {preset === 'custom' ? (
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:w-1/2">
            <Input label="From" type="date" value={customFrom} max={customTo} onChange={(e) => setCustomFrom(e.target.value)} />
            <Input label="To" type="date" value={customTo} min={customFrom} onChange={(e) => setCustomTo(e.target.value)} />
          </div>
        ) : null}
        {rangeInvalid ? <p role="alert" className="mt-3 text-sm text-danger">The start date must be before the end date.</p> : null}
      </Card>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <StatusPill tone="info">Source: advertising sync, manual entry and CSV import</StatusPill>
        {row?.last_updated ? <span>Last updated {formatDate(row.last_updated)}</span> : null}
        {fxRates.data?.latest_usd_ngn?.rate_date ? <span>Daily FX rates through {formatDate(fxRates.data.latest_usd_ngn.rate_date)}</span> : null}
        {stale ? <StatusPill tone="warning">Data may be outdated</StatusPill> : null}
        <span>Platform-reported figures are not confirmed sales.</span>
      </div>

      {sourceTotals.isError ? <Card><ErrorState message={errorMessage(sourceTotals.error)} onRetry={() => void sourceTotals.refetch()} /></Card> : null}
      {fxRates.isError ? <Card><ErrorState message="Exchange rates could not be loaded. Source-currency figures are not being relabelled as converted amounts." onRetry={() => void fxRates.refetch()} /></Card> : null}
      {row && (row as typeof row & { unconverted?: number }).unconverted ? <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">Some amounts could not be converted because a daily exchange rate is unavailable. Those amounts are excluded from converted totals.</p> : null}
      {fxRates.data && !fxRates.data.ok ? <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">Some daily FX rates could not be refreshed. The dashboard uses the latest available historical rate and excludes any amounts without a valid rate.</p> : null}
      {totals.isError ? (
        <Card><ErrorState message={errorMessage(totals.error)} onRetry={() => void totals.refetch()} /></Card>
      ) : sourceTotals.isPending || (hasSourceData && (fxRates.isPending || totals.isPending)) ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 md:gap-4">
            {isAgency ? <KpiCard label="Active clients" icon="groups" value={activeClients} hint="Workspaces in active status" /> : null}
            <KpiCard label="Ad spend" icon="payments" value={row ? money(row.spend) : '—'} hint={currency ? `Reported in ${currency}` : undefined} />
            <KpiCard label="Impressions" icon="visibility" value={row ? formatNumber(row.impressions, true) : '—'} />
            <KpiCard label="Reach" icon="groups_2" value={row ? formatNumber(row.reach, true) : '—'} hint="Sum of daily reach; may overcount people" />
            <KpiCard label={isAgency ? 'Clicks' : 'Link clicks'} icon="ads_click" value={row ? formatNumber(row.clicks, true) : '—'} />
            <KpiCard label="Platform-reported leads" icon="contact_page" value={row ? formatNumber(row.platform_leads) : '—'} hint="As reported by the ad platform" />
            {!isAgency ? (
              <KpiCard label="Cost per platform lead" icon="price_check" value={row && ratio(row.spend, row.platform_leads) !== null ? money(row.spend / row.platform_leads) : '—'} hint="Spend ÷ platform-reported leads" />
            ) : null}
            <KpiCard label={isAgency ? 'Total conversions' : 'Platform-reported conversions'} icon="shopping_cart_checkout" value={row ? formatNumber(row.platform_conversions) : '—'} hint="Reported by connected ad platforms; not confirmed CRM sales" />
            <KpiCard label="Platform-reported value" icon="monetization_on" value={row ? money(row.platform_conversion_value) : '—'} hint="Not confirmed revenue" />
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 md:gap-4">
            <KpiCard
              label="Website visitors"
              icon="group"
              value={singleClient && websiteAnalytics.data ? formatNumber(websiteAnalytics.data.visitors) : '—'}
              hint={!singleClient ? 'Select a client to view website traffic' : websiteAnalytics.isError ? 'Website analytics access or data is unavailable' : 'Unique anonymous visitors'}
              loading={singleClient && websiteAnalytics.isPending}
            />
            <KpiCard label={isAgency ? 'Leads' : 'CRM-recorded leads'} icon="contacts" value={stats ? formatNumber(stats.total) : '—'} hint={platformFiltered ? 'Not filtered by platform' : 'By creation date (UTC)'} />
            <KpiCard label="Qualified leads" icon="verified" value={stats ? formatNumber(stats.qualified) : '—'} hint="Reached Qualified or Won" />
            <KpiCard label="Won leads" icon="check_circle" value={stats ? formatNumber(stats.won) : '—'} hint="Leads manually confirmed as won" />
            <KpiCard
              label="Orders recorded"
              icon="receipt_long"
              value={orderCount.isError ? '—' : formatNumber(orderCount.data ?? 0)}
              hint={orderCount.isError ? 'Sales module access or data is unavailable' : 'All CRM orders in this period, including pending and unpaid'}
              loading={orderCount.isPending}
            />
            <KpiCard
              label="Paid orders recorded"
              icon="receipt"
              value={commerce.isError ? '—' : formatNumber(commerceRow?.orders_counted ?? 0)}
              hint={commerce.isError ? 'Sales module access or data is unavailable' : 'Paid, non-cancelled orders in this period'}
              loading={commerce.isPending}
            />
            <KpiCard
              label="Tracked net revenue"
              icon="monetization_on"
              value={commerce.isError ? '—' : money(commerceRow?.net_revenue ?? 0)}
              hint={commerce.isError ? 'Sales module access or data is unavailable' : 'Paid revenue after recorded refunds'}
              loading={commerce.isPending}
            />
            {!isAgency ? (
              <KpiCard
                label="ROAS (attributed revenue)"
                icon="trending_up"
                value={attributedRoas !== null ? `${attributedRoas.toFixed(2)}x` : '—'}
                hint={commerce.isError ? 'Sales module access or data is unavailable' : 'Campaign-attributed net revenue ÷ ad spend'}
                loading={commerce.isPending}
              />
            ) : null}
            {singleClient ? (
              <KpiCard label="Cost per lead (CRM)" icon="price_check" value={!platformFiltered && row && stats && stats.total > 0 ? money(row.spend / stats.total) : '—'} hint={platformFiltered ? 'Clear the platform filter to calculate' : 'Ad spend ÷ CRM-recorded leads'} />
            ) : null}
            <KpiCard
              label="Contribution after advertising"
              icon="account_balance"
              value={commerce.isError ? '—' : money(commerceRow?.contribution ?? 0)}
              hint={commerce.isError ? 'Sales module access or data is unavailable' : 'Net revenue less product costs, expenses and ad spend'}
              loading={commerce.isPending}
            />
          </div>

          {!hasSourceData ? (
            <Card>
              <EmptyState
                icon="monitoring"
                title="No campaign data in this period"
                description="Spend and platform figures appear here once campaign metrics are synced, entered or imported. Nothing on this page is sample data."
                action={isAgency ? <LinkButton to="/agency/campaigns" variant="secondary">Go to campaigns</LinkButton> : undefined}
              />
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-2">
              <ChartCard title="Spend over time" subtitle="Platform-reported conversion value is shown for comparison only; it is not confirmed revenue.">
                {series.isPending ? <Skeleton className="h-64" /> : series.isError ? <ErrorState message={errorMessage(series.error)} /> : <SpendChart data={series.data} currency={currency ?? 'USD'} />}
              </ChartCard>
              <ChartCard title="Platform comparison" subtitle="Ad spend by platform">
                {platforms.isPending ? <Skeleton className="h-64" /> : platforms.isError ? <ErrorState message={errorMessage(platforms.error)} /> : <PlatformChart data={platforms.data} currency={currency ?? 'USD'} />}
              </ChartCard>
              {isAgency && !clientFilter ? (
                <ChartCard title="Client performance" subtitle="Ad spend by client (top 8)">
                  {byClient.isPending ? <Skeleton className="h-64" /> : byClient.isError ? <ErrorState message={errorMessage(byClient.error)} /> : <ClientChart data={byClient.data} currency={currency ?? 'USD'} />}
                </ChartCard>
              ) : null}
              <ChartCard title="Campaign status" subtitle="All campaigns, regardless of date range">
                {status.isPending ? <Skeleton className="h-24" /> : (status.data ?? []).length === 0 ? (
                  <p className="text-sm text-muted">No campaigns yet.</p>
                ) : (
                  <ul className="space-y-2">
                    {(status.data ?? []).map((s) => {
                      const max = Math.max(...(status.data ?? []).map((x) => x.total), 1);
                      return (
                        <li key={s.status} className="flex items-center gap-3">
                          <span className="w-24 shrink-0 text-sm text-ink">{STATUS_LABELS[s.status]}</span>
                          <span className="h-3 flex-1 overflow-hidden rounded-full bg-cloud"><span className="block h-full rounded-full bg-cobalt" style={{ width: `${(s.total / max) * 100}%` }} /></span>
                          <span className="w-8 shrink-0 text-right text-sm font-semibold text-navy">{s.total}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </ChartCard>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-2">
            <ChartCard title="Lead generation" subtitle="New CRM-recorded leads per day (UTC), with how many reached Qualified.">
              {leadSeries.isPending ? <Skeleton className="h-64" /> : leadSeries.isError ? <ErrorState message={errorMessage(leadSeries.error)} /> : leadSeries.data.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted">No leads were recorded in this period.</p>
              ) : <LeadChart data={leadSeries.data} />}
            </ChartCard>
            {singleClient ? (
              <ChartCard title="Conversion funnel" subtitle="Each step shows where its figure comes from. Platform figures are not confirmed leads.">
                <Funnel
                  steps={[
                    { label: 'Link clicks', source: 'Ad platform', value: row?.clicks ?? 0 },
                    { label: 'Leads reported by the platform', source: 'Ad platform', value: row?.platform_leads ?? 0 },
                    { label: 'Leads recorded in the CRM', source: 'CRM', value: stats?.total ?? 0 },
                    { label: 'Qualified leads', source: 'CRM', value: stats?.qualified ?? 0 },
                    { label: 'Won leads', source: 'CRM', value: stats?.won ?? 0 },
                  ]}
                />
                {platformFiltered ? <p className="mt-2 text-xs text-muted">CRM steps ignore the platform filter.</p> : null}
              </ChartCard>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

function Funnel({ steps }: { steps: { label: string; source: string; value: number }[] }) {
  const max = Math.max(...steps.map((s) => s.value), 1);
  return (
    <ol className="space-y-3">
      {steps.map((s) => (
        <li key={s.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="text-ink">{s.label} <span className="text-xs text-muted">({s.source})</span></span>
            <span className="font-semibold text-navy">{formatNumber(s.value)}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-cloud"><div className="h-full rounded-full bg-cobalt" style={{ width: `${(s.value / max) * 100}%` }} /></div>
        </li>
      ))}
    </ol>
  );
}
