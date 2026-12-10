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
async function encrypt(value: string) {
  const raw = Deno.env.get('ADS_TOKEN_ENCRYPTION_KEY') ?? '';
  if (!/^[a-f0-9]{64}$/i.test(raw)) throw new Error('ADS_TOKEN_ENCRYPTION_KEY is not configured.');
  const key = await crypto.subtle.importKey('raw', hexToBytes(raw), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(value));
  return btoa(String.fromCharCode(...new Uint8Array([...iv, ...new Uint8Array(cipher)])));
}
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
  if (!response.ok) throw new Error(`${body.error?.message ?? body.error_description ?? body.message ?? 'Advertising provider request failed.'} (HTTP ${response.status})`);
  if (body.code && Number(body.code) !== 0) throw new Error(body.message ?? `Provider error ${body.code}.`);
  return body;
}
function dateString(date: Date) { return date.toISOString().slice(0, 10); }
function lastNinetyDays() {
  const end = new Date();
  const start = new Date(end); start.setUTCDate(start.getUTCDate() - 89);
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
type NormalizedCampaign = {
  id: string;
  name: string;
  status: 'active'|'paused'|'completed';
  currency?: string;
  objective?: 'awareness'|'traffic'|'engagement'|'leads'|'sales'|'app_installs'|'other';
  budget_amount?: number | null;
  budget_type?: 'daily'|'lifetime'|null;
  metrics: Array<{ date: string; spend: number; impressions: number; reach: number; clicks: number; leads: number; conversions: number; value: number }>;
};

function metaObjective(value: unknown): NormalizedCampaign['objective'] {
  const v = String(value ?? '').toUpperCase();
  if (v.includes('AWARENESS') || v.includes('BRAND')) return 'awareness';
  if (v.includes('TRAFFIC') || v.includes('LINK_CLICKS')) return 'traffic';
  if (v.includes('ENGAGEMENT') || v.includes('POST_ENGAGEMENT')) return 'engagement';
  if (v.includes('LEAD')) return 'leads';
  if (v.includes('SALES') || v.includes('CONVERSION') || v.includes('CATALOG')) return 'sales';
  if (v.includes('APP_INSTALL') || v.includes('APP_PROMOTION')) return 'app_installs';
  return 'other';
}

function metaMinorUnitDivisor(currency: string): number {
  try {
    const fractionDigits = new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() })
      .resolvedOptions().maximumFractionDigits;
    return 10 ** fractionDigits;
  } catch {
    // USD/NGN-style fallback if the runtime does not recognize a provider currency.
    return 100;
  }
}

function metaBudget(value: unknown, currency: string): number | null {
  const raw = Number(value);
  return Number.isFinite(raw) && raw > 0 ? raw / metaMinorUnitDivisor(currency) : null;
}

