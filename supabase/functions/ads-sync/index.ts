import { createClient } from 'npm:@supabase/supabase-js@2';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? (() => {
  try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default; } catch { return ''; }
})();
const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const cors = {
  'Access-Control-Allow-Origin': (() => { try { return new URL(Deno.env.get('APP_URL') ?? '').origin; } catch { return 'null'; } })(),
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const encoder = new TextEncoder();
const hexToBytes = (hex: string) => new Uint8Array((hex.match(/.{1,2}/g) ?? []).map((x) => parseInt(x, 16)));
async function decrypt(value: string) {
  const raw = Deno.env.get('ADS_TOKEN_ENCRYPTION_KEY') ?? '';
  if (!/^[a-f0-9]{64}$/i.test(raw)) throw new Error('ADS_TOKEN_ENCRYPTION_KEY is not configured.');
  const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', hexToBytes(raw), 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
  return new TextDecoder().decode(plain);
}
function required(name: string) { const v = Deno.env.get(name); if (!v) throw new Error(`${name} is not configured in Supabase Edge Function secrets.`); return v; }
async function providerJson(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error?.message ?? body.error_description ?? body.message ?? `Advertising provider returned ${response.status}.`);
  if (body.code && Number(body.code) !== 0) throw new Error(body.message ?? `Provider error ${body.code}.`);
  return body;
}
function dateString(date: Date) { return date.toISOString().slice(0, 10); }
function lastThirtyDays() {
  const end = new Date();
  const start = new Date(end); start.setUTCDate(start.getUTCDate() - 29);
  return { start: dateString(start), end: dateString(end) };
}
function number(value: unknown) { const n = Number(value ?? 0); return Number.isFinite(n) ? n : 0; }
function actionValue(actions: any[], ...types: string[]) {
  if (!Array.isArray(actions)) return 0;
  return actions.filter((x) => types.includes(String(x.action_type))).reduce((sum, x) => sum + number(x.value), 0);
}
function mapStatus(value: unknown): 'active' | 'paused' | 'completed' {
  const s = String(value ?? '').toUpperCase();
  if (['ACTIVE','ENABLED','CAMPAIGN_STATUS_ENABLED','2'].includes(s)) return 'active';
  if (['PAUSED','CAMPAIGN_STATUS_PAUSED','3'].includes(s)) return 'paused';
  return 'completed';
}
type NormalizedCampaign = { id: string; name: string; status: 'active'|'paused'|'completed'; metrics: Array<{ date: string; spend: number; impressions: number; reach: number; clicks: number; leads: number; conversions: number; value: number }> };

