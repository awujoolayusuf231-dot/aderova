-- Stage 3.6: encrypted provider token material stays server-only and
-- provider campaign identity has a unique workspace/platform key.
begin;
select has_column('public', 'ad_platform_connections', 'token_ciphertext', 'access token ciphertext exists');
select has_column('public', 'ad_platform_connections', 'refresh_ciphertext', 'refresh token ciphertext exists');
select has_column('public', 'ad_platform_connections', 'token_expires_at', 'provider token expiry exists');
select ok(
  not has_column_privilege('authenticated', 'public.ad_platform_connections', 'token_ciphertext', 'SELECT'),
  'authenticated users cannot read access token ciphertext'
);
select ok(
  not has_column_privilege('authenticated', 'public.ad_platform_connections', 'refresh_ciphertext', 'SELECT'),
  'authenticated users cannot read refresh token ciphertext'
);
select ok(
  exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and tablename = 'campaigns'
      and indexname = 'campaigns_provider_external_unique'
      and indexdef ilike '%unique%'
      and indexdef ilike '%client_org_id, platform, external_campaign_id%'
  ),
  'provider campaign identity is unique per client workspace and platform'
);
rollback;
