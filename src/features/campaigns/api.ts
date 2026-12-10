import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type {
  AdAccountRow, AdPlatform, CampaignEventRow, CampaignObjective, CampaignRow, CampaignStatus, CampaignTotalsRow,
  BudgetType, EventVisibility, ImportResult, Json, MetricRow,
} from '@/types/database';

const NOT_ALLOWED = "You don't have permission to do that.";

export function useCampaigns(clientId?: string) {
  return useQuery({
    queryKey: ['campaigns', clientId ?? 'all'],
    refetchInterval: 300_000,
    queryFn: async (): Promise<CampaignRow[]> => {
      let q = supabase.from('campaigns').select('*').order('created_at', { ascending: false });
      if (clientId) q = q.eq('client_org_id', clientId);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useCampaign(id: string | undefined) {
  return useQuery({
    queryKey: ['campaign', id],
    refetchInterval: 300_000,
    enabled: Boolean(id),
    queryFn: async (): Promise<CampaignRow | null> => {
      const { data, error } = await supabase.from('campaigns').select('*').eq('id', id as string).maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export function useCampaignTotals(clientId?: string) {
  return useQuery({
    queryKey: ['campaign-totals', clientId ?? 'all'],
    refetchInterval: 300_000,
    queryFn: async (): Promise<CampaignTotalsRow[]> => {
      const { data, error } = await supabase.rpc('campaign_totals', { p_client: clientId ?? null });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useCampaignMetrics(campaignId: string | undefined) {
  return useQuery({
    queryKey: ['campaign-metrics', campaignId],
    refetchInterval: 300_000,
    enabled: Boolean(campaignId),
    queryFn: async (): Promise<MetricRow[]> => {
      const { data, error } = await supabase
        .from('campaign_daily_metrics')
        .select('*')
        .eq('campaign_id', campaignId as string)
        .order('metric_date', { ascending: false })
        .limit(730);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useCampaignEvents(campaignId: string | undefined) {
  return useQuery({
    queryKey: ['campaign-events', campaignId],
    enabled: Boolean(campaignId),
    queryFn: async (): Promise<CampaignEventRow[]> => {
      const { data, error } = await supabase
        .from('campaign_events')
        .select('*')
        .eq('campaign_id', campaignId as string)
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useAdAccounts(clientId?: string) {
  return useQuery({
    queryKey: ['ad-accounts', clientId ?? 'all'],
    queryFn: async (): Promise<AdAccountRow[]> => {
      let q = supabase.from('ad_accounts').select('*').order('name');
      if (clientId) q = q.eq('client_org_id', clientId);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export interface CampaignInput {
  client_org_id: string;
  name: string;
  platform: AdPlatform;
  objective: CampaignObjective;
  status: CampaignStatus;
  ad_account_id: string | null;
  budget_amount: number | null;
  budget_type: BudgetType | null;
  start_date: string | null;
  end_date: string | null;
  notes: string | null;
}

/** The id is generated here so creating never needs INSERT ... RETURNING. */
export async function createCampaign(input: CampaignInput): Promise<string> {
  const id = crypto.randomUUID();
  const { error } = await supabase.from('campaigns').insert({ id, ...input });
  if (error) throw new Error(error.code === '23505' ? 'This client already has a campaign with that name.' : error.message);
  return id;
}

export async function updateCampaign(id: string, input: Omit<CampaignInput, 'client_org_id'>): Promise<void> {
  const { data, error } = await supabase.from('campaigns').update(input).eq('id', id).select('id');
  if (error) throw new Error(error.code === '23505' ? 'This client already has a campaign with that name.' : error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export async function deleteCampaign(id: string): Promise<void> {
  const { data, error } = await supabase.from('campaigns').delete().eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export interface MetricInput {
  campaign_id: string;
  metric_date: string;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  platform_leads: number;
  platform_conversions: number;
  platform_conversion_value: number;
}

export async function saveMetric(input: MetricInput): Promise<void> {
  const { error } = await supabase.from('campaign_daily_metrics').upsert(input, { onConflict: 'campaign_id,metric_date' });
  if (error) throw new Error(error.message);
}

export async function deleteMetric(id: string): Promise<void> {
  const { data, error } = await supabase.from('campaign_daily_metrics').delete().eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export async function addCampaignNote(campaignId: string, body: string, visibility: EventVisibility): Promise<void> {
  const { error } = await supabase.from('campaign_events').insert({ campaign_id: campaignId, body, visibility });
  if (error) throw new Error(error.message);
}

export async function importMetrics(clientId: string, filename: string, rows: Json): Promise<ImportResult> {
  const { data, error } = await supabase.rpc('import_campaign_metrics', { p_client: clientId, p_filename: filename, p_rows: rows });
  if (error) throw new Error(error.message);
  return data as ImportResult;
}

export type AdAccountInput = {
  client_org_id: string;
  platform: AdPlatform;
  name: string;
  external_account_id: string | null;
  status: 'active' | 'paused' | 'closed';
  notes: string | null;
};

export async function createAdAccount(input: AdAccountInput): Promise<void> {
  const { error } = await supabase.from('ad_accounts').insert({ id: crypto.randomUUID(), ...input });
  if (error) throw new Error(error.code === '23505' ? 'That account is already recorded for this client.' : error.message);
}

export async function updateAdAccount(id: string, input: Omit<AdAccountInput, 'client_org_id'>): Promise<void> {
  const { data, error } = await supabase.from('ad_accounts').update(input).eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export async function deleteAdAccount(id: string): Promise<void> {
  const { data, error } = await supabase.from('ad_accounts').delete().eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export function useAdPlatformConnections(clientId?: string) {
  return useQuery({
    queryKey: ['ad-platform-connections', clientId ?? 'all'],
    queryFn: async () => {
      let query = supabase.from('ad_platform_connections')
        .select('id,client_org_id,platform,provider_identity,account_label,scopes,token_expires_at,status,last_sync_at,last_error,created_by,created_at,updated_at')
        .order('created_at', { ascending: false });
      if (clientId) query = query.eq('client_org_id', clientId);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export async function synchronizeAdPlatform(clientId: string): Promise<{ ok: boolean; results: Array<{ platform: string; status: string; campaigns_seen: number; metrics_written: number; error?: string }>; summary: { connections: number; failed: number; partial: number; campaigns_seen: number; metrics_written: number } }> {
  const { data, error } = await supabase.functions.invoke('ads-sync', { body: { client_org_id: clientId } });
  if (error) throw new Error(error.message);
  if (!data?.summary) throw new Error(data?.error ?? 'Could not synchronize advertising data.');
  return data;
}

export function useAdSyncRuns(clientId?: string) {
  return useQuery({
    queryKey: ['ad-sync-runs', clientId ?? 'all'],
    queryFn: async () => {
      let query = supabase.from('ad_sync_runs').select('*').order('started_at', { ascending: false }).limit(20);
      if (clientId) query = query.eq('client_org_id', clientId);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export async function startAdPlatformConnection(clientId: string, platform: 'meta' | 'tiktok' | 'google', expectedAccountId?: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('ads-oauth', { body: { action: 'connect', client_org_id: clientId, platform, expected_account_id: platform === 'meta' ? expectedAccountId?.trim() || null : null } });
  if (error) throw new Error(error.message);
  if (!data?.authorization_url) throw new Error(data?.error ?? 'Could not start the advertising account connection.');
  return data.authorization_url as string;
}

export async function disconnectAdPlatformConnection(clientId: string, connectionId: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke('ads-oauth', { body: { action: 'disconnect', client_org_id: clientId, connection_id: connectionId } });
  if (error) throw new Error(error.message);
  if (!data?.disconnected) throw new Error(data?.error ?? 'Could not disconnect this advertising account.');
}

export type AdPerformanceRow = {
  id:string; name:string; status:string; effective_status:string|null; landing_page_url:string|null;
  ad_set:{name:string;budget_amount:number|null;budget_type:string|null;currency:string|null}|null;
  campaign:{budget_amount:number|null;budget_type:string|null;currency:string|null}|null;
  ad_daily_metrics:Array<{metric_date:string;spend:number;impressions:number;reach:number;clicks:number;landing_page_views:number;cost_per_landing_page_view:number|null;ctr:number|null;cpc:number|null;cpm:number|null;platform_leads:number;platform_conversions:number;conversion_value:number}>;
};
export function useCampaignAdPerformance(campaignId:string|undefined) {
  return useQuery({
    queryKey:['campaign-ad-performance',campaignId],
    enabled:Boolean(campaignId),
    staleTime:60_000,
    refetchInterval:300_000,
    queryFn:async():Promise<AdPerformanceRow[]>=>{
      const client=supabase as any;
      const {data,error}=await client.from('ads').select('id,name,status,effective_status,landing_page_url,ad_set:ad_sets(name,budget_amount,budget_type,currency),campaign:campaigns(budget_amount,budget_type,currency),ad_daily_metrics(metric_date,spend,impressions,reach,clicks,landing_page_views,cost_per_landing_page_view,ctr,cpc,cpm,platform_leads,platform_conversions,conversion_value)').eq('campaign_id',campaignId).order('name');
      if(error)throw new Error(error.message);
      return (data??[]) as AdPerformanceRow[];
    },
  });
}