async function syncMeta(accountId: string, token: any, range: {start:string;end:string}): Promise<NormalizedCampaign[]> {
  const params = new URLSearchParams({ level: 'campaign', time_increment: '1', time_range: JSON.stringify({ since: range.start, until: range.end }), fields: 'campaign_id,campaign_name,objective,impressions,reach,clicks,spend,actions,action_values,date_start,date_stop', limit: '500', access_token: token.access_token });
  const result = await providerJson(`https://graph.facebook.com/v23.0/act_${encodeURIComponent(accountId)}/insights?${params}`);
  const map = new Map<string, NormalizedCampaign>();
  for (const row of result.data ?? []) {
    const id = String(row.campaign_id ?? ''); if (!id) continue;
    const campaign = map.get(id) ?? { id, name: row.campaign_name ?? `Meta campaign ${id}`, status: 'active', metrics: [] };
    campaign.metrics.push({ date: row.date_start, spend: number(row.spend), impressions: number(row.impressions), reach: number(row.reach), clicks: number(row.clicks), leads: actionValue(row.actions, 'lead','onsite_conversion.lead_grouped','offsite_conversion.fb_pixel_lead'), conversions: actionValue(row.actions, 'purchase','omni_purchase'), value: actionValue(row.action_values, 'purchase','omni_purchase') });
    map.set(id, campaign);
  }
  const ids = [...map.keys()];
  for (const id of ids) {
    try { const c = await providerJson(`https://graph.facebook.com/v23.0/${id}?fields=name,effective_status&access_token=${encodeURIComponent(token.access_token)}`); map.get(id)!.status = mapStatus(c.effective_status); } catch { /* Insights remain useful if status lookup is unavailable. */ }
  }
  return [...map.values()];
}
async function syncTikTok(accountId: string, token: any, range: {start:string;end:string}): Promise<NormalizedCampaign[]> {
  const metrics = ['spend','impressions','reach','clicks','conversion','conversion_value'];
  const dimensions = ['campaign_id','stat_time_day'];
  const params = new URLSearchParams({ advertiser_id: accountId, report_type: 'BASIC', data_level: 'AUCTION_CAMPAIGN', dimensions: JSON.stringify(dimensions), metrics: JSON.stringify(metrics), start_date: range.start, end_date: range.end, page_size: '1000' });
  const result = await providerJson(`https://business-api.tiktok.com/open_api/v1.3/report/integrated/get/?${params}`, { headers: { 'Access-Token': token.access_token } });
  const rows = result.data?.list ?? [];
  const ids = [...new Set(rows.map((r: any) => String(r.dimensions?.campaign_id ?? '')).filter(Boolean))];
  const names = new Map<string,string>();
  if (ids.length) {
    const info = await providerJson('https://business-api.tiktok.com/open_api/v1.3/campaign/get/', { method:'POST', headers:{ 'Access-Token': token.access_token, 'Content-Type':'application/json' }, body:JSON.stringify({ advertiser_id: accountId, filtering:{ campaign_ids: ids }, page_size: 1000 }) });
    for (const c of info.data?.list ?? []) names.set(String(c.campaign_id), c.campaign_name ?? `TikTok campaign ${c.campaign_id}`);
  }
  const map = new Map<string,NormalizedCampaign>();
  for (const row of rows) {
    const id = String(row.dimensions?.campaign_id ?? ''); if (!id) continue;
    const m = row.metrics ?? {}; const date = String(row.dimensions?.stat_time_day ?? '').slice(0,10);
    const campaign = map.get(id) ?? { id, name:names.get(id) ?? `TikTok campaign ${id}`, status:'active', metrics:[] };
    campaign.metrics.push({ date, spend:number(m.spend), impressions:number(m.impressions), reach:number(m.reach), clicks:number(m.clicks), leads:number(m.leads ?? 0), conversions:number(m.conversion), value:number(m.conversion_value) });
    map.set(id,campaign);
  }
  return [...map.values()];
}
async function syncGoogle(accountId: string, token: any, range: {start:string;end:string}): Promise<NormalizedCampaign[]> {
  const query = `SELECT campaign.id, campaign.name, campaign.status, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '${range.start}' AND '${range.end}' AND campaign.status != 'REMOVED' ORDER BY segments.date`;
  const result = await providerJson(`https://googleads.googleapis.com/v22/customers/${encodeURIComponent(accountId)}/googleAds:searchStream`, { method:'POST', headers:{ Authorization:`Bearer ${token.access_token}`, 'developer-token':required('GOOGLE_ADS_DEVELOPER_TOKEN'), 'Content-Type':'application/json' }, body:JSON.stringify({ query }) });
  const rows = Array.isArray(result) ? result.flatMap((x:any) => x.results ?? []) : result.results ?? [];
  const map = new Map<string,NormalizedCampaign>();
  for (const row of rows) {
    const c = row.campaign ?? {}; const m = row.metrics ?? {}; const id = String(c.id ?? ''); if (!id) continue;
    const campaign = map.get(id) ?? { id, name:c.name ?? `Google campaign ${id}`, status:mapStatus(c.status), metrics:[] };
    campaign.status = mapStatus(c.status);
    campaign.metrics.push({ date:row.segments?.date, spend:number(m.costMicros)/1_000_000, impressions:number(m.impressions), reach:0, clicks:number(m.clicks), leads:0, conversions:number(m.conversions), value:number(m.conversionsValue) });
    map.set(id,campaign);
  }
  return [...map.values()];
}
async function authorized(userId:string, clientId:string) {
  const { data: memberships, error } = await admin.from('organization_memberships').select('role,organization_id,status,module_permissions').eq('user_id',userId).eq('status','active');
  if (error) throw error;
  const agency = (memberships ?? []).find((m:any) => ['agency_owner','agency_admin','agency_staff'].includes(m.role));
  if (!agency) throw new Error('Only Aderova agency team members can run ad synchronization.');
  const { data: client } = await admin.from('organizations').select('id').eq('id',clientId).eq('type','client').eq('status','active').maybeSingle();
  if (!client) throw new Error('Active client workspace not found.');
  if (agency.role !== 'agency_owner') {
    const { data: assignment } = await admin.from('agency_client_assignments').select('id').eq('client_org_id',clientId).eq('user_id',userId).maybeSingle();
    if (!assignment) throw new Error('You are not assigned to this client.');
    if (agency.role === 'agency_staff' && agency.module_permissions?.campaigns !== true) throw new Error('Campaigns permission is required.');
  }
}
async function syncConnection(connection:any) {
  const runId = crypto.randomUUID();
  await admin.from('ad_sync_runs').insert({ id:runId, client_org_id:connection.client_org_id, connection_id:connection.id, platform:connection.platform, status:'running' });
  let campaignsSeen = 0, metricsWritten = 0;
  try {
    const token = JSON.parse(await decrypt(connection.token_ciphertext));
    const range = lastThirtyDays();
    const { data: accounts, error: accountError } = await admin.from('ad_accounts').select('id,external_account_id,name').eq('connection_id',connection.id);
    if (accountError) throw accountError;
    for (const account of accounts ?? []) {
      if (!account.external_account_id) continue;
      const campaigns = connection.platform === 'meta' ? await syncMeta(account.external_account_id,token,range)
        : connection.platform === 'tiktok' ? await syncTikTok(account.external_account_id,token,range)
        : await syncGoogle(account.external_account_id,token,range);
      for (const c of campaigns) {
        const campaignId = crypto.randomUUID();
        const { data: saved, error: campaignError } = await admin.from('campaigns').upsert({
          id:campaignId, client_org_id:connection.client_org_id, ad_account_id:account.id, platform:connection.platform,
          name:c.name, objective:'other', status:c.status, external_campaign_id:c.id, last_synced_at:new Date().toISOString(), notes:'Synced automatically from advertising platform.'
        }, { onConflict:'client_org_id,platform,external_campaign_id' }).select('id').single();
        if (campaignError || !saved) throw campaignError ?? new Error(`Could not save campaign ${c.name}.`);
        campaignsSeen++;
        const metricRows = c.metrics.filter((m) => /^\d{4}-\d{2}-\d{2}$/.test(m.date)).map((m) => ({
          campaign_id:saved.id, client_org_id:connection.client_org_id, metric_date:m.date, spend:m.spend,
          impressions:m.impressions, reach:m.reach, clicks:m.clicks, platform_leads:m.leads,
          platform_conversions:m.conversions, platform_conversion_value:m.value, source:'api'
        }));
        if (metricRows.length) {
          const { error: metricError } = await admin.from('campaign_daily_metrics').upsert(metricRows,{ onConflict:'campaign_id,metric_date' });
          if (metricError) throw metricError;
          metricsWritten += metricRows.length;
        }
      }
    }
    await admin.from('ad_platform_connections').update({ status:'connected', last_sync_at:new Date().toISOString(), last_error:null }).eq('id',connection.id);
    await admin.from('ad_sync_runs').update({ status:'success', campaigns_seen:campaignsSeen, metrics_written:metricsWritten, finished_at:new Date().toISOString() }).eq('id',runId);
    return { connection_id:connection.id, platform:connection.platform, status:'success', campaigns_seen:campaignsSeen, metrics_written:metricsWritten };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown synchronization error.';
    await admin.from('ad_platform_connections').update({ status:'error', last_error:message.slice(0,500) }).eq('id',connection.id);
    await admin.from('ad_sync_runs').update({ status:campaignsSeen ? 'partial':'failed', campaigns_seen:campaignsSeen, metrics_written:metricsWritten, error_message:message.slice(0,1000), finished_at:new Date().toISOString() }).eq('id',runId);
    return { connection_id:connection.id, platform:connection.platform, status:campaignsSeen ? 'partial':'failed', campaigns_seen:campaignsSeen, metrics_written:metricsWritten, error:message };
  }
}

