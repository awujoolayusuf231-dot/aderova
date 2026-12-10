import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type {
  AdPlatform, CommerceSeriesRow, CommerceSummaryRow, DashboardClientRow, DashboardPlatformRow, DashboardSeriesRow, DashboardTotalsRow, LeadSeriesRow, LeadStatsRow,
} from '@/types/database';

export type WebsiteAnalyticsSummary = {
  pageviews: number;
  sessions: number;
  visitors: number;
  sites: number;
  daily: Array<{ day: string; pageviews: number; sessions: number }>;
  top_pages: Array<{ page_path: string; views: number }>;
  sources: Array<{ source: string; visits: number }>;
};

export interface DashboardFilters {
  from: string;
  to: string;
  clientId: string | null;
  platform: AdPlatform | null;
  currency: string | null;
  reportCurrency?: string | null;
}

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export function useDashboardTotals(f: DashboardFilters, enabled = true) {
  return useQuery({
    queryKey: ['dash-totals', f.from, f.to, f.clientId, f.platform, f.reportCurrency ?? null],
    refetchInterval: 300_000,
    enabled,
    queryFn: async (): Promise<DashboardTotalsRow[]> => {
      const { data, error } = await supabase.rpc('dashboard_totals', { p_from: f.from, p_to: f.to, p_client: f.clientId, p_platform: f.platform, p_report_currency: f.reportCurrency ?? null });
      fail(error);
      return data ?? [];
    },
  });
}

/** Breakdown values are converted to the selected reporting currency using daily FX rates. */
export function useDashboardBreakdowns(f: DashboardFilters, currency: string | null, includeClients: boolean, ratesReady = true) {
  const enabled = currency !== null && ratesReady;
  const series = useQuery({
    queryKey: ['dash-series', f.from, f.to, f.clientId, f.platform, currency],
    refetchInterval: 300_000,
    enabled,
    queryFn: async (): Promise<DashboardSeriesRow[]> => {
      const { data, error } = await supabase.rpc('dashboard_series', {
        p_from: f.from, p_to: f.to, p_client: f.clientId, p_platform: f.platform, p_currency: null, p_report_currency: currency,
      });
      fail(error);
      return data ?? [];
    },
  });
  const platforms = useQuery({
    queryKey: ['dash-platforms', f.from, f.to, f.clientId, currency],
    refetchInterval: 300_000,
    enabled,
    queryFn: async (): Promise<DashboardPlatformRow[]> => {
      const { data, error } = await supabase.rpc('dashboard_by_platform', { p_from: f.from, p_to: f.to, p_client: f.clientId, p_currency: null, p_report_currency: currency });
      fail(error);
      return data ?? [];
    },
  });
  const clients = useQuery({
    queryKey: ['dash-clients', f.from, f.to, f.platform, currency],
    refetchInterval: 300_000,
    enabled: enabled && includeClients,
    queryFn: async (): Promise<DashboardClientRow[]> => {
      const { data, error } = await supabase.rpc('dashboard_by_client', { p_from: f.from, p_to: f.to, p_platform: f.platform, p_currency: null, p_report_currency: currency });
      fail(error);
      return data ?? [];
    },
  });
  return { series, platforms, clients };
}


