import { createClient } from 'npm:@supabase/supabase-js@2';

const appOrigin = (() => { try { return new URL(Deno.env.get('APP_URL') ?? '').origin; } catch { return '*'; } })();
const cors = {
  'Access-Control-Allow-Origin': appOrigin,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const redirect = (url: string) => Response.redirect(url, 302);
const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const secretKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? (() => {
  try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default; } catch { return ''; }
})();
const admin = createClient(supabaseUrl, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
const callbackUrl = `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/ads-oauth`;

type Platform = 'meta' | 'tiktok' | 'google';
type TokenPayload = { access_token: string; refresh_token?: string; expires_in?: number; token_type?: string; scope?: string };
const encoder = new TextEncoder();
const hexToBytes = (hex: string) => new Uint8Array((hex.match(/.{1,2}/g) ?? []).map((x) => parseInt(x, 16)));
async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function encrypt(value: string) {
  const raw = Deno.env.get('ADS_TOKEN_ENCRYPTION_KEY') ?? '';
  if (!/^[a-f0-9]{64}$/i.test(raw)) throw new Error('ADS_TOKEN_ENCRYPTION_KEY must be a 32-byte hex key.');
  const key = await crypto.subtle.importKey('raw', hexToBytes(raw), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(value));
  const bytes = new Uint8Array([...iv, ...new Uint8Array(cipher)]);
  return btoa(String.fromCharCode(...bytes));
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
async function responseJson(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error_description ?? body.error?.message ?? body.message ?? `Provider request failed (${response.status}).`);
  return body;
}
async function authorizeUser(req: Request, clientId: string, userId: string) {
  const { data: memberships, error } = await admin.from('organization_memberships').select('role,organization_id,status').eq('user_id', userId).eq('status', 'active');
  if (error) throw error;
  const agency = (memberships ?? []).find((m) => m.role === 'agency_owner' || m.role === 'agency_admin' || m.role === 'agency_staff');
  if (!agency) throw new Error('Only authorized Aderova agency team members can connect ad accounts.');
  const { data: client, error: clientError } = await admin.from('organizations').select('id,type,status').eq('id', clientId).eq('type', 'client').eq('status', 'active').maybeSingle();
  if (clientError || !client) throw new Error('Choose an active client workspace.');
  if (agency.role !== 'agency_owner') {
    const { data: assignment } = await admin.from('agency_client_assignments').select('id').eq('client_org_id', clientId).eq('user_id', userId).maybeSingle();
    if (!assignment) throw new Error('You are not assigned to this client.');
    if (agency.role === 'agency_staff') {
      const { data: membership } = await admin.from('organization_memberships').select('module_permissions').eq('organization_id', agency.organization_id).eq('user_id', userId).maybeSingle();
      if (membership?.module_permissions?.campaigns !== true) throw new Error('Campaigns permission is required to connect ad accounts.');
    }
  }
}
function buildAuthUrl(platform: Platform, state: string) {
  if (platform === 'meta') {
    const url = new URL('https://www.facebook.com/v23.0/dialog/oauth');
    url.search = new URLSearchParams({ client_id: required('META_APP_ID'), redirect_uri: callbackUrl, state, response_type: 'code', scope: 'ads_read,business_management,leads_retrieval,pages_show_list,pages_read_engagement,pages_manage_metadata' }).toString();
    return url.toString();
  }
  if (platform === 'google') {
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({ client_id: required('GOOGLE_ADS_CLIENT_ID'), redirect_uri: callbackUrl, response_type: 'code', scope: 'https://www.googleapis.com/auth/adwords', access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state }).toString();
    return url.toString();
  }
  const url = new URL('https://business-api.tiktok.com/portal/auth');
  url.search = new URLSearchParams({ app_id: required('TIKTOK_APP_ID'), state }).toString();
  return url.toString();
}
async function exchange(platform: Platform, code: string): Promise<TokenPayload> {
  if (platform === 'meta') {
    const short = await responseJson(`https://graph.facebook.com/v23.0/oauth/access_token?${new URLSearchParams({ client_id: required('META_APP_ID'), client_secret: required('META_APP_SECRET'), redirect_uri: callbackUrl, code })}`) as TokenPayload;
    const long = await responseJson(`https://graph.facebook.com/v23.0/oauth/access_token?${new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: required('META_APP_ID'), client_secret: required('META_APP_SECRET'), fb_exchange_token: short.access_token })}`).catch(() => short) as TokenPayload;
    return long;
  }
  if (platform === 'google') {
    return await responseJson('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: required('GOOGLE_ADS_CLIENT_ID'), client_secret: required('GOOGLE_ADS_CLIENT_SECRET'), redirect_uri: callbackUrl, grant_type: 'authorization_code' }) }) as TokenPayload;
  }
  const result = await responseJson('https://business-api.tiktok.com/open_api/v1.3/oauth2/access_token/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_id: required('TIKTOK_APP_ID'), secret: required('TIKTOK_APP_SECRET'), auth_code: code }) });
  const data = result.data ?? result;
  if (!data.access_token) throw new Error(result.message ?? 'TikTok did not return an access token.');
  return { access_token: data.access_token, refresh_token: data.refresh_token, expires_in: data.expires_in, scope: data.scope };
}
async function discoverMetaPages(token: TokenPayload) {
  const rows: any[] = [];
  let next: string | null = `https://graph.facebook.com/v23.0/me/accounts?${new URLSearchParams({ fields: 'id,name,access_token,tasks', limit: '200', access_token: token.access_token })}`;
  while (next) {
    const page = await responseJson(next);
    rows.push(...(page.data ?? []));
    next = page.paging?.next ?? null;
  }
  return rows;
}
async function discoverAccounts(platform: Platform, token: TokenPayload) {
  if (platform === 'meta') {
    const data = await responseJson(`https://graph.facebook.com/v23.0/me/adaccounts?fields=account_id,name,currency,account_status&limit=200&access_token=${encodeURIComponent(token.access_token)}`);
    return (data.data ?? []).map((a: any) => ({ id: String(a.account_id ?? a.id).replace(/^act_/, ''), name: a.name ?? `Meta account ${a.account_id}`, currency: a.currency ?? null }));
  }
  if (platform === 'google') {
    const data = await responseJson('https://googleads.googleapis.com/v26/customers:listAccessibleCustomers', { headers: { Authorization: `Bearer ${token.access_token}`, 'developer-token': required('GOOGLE_ADS_DEVELOPER_TOKEN') } });
    return (data.resourceNames ?? []).map((resource: string) => ({ id: resource.split('/').pop(), name: `Google Ads ${resource.split('/').pop()}`, currency: null }));
  }
  const data = await responseJson(`https://business-api.tiktok.com/open_api/v1.3/oauth2/advertiser/get/?${new URLSearchParams({ app_id: required('TIKTOK_APP_ID'), secret: required('TIKTOK_APP_SECRET'), access_token: token.access_token })}`);
  const list = data.data?.list ?? data.data?.advertiser_ids ?? [];
  return list.map((a: any) => ({ id: String(a.advertiser_id ?? a), name: a.advertiser_name ?? `TikTok advertiser ${a.advertiser_id ?? a}`, currency: a.currency ?? null }));
}
async function handleCallback(url: URL) {
  const app = Deno.env.get('APP_URL')?.replace(/\/+$/, '');
  if (!app) throw new Error('APP_URL is not configured.');
  const state = url.searchParams.get('state');
  const code = url.searchParams.get('code') ?? url.searchParams.get('auth_code');
  const denied = url.searchParams.get('error') ?? url.searchParams.get('error_description');
  if (!state) return redirect(`${app}/agency/ad-accounts?oauth=invalid_state`);
  const { data: oauth, error } = await admin.from('ad_oauth_states').select('*').eq('state_hash', await sha256(state)).is('used_at', null).gt('expires_at', new Date().toISOString()).maybeSingle();
  if (error || !oauth) return redirect(`${app}/agency/ad-accounts?oauth=expired`);
  const { data: consumed } = await admin.from('ad_oauth_states').update({ used_at: new Date().toISOString() }).eq('id', oauth.id).is('used_at', null).select('id').maybeSingle();
  if (!consumed) return redirect(`${app}/agency/ad-accounts?oauth=expired`);
  if (denied || !code) return redirect(`${app}/agency/ad-accounts?oauth=denied`);
  const platform = oauth.platform as Platform;
  const token = await exchange(platform, code);
  const discoveredAccounts = await discoverAccounts(platform, token);
  const expectedAccountId = typeof oauth.expected_account_id === 'string' ? oauth.expected_account_id.trim().replace(/^act_/, '') : '';
  if (expectedAccountId && !discoveredAccounts.some((account: any) => String(account.id) === expectedAccountId)) {
    throw new Error('The selected ad account was not found in the authorized Meta account list. Check the account ID and try again.');
  }
  const accounts = expectedAccountId ? discoveredAccounts.filter((account: any) => String(account.id) === expectedAccountId) : discoveredAccounts;
  // Do not persist a client-scoped connection until the agency has selected one account.
  if (accounts.length > 1) return redirect(`${app}/agency/ad-accounts?oauth=account_selection_required&platform=${platform}&accounts=${accounts.length}`);
  if (accounts.length === 0) throw new Error('No advertising accounts were returned for this authorization.');
  const { data: currentOwner, error: ownerLookupError } = await admin.from('ad_accounts')
    .select('id,client_org_id')
    .eq('platform', platform)
    .eq('external_account_id', accounts[0].id)
    .maybeSingle();
  if (ownerLookupError) throw ownerLookupError;
  if (currentOwner && currentOwner.client_org_id !== oauth.client_org_id) {
    throw new Error('This advertising account is already assigned to another client workspace.');
  }
  const encrypted = await encrypt(JSON.stringify(token));
  const providerIdentity = platform === 'google' ? `google-${oauth.user_id}` : `${platform}-${oauth.user_id}`;
  const connectionValues = {
    client_org_id: oauth.client_org_id, platform, provider_identity: providerIdentity,
    account_label: `${platform[0].toUpperCase()}${platform.slice(1)} Ads`, scopes: (token.scope ?? '').split(/[ ,]+/).filter(Boolean),
    token_ciphertext: encrypted, refresh_ciphertext: token.refresh_token ? await encrypt(token.refresh_token) : null,
    token_expires_at: token.expires_in ? new Date(Date.now() + token.expires_in * 1000).toISOString() : null,
    status: 'connected', last_error: null, created_by: oauth.user_id,
  };
  // The database uses a COALESCE expression in its unique index, which PostgREST
  // cannot target with the plain-column onConflict string. Look up then update/insert.
  const { data: savedConnection, error: lookupConnectionError } = await admin
    .from('ad_platform_connections')
    .select('id')
    .eq('client_org_id', oauth.client_org_id)
    .eq('platform', platform)
    .eq('provider_identity', providerIdentity)
    .maybeSingle();
  if (lookupConnectionError) throw lookupConnectionError;
  let connection = savedConnection;
  if (savedConnection) {
    const { data, error: updateConnectionError } = await admin
      .from('ad_platform_connections')
      .update(connectionValues)
      .eq('id', savedConnection.id)
      .select('id')
      .single();
    if (updateConnectionError || !data) throw updateConnectionError ?? new Error('Could not update the provider connection.');
    connection = data;
  } else {
    const { data, error: insertConnectionError } = await admin
      .from('ad_platform_connections')
      .insert(connectionValues)
      .select('id')
      .single();
    if (insertConnectionError || !data) throw insertConnectionError ?? new Error('Could not save the provider connection.');
    connection = data;
  }
  if (platform === 'meta') {
    const pages = await discoverMetaPages(token);
    const target = pages.find((page: any) => String(page.name ?? '').trim().toLowerCase() === 'vendi computer infotech');
    if (target?.id && target?.access_token) {
      const pageCiphertext = await encrypt(JSON.stringify({ access_token: target.access_token }));
      const pageValues = {
        client_org_id: oauth.client_org_id, connection_id: connection.id,
        page_id: String(target.id), page_name: String(target.name),
        page_token_ciphertext: pageCiphertext, status: 'pending',
        last_error: null, subscribed_at: null, created_by: oauth.user_id,
      };
      const { data: existingPage, error: pageLookupError } = await admin.from('meta_page_connections')
        .select('id').eq('page_id', String(target.id)).maybeSingle();
      if (pageLookupError) throw pageLookupError;
      const pageWrite = existingPage
        ? await admin.from('meta_page_connections').update(pageValues).eq('id', existingPage.id)
        : await admin.from('meta_page_connections').insert(pageValues);
      if (pageWrite.error) throw pageWrite.error;
      const subscription = await responseJson(`https://graph.facebook.com/v23.0/${encodeURIComponent(String(target.id))}/subscribed_apps?${new URLSearchParams({ subscribed_fields: 'leadgen', access_token: target.access_token })}`, { method: 'POST' });
      if (!subscription.success) throw new Error('Meta did not confirm the Page lead webhook subscription.');
      const { error: subscriptionUpdateError } = await admin.from('meta_page_connections')
        .update({ status: 'subscribed', subscribed_at: new Date().toISOString(), last_error: null })
        .eq('page_id', String(target.id));
      if (subscriptionUpdateError) throw subscriptionUpdateError;
    }
  }
  // Never bulk-attach every account visible to a shared Meta Business Portfolio to one client.
  // When several accounts are visible, require explicit client/account mapping in the dashboard.
  for (const account of accounts) {
    const { data: existing, error: existingError } = await admin.from('ad_accounts')
      .select('id,client_org_id')
      .eq('platform', platform)
      .eq('external_account_id', account.id)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing && existing.client_org_id !== oauth.client_org_id) {
      throw new Error('This advertising account is already assigned to another client workspace.');
    }
    const values = { name: account.name, external_account_id: account.id, status: 'active', connection: 'api', connection_id: connection.id, notes: account.currency ? `Account currency: ${account.currency}` : null };
    if (existing) await admin.from('ad_accounts').update(values).eq('id', existing.id);
    else {
      const { error: insertError } = await admin.from('ad_accounts').insert({ client_org_id: oauth.client_org_id, platform, ...values, created_by: oauth.user_id });
      if (insertError) throw insertError;
    }
  }
  return redirect(`${app}/agency/ad-accounts?oauth=connected&platform=${platform}&accounts=${accounts.length}`);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = new URL(req.url);
  if (req.method === 'GET') {
    try { return await handleCallback(url); }
    catch (error) { const detail = error instanceof Error ? (error.stack ?? error.message) : typeof error === 'string' ? error : (() => { try { return JSON.stringify(error); } catch { return String(error); } })(); console.error('Ads OAuth callback failed:', detail); return redirect(`${(Deno.env.get('APP_URL') ?? '').replace(/\/+$/, '')}/agency/ad-accounts?oauth=error`); }
  }
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  try {
    const authorization = req.headers.get('Authorization') ?? '';
    const jwt = authorization.replace(/^Bearer\s+/i, '');
    if (!jwt || jwt === authorization) return json({ error: 'Sign in before connecting an ad account.' }, 401);
    const { data: auth, error: authError } = await admin.auth.getUser(jwt);
    if (authError || !auth.user) return json({ error: 'Your session is invalid or expired.' }, 401);
    const body = await req.json();
    const action = String(body.action ?? 'connect');
    const clientId = String(body.client_org_id ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(clientId)) return json({ error: 'Choose a valid client.' }, 400);
    await authorizeUser(req, clientId, auth.user.id);
    if (action === 'disconnect') {
      const connectionId = String(body.connection_id ?? '');
      const { data: connection, error: lookupError } = await admin.from('ad_platform_connections').select('id,client_org_id,platform,token_ciphertext').eq('id', connectionId).eq('client_org_id', clientId).maybeSingle();
      if (lookupError || !connection) return json({ error: 'Connection not found.' }, 404);
      try {
        const token = JSON.parse(await decrypt(connection.token_ciphertext)) as TokenPayload;
        if (connection.platform === 'meta') await fetch(`https://graph.facebook.com/v23.0/me/permissions?access_token=${encodeURIComponent(token.access_token)}`, { method: 'DELETE' });
      } catch { /* Local credential deletion still proceeds if remote revocation is unavailable. */ }
      await admin.from('ad_accounts').update({ connection: 'manual', connection_id: null }).eq('connection_id', connectionId);
      const { error: deleteError } = await admin.from('ad_platform_connections').delete().eq('id', connectionId);
      if (deleteError) throw deleteError;
      return json({ disconnected: true });
    }
    const platform = body.platform as Platform;
    if (!['meta', 'tiktok', 'google'].includes(platform)) return json({ error: 'Choose a valid advertising platform.' }, 400);
    // Fail early if the encryption key is absent; never create a partial connection.
    const encryptionKey = Deno.env.get('ADS_TOKEN_ENCRYPTION_KEY') ?? '';
    if (!/^[a-f0-9]{64}$/i.test(encryptionKey)) return json({ error: 'ADS_TOKEN_ENCRYPTION_KEY is missing. Configure the secure token-encryption secret first.' }, 503);
    await admin.from('ad_oauth_states').delete().lt('expires_at', new Date().toISOString());
    const state = `${crypto.randomUUID()}${crypto.randomUUID().replaceAll('-', '')}`;
    const expectedAccountId = typeof body.expected_account_id === 'string' ? body.expected_account_id.trim().replace(/^act_/, '') : '';
    if (expectedAccountId && !/^[0-9]{5,30}$/.test(expectedAccountId)) return json({ error: 'Enter a valid numeric Meta ad account ID.' }, 400);
    const { error: stateError } = await admin.from('ad_oauth_states').insert({ state_hash: await sha256(state), user_id: auth.user.id, client_org_id: clientId, platform, redirect_uri: callbackUrl, expected_account_id: expectedAccountId || null });
    if (stateError) throw stateError;
    return json({ authorization_url: buildAuthUrl(platform, state) });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not start the connection.';
    return json({ error: message }, 400);
  }
});