async function syncMeta(accountId: string, token: any, range: {start:string;end:string}): Promise<{currency:string;campaigns:NormalizedCampaign[]}> {
  const account = await providerJson(`https://graph.facebook.com/v23.0/act_${encodeURIComponent(accountId)}?fields=currency&access_token=${encodeURIComponent(token.access_token)}`);
  const currency = String(account.currency ?? '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error(`Meta did not return a valid currency for ad account ${accountId}; spend was not imported to avoid mislabelling.`);

  const params = new URLSearchParams({ level: 'campaign', time_increment: '1', time_range: JSON.stringify({ since: range.start, until: range.end }), fields: 'campaign_id,campaign_name,objective,impressions,reach,clicks,spend,actions,action_values,date_start,date_stop', limit: '500', access_token: token.access_token });
  let nextUrl: string | null = `https://graph.facebook.com/v23.0/act_${encodeURIComponent(accountId)}/insights?${params}`;
  const insightRows: any[] = [];
  while (nextUrl) {
    const page = await providerJson(nextUrl);
    insightRows.push(...(page.data ?? []));
    nextUrl = page.paging?.next ?? null;
  }

  const map = new Map<string, NormalizedCampaign>();
  for (const row of insightRows) {
    const id = String(row.campaign_id ?? ''); if (!id) continue;
    const campaign = map.get(id) ?? { id, name: row.campaign_name ?? `Meta campaign ${id}`, status: 'active', currency, objective: metaObjective(row.objective), budget_amount: null, budget_type: null, metrics: [] };
    campaign.metrics.push({ date: row.date_start, spend: number(row.spend), impressions: number(row.impressions), reach: number(row.reach), clicks: number(row.clicks), leads: actionValue(row.actions, 'lead','onsite_conversion.lead_grouped','offsite_conversion.fb_pixel_lead'), conversions: actionValue(row.actions, 'purchase','omni_purchase'), value: actionValue(row.action_values, 'purchase','omni_purchase') });
    map.set(id, campaign);
  }

  // Load all campaigns as well as those with insights so zero-spend campaigns can
  // still display their actual budget and status.
  let campaignUrl: string | null = `https://graph.facebook.com/v23.0/act_${encodeURIComponent(accountId)}/campaigns?fields=id,name,effective_status,objective,daily_budget,lifetime_budget&limit=500&access_token=${encodeURIComponent(token.access_token)}`;
  const campaignRows: any[] = [];
  try {
    while (campaignUrl) {
      const page = await providerJson(campaignUrl);
      campaignRows.push(...(page.data ?? []));
      campaignUrl = page.paging?.next ?? null;
    }
  } catch {
    // Keep any valid insight rows if campaign metadata cannot be read.
  }

  for (const detail of campaignRows) {
    const id = String(detail.id ?? '');
    if (!id) continue;
    const campaign = map.get(id) ?? {
      id, name: detail.name ?? `Meta campaign ${id}`, status: mapStatus(detail.effective_status),
      currency, objective: metaObjective(detail.objective), budget_amount: null, budget_type: null, metrics: [],
    };
    campaign.name = detail.name ?? campaign.name;
    campaign.status = mapStatus(detail.effective_status);
    campaign.objective = metaObjective(detail.objective);
    campaign.currency = currency;
    const daily = metaBudget(detail.daily_budget, currency);
    const lifetime = metaBudget(detail.lifetime_budget, currency);
    if (daily !== null) {
      campaign.budget_amount = daily;
      campaign.budget_type = 'daily';
    } else if (lifetime !== null) {
      campaign.budget_amount = lifetime;
      campaign.budget_type = 'lifetime';
    }
    map.set(id, campaign);
  }

  // Many Meta campaigns use ad-set budgets (ABO), not campaign-level budgets.
  for (const [id, campaign] of map) {
    if (campaign.budget_amount !== null) continue;
    try {
      let adsetUrl: string | null = `https://graph.facebook.com/v23.0/${id}/adsets?fields=daily_budget,lifetime_budget&limit=500&access_token=${encodeURIComponent(token.access_token)}`;
      const adsetRows: any[] = [];
      while (adsetUrl) {
        const page = await providerJson(adsetUrl);
        adsetRows.push(...(page.data ?? []));
        adsetUrl = page.paging?.next ?? null;
      }
      const dailyValues = adsetRows.map((x:any) => metaBudget(x.daily_budget, currency)).filter((x:number|null): x is number => x !== null);
      const lifetimeValues = adsetRows.map((x:any) => metaBudget(x.lifetime_budget, currency)).filter((x:number|null): x is number => x !== null);
      if (dailyValues.length && !lifetimeValues.length) {
        campaign.budget_amount = dailyValues.reduce((sum:number, x:number) => sum + x, 0);
        campaign.budget_type = 'daily';
      } else if (lifetimeValues.length && !dailyValues.length) {
        campaign.budget_amount = lifetimeValues.reduce((sum:number, x:number) => sum + x, 0);
        campaign.budget_type = 'lifetime';
      }
    } catch { /* Keep budget unset when Meta does not expose ad-set budget details. */ }
  }
  return { currency, campaigns: [...map.values()] };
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

async function refreshProviderToken(connection: any, currentToken: any): Promise<any> {
  const platform = String(connection.platform);
  let refreshToken = connection.refresh_ciphertext ? await decrypt(connection.refresh_ciphertext) : currentToken.refresh_token;
  let refreshed: any;

  if (platform === 'google') {
    if (!refreshToken) throw new Error('Google Ads authorization has expired. Reconnect this account to continue syncing.');
    refreshed = await providerJson('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: required('GOOGLE_ADS_CLIENT_ID'), client_secret: required('GOOGLE_ADS_CLIENT_SECRET'), refresh_token: refreshToken, grant_type: 'refresh_token' }),
    });
  } else if (platform === 'tiktok') {
    if (!refreshToken) throw new Error('TikTok authorization cannot be refreshed. Reconnect this account.');
    const result = await providerJson('https://business-api.tiktok.com/open_api/v1.3/oauth2/refresh_token/', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_id: required('TIKTOK_APP_ID'), secret: required('TIKTOK_APP_SECRET'), refresh_token: refreshToken }),
    });
    refreshed = result.data ?? result;
  } else if (platform === 'meta') {
    // Meta uses long-lived access-token exchange rather than a refresh_token grant.
    refreshed = await providerJson(`https://graph.facebook.com/v23.0/oauth/access_token?${new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: required('META_APP_ID'), client_secret: required('META_APP_SECRET'), fb_exchange_token: currentToken.access_token })}`);
  } else {
    throw new Error(`Unsupported advertising platform: ${platform}`);
  }

  const accessToken = refreshed.access_token;
  if (!accessToken) throw new Error(`${platform} did not return a refreshed access token. Reconnect this account if the problem continues.`);
  const nextToken = { ...currentToken, ...refreshed, access_token: accessToken };
  const nextRefresh = refreshed.refresh_token ?? refreshToken ?? null;
  delete nextToken.refresh_token;
  const update: Record<string, unknown> = {
    token_ciphertext: await encrypt(JSON.stringify(nextToken)),
    refresh_ciphertext: nextRefresh ? await encrypt(nextRefresh) : null,
    token_expires_at: refreshed.expires_in ? new Date(Date.now() + Number(refreshed.expires_in) * 1000).toISOString() : null,
    status: 'connected', last_error: null,
  };
  const { error } = await admin.from('ad_platform_connections').update(update).eq('id', connection.id);
  if (error) throw new Error(`Token refreshed but could not securely save it: ${error.message}`);
  return nextToken;
}