/** Fetches missing daily reference rates before any cross-currency dashboard totals are calculated. */
export function useEnsureExchangeRates(from: string, to: string, enabled: boolean) {
  return useQuery({
    queryKey: ['fx-rates', from, to],
    enabled: enabled && Boolean(from && to && from <= to),
    staleTime: 12 * 60 * 60 * 1000,
    queryFn: async () => {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw new Error(sessionError.message);
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error('Your session has expired. Please sign in again.');
      const { data, error } = await supabase.functions.invoke('fx-rates', {
        body: { from, to },
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (error) throw new Error(error.message);
      if (!data?.ok && !data?.latest_usd_ngn) throw new Error(data?.error ?? 'Exchange-rate data is unavailable.');
      return data as { ok: boolean; latest_usd_ngn: { rate: number; rate_date: string; source: string } | null; failed_dates: number };
    },
  });
}

export function useStatusCounts(clientId: string | null) {
  return useQuery({
    queryKey: ['dash-status', clientId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('campaign_status_counts', { p_client: clientId });
      fail(error);
      return data ?? [];
    },
  });
}

/** CRM-recorded leads, counted by creation date (UTC). Not filtered by ad platform. */
export function useLeadStats(f: { from: string; to: string; clientId: string | null }) {
  return useQuery({
    queryKey: ['dash-lead-stats', f.from, f.to, f.clientId],
    queryFn: async (): Promise<LeadStatsRow> => {
      const { data, error } = await supabase.rpc('lead_stats', { p_from: f.from, p_to: f.to, p_client: f.clientId });
      fail(error);
      return data?.[0] ?? { total: 0, qualified: 0, won: 0, lost: 0, open: 0 };
    },
  });
}

export function useLeadSeries(f: { from: string; to: string; clientId: string | null }) {
  return useQuery({
    queryKey: ['dash-lead-series', f.from, f.to, f.clientId],
    queryFn: async (): Promise<LeadSeriesRow[]> => {
      const { data, error } = await supabase.rpc('lead_series', { p_from: f.from, p_to: f.to, p_client: f.clientId });
      fail(error);
      return data ?? [];
    },
  });
}

/** Anonymous website traffic summary for one client workspace. */
export function useWebsiteAnalyticsSummary(clientId: string | null, from: string, to: string) {
  return useQuery({
    queryKey: ['dash-website-summary', clientId, from, to],
    enabled: Boolean(clientId && from && to && from <= to),
    queryFn: async (): Promise<WebsiteAnalyticsSummary> => {
      const { data, error } = await supabase.rpc('website_analytics_summary', {
        p_client_org: clientId as string, p_from: from, p_to: to,
      });
      fail(error);
      return (data ?? { pageviews: 0, sessions: 0, visitors: 0, sites: 0, daily: [], top_pages: [], sources: [] }) as WebsiteAnalyticsSummary;
    },
  });
}

/** Revenue and contribution summary from counted orders, refunds, expenses and ad spend. */
export function useCommerceSummary(f: { from: string; to: string; clientId: string | null; currency: string | null }) {
  return useQuery({
    queryKey: ['dash-commerce-summary', f.from, f.to, f.clientId, f.currency],
    enabled: true,
    queryFn: async (): Promise<CommerceSummaryRow[]> => {
      const { data, error } = await supabase.rpc('commerce_summary', { p_from: f.from, p_to: f.to, p_client: f.clientId, p_report_currency: f.currency });
      fail(error);
      return data ?? [];
    },
  });
}

/** Total orders entered in the CRM for the selected date range, regardless of payment status. */
export function useOrderCount(f: { from: string; to: string; clientId: string | null }) {
  return useQuery({
    queryKey: ['dash-order-count', f.from, f.to, f.clientId],
    queryFn: async (): Promise<number> => {
      let query = supabase.from('orders').select('id', { count: 'exact', head: true })
        .gte('order_date', f.from).lte('order_date', f.to);
      if (f.clientId) query = query.eq('client_org_id', f.clientId);
      const { count, error } = await query;
      fail(error);
      return count ?? 0;
    },
  });
}

export function useCommerceSeries(f: { from: string; to: string; clientId: string | null; currency: string | null }) {
  return useQuery({
    queryKey: ['dash-commerce-series', f.from, f.to, f.clientId, f.currency],
    enabled: Boolean(f.currency),
    queryFn: async (): Promise<CommerceSeriesRow[]> => {
      const { data, error } = await supabase.rpc('commerce_series', { p_from: f.from, p_to: f.to, p_client: f.clientId, p_report_currency: f.currency });
      fail(error);
      return data ?? [];
    },
  });
}
