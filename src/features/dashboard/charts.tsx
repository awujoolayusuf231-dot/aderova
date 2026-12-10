import type { ReactNode } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDate, formatMoney, PLATFORM_LABELS } from '@/lib/format';
import type { DashboardClientRow, DashboardPlatformRow, DashboardSeriesRow, LeadSeriesRow } from '@/types/database';

const COLOR = { cobalt: '#3158D5', teal: '#14A6A0', grid: '#E5E9F0', muted: '#667085' };

const axisProps = { stroke: COLOR.muted, fontSize: 12, tickLine: false, axisLine: false } as const;

function ChartFrame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="img" aria-label={label} className="h-64 w-full">
      {children}
    </div>
  );
}

export function SpendChart({ data, currency }: { data: DashboardSeriesRow[]; currency: string }) {
  const total = data.reduce((s, r) => s + r.spend, 0);
  return (
    <ChartFrame label={`Daily advertising spend and platform-reported conversion value in ${currency}. Total spend ${formatMoney(total, currency)}.`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={COLOR.grid} vertical={false} />
          <XAxis dataKey="metric_date" tickFormatter={(v: string) => formatDate(v).replace(/,? \d{4}$/, '')} minTickGap={24} {...axisProps} />
          <YAxis width={56} tickFormatter={(v: number) => formatMoney(v, currency, true)} {...axisProps} />
          <Tooltip formatter={(v) => formatMoney(Number(v), currency)} labelFormatter={(l) => formatDate(String(l))} />
          <Legend verticalAlign="bottom" height={28} iconType="circle" />
          <Area type="monotone" dataKey="spend" name="Ad spend" stroke={COLOR.cobalt} fill={COLOR.cobalt} fillOpacity={0.12} strokeWidth={2} />
          <Area type="monotone" dataKey="platform_conversion_value" name="Platform-reported conversion value" stroke={COLOR.teal} fill={COLOR.teal} fillOpacity={0.08} strokeWidth={2} />
        </AreaChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function PlatformChart({ data, currency }: { data: DashboardPlatformRow[]; currency: string }) {
  const rows = data.map((r) => ({ name: PLATFORM_LABELS[r.platform] ?? r.platform, spend: r.spend }));
  return (
    <ChartFrame label={`Advertising spend by platform in ${currency}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={COLOR.grid} vertical={false} />
          <XAxis dataKey="name" {...axisProps} />
          <YAxis width={56} tickFormatter={(v: number) => formatMoney(v, currency, true)} {...axisProps} />
          <Tooltip formatter={(v) => formatMoney(Number(v), currency)} />
          <Bar dataKey="spend" name="Ad spend" fill={COLOR.cobalt} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function ClientChart({ data, currency }: { data: DashboardClientRow[]; currency: string }) {
  const rows = data.slice(0, 8).map((r) => ({ name: r.client_name, spend: r.spend }));
  return (
    <ChartFrame label={`Advertising spend by client in ${currency}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid stroke={COLOR.grid} horizontal={false} />
          <XAxis type="number" tickFormatter={(v: number) => formatMoney(v, currency, true)} {...axisProps} />
          <YAxis type="category" dataKey="name" width={96} {...axisProps} />
          <Tooltip formatter={(v) => formatMoney(Number(v), currency)} />
          <Bar dataKey="spend" name="Ad spend" fill={COLOR.teal} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function LeadChart({ data }: { data: LeadSeriesRow[] }) {
  const total = data.reduce((sum, r) => sum + r.leads, 0);
  return (
    <ChartFrame label={`New CRM leads per day. ${total} leads in this period.`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={COLOR.grid} vertical={false} />
          <XAxis dataKey="day" tickFormatter={(v: string) => formatDate(v).replace(/,? \d{4}$/, '')} minTickGap={24} {...axisProps} />
          <YAxis width={32} allowDecimals={false} {...axisProps} />
          <Tooltip labelFormatter={(l) => formatDate(String(l))} />
          <Legend verticalAlign="bottom" height={28} iconType="circle" />
          <Bar dataKey="leads" name="New leads" fill={COLOR.cobalt} radius={[4, 4, 0, 0]} />
          <Bar dataKey="qualified" name="Of which qualified" fill={COLOR.teal} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