Deno.serve(async (req:Request) => {
  if (req.method === 'OPTIONS') return new Response('ok',{headers:cors});
  if (req.method !== 'POST') return json({error:'Method not allowed.'},405);
  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const jwt = authHeader.replace(/^Bearer\s+/i,'');
    if (!jwt || jwt === authHeader) return json({error:'Sign in to synchronize ad data.'},401);
    const { data:auth,error:authError } = await admin.auth.getUser(jwt);
    if (authError || !auth.user) return json({error:'Your session is invalid or expired.'},401);
    const body = await req.json();
    const clientId = String(body.client_org_id ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(clientId)) return json({error:'Choose a valid client workspace.'},400);
    await authorized(auth.user.id,clientId);
    let query = admin.from('ad_platform_connections').select('id,client_org_id,platform,token_ciphertext,status').eq('client_org_id',clientId).in('status',['connected','error']);
    if (body.connection_id) query = query.eq('id',String(body.connection_id));
    const {data:connections,error} = await query;
    if (error) throw error;
    if (!connections?.length) return json({error:'No connected advertising accounts are available for this client.'},404);
    const results = [];
    for (const connection of connections) results.push(await syncConnection(connection));
    const failed = results.filter((r:any) => r.status === 'failed').length;
    const partial = results.filter((r:any) => r.status === 'partial').length;
    return json({ok:failed===0 && partial===0, results, summary:{connections:results.length,failed,partial,campaigns_seen:results.reduce((n:any,r:any)=>n+r.campaigns_seen,0),metrics_written:results.reduce((n:any,r:any)=>n+r.metrics_written,0)}});
  } catch (error) {
    return json({error:error instanceof Error ? error.message : 'Could not synchronize ad data.'},400);
  }
});