async function getUsableToken(connection: any): Promise<any> {
  const token = JSON.parse(await decrypt(connection.token_ciphertext));
  if (!connection.token_expires_at) return token;
  const expiresAt = new Date(connection.token_expires_at).getTime();
  // Refresh a week early to avoid starting a long report with a near-expiry token.
  if (Number.isFinite(expiresAt) && expiresAt <= Date.now() + 7 * 24 * 60 * 60 * 1000) {
    return await refreshProviderToken(connection, token);
  }
  return token;
}

async function saveSyncedCampaign(connection: any, account: any, campaign: NormalizedCampaign) {
  const identity = { client_org_id: connection.client_org_id, platform: connection.platform, external_campaign_id: campaign.id };
  const values = {
    ad_account_id: account.id, name: campaign.name, objective: campaign.objective ?? 'other', status: campaign.status,
    ...(campaign.currency ? { currency: campaign.currency } : {}),
    ...(campaign.budget_amount !== undefined ? { budget_amount: campaign.budget_amount, budget_type: campaign.budget_type ?? null } : {}),
    last_synced_at: new Date().toISOString(), notes: 'Synced automatically from advertising platform.',
  };
  const { data: existing, error: lookupError } = await admin.from('campaigns').select('id').match(identity).maybeSingle();
  if (lookupError) throw lookupError;
  if (existing?.id) {
    const { data: saved, error } = await admin.from('campaigns').update(values).eq('id', existing.id).select('id').single();
    if (error || !saved) throw error ?? new Error(`Could not update campaign ${campaign.name}.`);
    return saved;
  }
  const { data: inserted, error: insertError } = await admin.from('campaigns').insert({ ...identity, ...values }).select('id').maybeSingle();
  if (!insertError && inserted) return inserted;
  // A manual and scheduled run can race. On the unique-key race, preserve the row that won.
  const { data: raced, error: raceLookupError } = await admin.from('campaigns').select('id').match(identity).maybeSingle();
  if (raceLookupError || !raced?.id) throw insertError ?? raceLookupError ?? new Error(`Could not save campaign ${campaign.name}.`);
  const { data: saved, error: updateError } = await admin.from('campaigns').update(values).eq('id', raced.id).select('id').single();
  if (updateError || !saved) throw updateError ?? new Error(`Could not update campaign ${campaign.name}.`);
  return saved;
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
async function syncConnection(connection:any, triggerSource:'manual'|'scheduled'='manual') {
  const runId = crypto.randomUUID();
  await admin.from('ad_platform_connections').update({last_attempt_at:new Date().toISOString()}).eq('id',connection.id);
  await admin.from('ad_sync_runs').insert({ id:runId, client_org_id:connection.client_org_id, connection_id:connection.id, platform:connection.platform, status:'running', trigger_source:triggerSource });
  let campaignsSeen = 0, metricsWritten = 0;
  try {
    const token = await getUsableToken(connection);
    const range = lastNinetyDays();
    const { data: accounts, error: accountError } = await admin.from('ad_accounts').select('id,external_account_id,name').eq('connection_id',connection.id);
    if (accountError) throw accountError;
    for (const account of accounts ?? []) {
      if (!account.external_account_id) continue;
      let campaigns: NormalizedCampaign[];
      if (connection.platform === 'meta') {
        const meta = await syncMeta(account.external_account_id, token, range);
        campaigns = meta.campaigns;
        const { error: accountCurrencyError } = await admin.from('ad_accounts').update({ currency: meta.currency }).eq('id', account.id);
        if (accountCurrencyError) throw accountCurrencyError;
      } else if (connection.platform === 'tiktok') {
        campaigns = await syncTikTok(account.external_account_id, token, range);
      } else {
        campaigns = await syncGoogle(account.external_account_id, token, range);
      }
      for (const c of campaigns) {
        const saved = await saveSyncedCampaign(connection, account, c);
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
    const body = await req.json().catch(() => ({}));
    if (body.mode === 'scheduled') {
      const cronSecret = req.headers.get('x-ads-sync-cron-secret') ?? '';
      if (!cronSecret) return json({error:'Scheduled authorization is required.'},401);
      const { data:valid, error:validationError } = await admin.rpc('is_ads_sync_cron_secret',{p_secret:cronSecret});
      if (validationError || valid !== true) return json({error:'Scheduled authorization failed.'},401);
      const retryBefore = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
      const { data:due, error:connectionError } = await admin.from('ad_platform_connections')
        .select('id,client_org_id,platform,token_ciphertext,refresh_ciphertext,token_expires_at,status,last_sync_at,last_attempt_at')
        .in('status',['connected','error']).or(`last_attempt_at.is.null,last_attempt_at.lt.${retryBefore}`)
        .order('last_attempt_at',{ascending:true,nullsFirst:true}).limit(5);
      if (connectionError) throw connectionError;
      const results = [];
      for (const connection of due ?? []) results.push(await syncConnection(connection,'scheduled'));
      return json({ok:results.every((r:any)=>r.status==='success'),mode:'scheduled',processed:results.length,results});
    }

    const authHeader = req.headers.get('Authorization') ?? '';
    const jwt = authHeader.replace(/^Bearer\s+/i,'');
    if (!jwt || jwt === authHeader) return json({error:'Sign in to synchronize ad data.'},401);
    const { data:auth,error:authError } = await admin.auth.getUser(jwt);
    if (authError || !auth.user) return json({error:'Your session is invalid or expired.'},401);
    const clientId = String(body.client_org_id ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(clientId)) return json({error:'Choose a valid client workspace.'},400);
    await authorized(auth.user.id,clientId);
    let query = admin.from('ad_platform_connections').select('id,client_org_id,platform,token_ciphertext,refresh_ciphertext,token_expires_at,status').eq('client_org_id',clientId).in('status',['connected','error']);
    if (body.connection_id) query = query.eq('id',String(body.connection_id));
    const {data:connections,error} = await query;
    if (error) throw error;
    if (!connections?.length) return json({error:'No connected advertising accounts are available for this client.'},404);
    const results = [];
    for (const connection of connections) results.push(await syncConnection(connection,'manual'));
    const failed = results.filter((r:any) => r.status === 'failed').length;
    const partial = results.filter((r:any) => r.status === 'partial').length;
    return json({ok:failed===0 && partial===0, results, summary:{connections:results.length,failed,partial,campaigns_seen:results.reduce((n:any,r:any)=>n+r.campaigns_seen,0),metrics_written:results.reduce((n:any,r:any)=>n+r.metrics_written,0)}});
  } catch (error) {
    return json({error:error instanceof Error ? error.message : 'Could not synchronize ad data.'},400);
  }
});
