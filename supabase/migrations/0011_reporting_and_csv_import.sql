-- ADEROVA PULSE 0011: dashboard aggregates (SECURITY INVOKER, so RLS applies) and validated CSV import
create function private.parse_whole(p_text text, p_label text) returns bigint
language plpgsql immutable set search_path = ''
as $$
declare v numeric;
begin
  v := coalesce(nullif(btrim(replace(coalesce(p_text, ''), ',', '')), ''), '0')::numeric;
  if v < 0 or v <> trunc(v) then
    raise exception '% must be a whole number, 0 or more', p_label;
  end if;
  return v::bigint;
exception when invalid_text_representation then
  raise exception '% must be a number', p_label;
end;
$$;

create function private.parse_money(p_text text, p_label text) returns numeric
language plpgsql immutable set search_path = ''
as $$
declare v numeric;
begin
  v := coalesce(nullif(btrim(replace(coalesce(p_text, ''), ',', '')), ''), '0')::numeric;
  if v < 0 then
    raise exception '% cannot be negative', p_label;
  end if;
  return round(v, 2);
exception when invalid_text_representation then
  raise exception '% must be a number', p_label;
end;
$$;

create function private.parse_metric_row(p_client uuid, p_row jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  v_campaign uuid;
  v_date date;
begin
  select id into v_campaign from public.campaigns
  where client_org_id = p_client and lower(name) = lower(btrim(coalesce(p_row ->> 'campaign', '')));
  if v_campaign is null then
    raise exception 'campaign "%" was not found for this client', coalesce(p_row ->> 'campaign', '');
  end if;
  begin
    v_date := (p_row ->> 'date')::date;
  exception when others then
    raise exception 'date must look like 2026-12-31';
  end;
  if v_date is null or v_date < date '2000-01-01' or v_date > current_date + 1 then
    raise exception 'date must be between 2000-01-01 and tomorrow';
  end if;
  return jsonb_build_object(
    'campaign_id', v_campaign,
    'metric_date', v_date,
    'spend', private.parse_money(p_row ->> 'spend', 'spend'),
    'impressions', private.parse_whole(p_row ->> 'impressions', 'impressions'),
    'reach', private.parse_whole(p_row ->> 'reach', 'reach'),
    'clicks', private.parse_whole(p_row ->> 'clicks', 'clicks'),
    'platform_leads', private.parse_whole(p_row ->> 'platform_leads', 'platform_leads'),
    'platform_conversions', private.parse_whole(p_row ->> 'platform_conversions', 'platform_conversions'),
    'platform_conversion_value', private.parse_money(p_row ->> 'platform_conversion_value', 'platform_conversion_value')
  );
end;
$$;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname in ('parse_whole', 'parse_money', 'parse_metric_row')
  loop
    execute format('revoke all on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;

-- Validates EVERY row first; writes nothing unless the whole file is valid. Runs as the caller (RLS applies).
create function public.import_campaign_metrics(p_client uuid, p_filename text, p_rows jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_n integer;
  v_i integer := 0;
  v_row jsonb;
  v_parsed jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_error_count integer := 0;
  v_seen jsonb := '{}'::jsonb;
  v_key text;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_batch uuid := gen_random_uuid();
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'rows must be a list'; end if;
  v_n := jsonb_array_length(p_rows);
  if v_n = 0 then raise exception 'the file has no data rows'; end if;
  if v_n > 5000 then raise exception 'a single import is limited to 5000 rows'; end if;
  if not private.can_write_module(p_client, 'campaigns') then
    raise exception 'you are not allowed to import metrics for this client' using errcode = '42501';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    begin
      v_parsed := private.parse_metric_row(p_client, v_row);
      v_key := (v_parsed ->> 'campaign_id') || '|' || (v_parsed ->> 'metric_date');
      if v_seen ? v_key then
        raise exception 'this campaign and date appear more than once in the file';
      end if;
      v_seen := v_seen || jsonb_build_object(v_key, true);
      if exists (select 1 from public.campaign_daily_metrics
                 where campaign_id = (v_parsed ->> 'campaign_id')::uuid and metric_date = (v_parsed ->> 'metric_date')::date) then
        v_updated := v_updated + 1;
      else
        v_inserted := v_inserted + 1;
      end if;
    exception when others then
      v_error_count := v_error_count + 1;
      if v_error_count <= 50 then
        v_errors := v_errors || jsonb_build_object('row', v_i, 'message', sqlerrm);
      end if;
    end;
  end loop;

  if v_error_count > 0 then
    return jsonb_build_object('ok', false, 'error_count', v_error_count, 'errors', v_errors);
  end if;

  perform set_config('app.bulk_import', 'on', true);
  insert into public.import_batches (id, client_org_id, filename, row_count, inserted_count, updated_count, created_by)
  values (v_batch, p_client, left(coalesce(p_filename, ''), 200), v_n, v_inserted, v_updated, v_uid);

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_parsed := private.parse_metric_row(p_client, v_row);
    insert into public.campaign_daily_metrics
      (campaign_id, metric_date, spend, impressions, reach, clicks, platform_leads, platform_conversions,
       platform_conversion_value, source, import_batch_id)
    values
      ((v_parsed ->> 'campaign_id')::uuid, (v_parsed ->> 'metric_date')::date, (v_parsed ->> 'spend')::numeric,
       (v_parsed ->> 'impressions')::bigint, (v_parsed ->> 'reach')::bigint, (v_parsed ->> 'clicks')::bigint,
       (v_parsed ->> 'platform_leads')::integer, (v_parsed ->> 'platform_conversions')::integer,
       (v_parsed ->> 'platform_conversion_value')::numeric, 'csv', v_batch)
    on conflict (campaign_id, metric_date) do update set
      spend = excluded.spend, impressions = excluded.impressions, reach = excluded.reach, clicks = excluded.clicks,
      platform_leads = excluded.platform_leads, platform_conversions = excluded.platform_conversions,
      platform_conversion_value = excluded.platform_conversion_value, source = 'csv', import_batch_id = v_batch;
  end loop;
  perform set_config('app.bulk_import', 'off', true);

  perform private.write_audit(p_client, 'import', 'campaign_daily_metrics', v_batch::text,
    jsonb_build_object('filename', left(coalesce(p_filename, ''), 200), 'rows', v_n, 'inserted', v_inserted, 'updated', v_updated));

  return jsonb_build_object('ok', true, 'batch_id', v_batch, 'inserted', v_inserted, 'updated', v_updated);
end;
$$;

-- Totals are grouped by currency: different currencies are never added together.
create function public.dashboard_totals(p_from date, p_to date, p_client uuid default null, p_platform public.ad_platform default null)
returns table (
  currency char(3), spend numeric, impressions bigint, reach bigint, clicks bigint,
  platform_leads bigint, platform_conversions bigint, platform_conversion_value numeric,
  campaigns_with_data bigint, clients bigint, last_updated timestamptz
)
language sql stable set search_path = ''
as $$
  select c.currency,
         coalesce(sum(m.spend), 0)::numeric, coalesce(sum(m.impressions), 0)::bigint, coalesce(sum(m.reach), 0)::bigint,
         coalesce(sum(m.clicks), 0)::bigint, coalesce(sum(m.platform_leads), 0)::bigint,
         coalesce(sum(m.platform_conversions), 0)::bigint, coalesce(sum(m.platform_conversion_value), 0)::numeric,
         count(distinct m.campaign_id), count(distinct c.client_org_id), max(m.updated_at)
  from public.campaign_daily_metrics m
  join public.campaigns c on c.id = m.campaign_id
  where m.metric_date between p_from and p_to
    and (p_client is null or c.client_org_id = p_client)
    and (p_platform is null or c.platform = p_platform)
  group by c.currency
  order by 2 desc
$$;

create function public.dashboard_series(p_from date, p_to date, p_client uuid default null, p_platform public.ad_platform default null, p_currency char(3) default null)
returns table (metric_date date, spend numeric, impressions bigint, clicks bigint, platform_leads bigint, platform_conversion_value numeric)
language sql stable set search_path = ''
as $$
  select m.metric_date,
         coalesce(sum(m.spend), 0)::numeric, coalesce(sum(m.impressions), 0)::bigint, coalesce(sum(m.clicks), 0)::bigint,
         coalesce(sum(m.platform_leads), 0)::bigint, coalesce(sum(m.platform_conversion_value), 0)::numeric
  from public.campaign_daily_metrics m
  join public.campaigns c on c.id = m.campaign_id
  where m.metric_date between p_from and p_to
    and (p_client is null or c.client_org_id = p_client)
    and (p_platform is null or c.platform = p_platform)
    and (p_currency is null or c.currency = p_currency)
  group by m.metric_date
  order by m.metric_date
$$;

create function public.dashboard_by_platform(p_from date, p_to date, p_client uuid default null, p_currency char(3) default null)
returns table (platform public.ad_platform, spend numeric, impressions bigint, clicks bigint, platform_leads bigint, platform_conversion_value numeric)
language sql stable set search_path = ''
as $$
  select c.platform,
         coalesce(sum(m.spend), 0)::numeric, coalesce(sum(m.impressions), 0)::bigint, coalesce(sum(m.clicks), 0)::bigint,
         coalesce(sum(m.platform_leads), 0)::bigint, coalesce(sum(m.platform_conversion_value), 0)::numeric
  from public.campaign_daily_metrics m
  join public.campaigns c on c.id = m.campaign_id
  where m.metric_date between p_from and p_to
    and (p_client is null or c.client_org_id = p_client)
    and (p_currency is null or c.currency = p_currency)
  group by c.platform
  order by 2 desc
$$;

create function public.dashboard_by_client(p_from date, p_to date, p_platform public.ad_platform default null, p_currency char(3) default null)
returns table (client_org_id uuid, client_name text, spend numeric, impressions bigint, clicks bigint, platform_leads bigint, platform_conversion_value numeric)
language sql stable set search_path = ''
as $$
  select c.client_org_id, o.name,
         coalesce(sum(m.spend), 0)::numeric, coalesce(sum(m.impressions), 0)::bigint, coalesce(sum(m.clicks), 0)::bigint,
         coalesce(sum(m.platform_leads), 0)::bigint, coalesce(sum(m.platform_conversion_value), 0)::numeric
  from public.campaign_daily_metrics m
  join public.campaigns c on c.id = m.campaign_id
  join public.organizations o on o.id = c.client_org_id
  where m.metric_date between p_from and p_to
    and (p_platform is null or c.platform = p_platform)
    and (p_currency is null or c.currency = p_currency)
  group by c.client_org_id, o.name
  order by 3 desc
$$;

create function public.campaign_totals(p_client uuid default null)
returns table (
  campaign_id uuid, spend numeric, impressions bigint, reach bigint, clicks bigint,
  platform_leads bigint, platform_conversions bigint, platform_conversion_value numeric,
  first_date date, last_date date, last_updated timestamptz
)
language sql stable set search_path = ''
as $$
  select m.campaign_id,
         coalesce(sum(m.spend), 0)::numeric, coalesce(sum(m.impressions), 0)::bigint, coalesce(sum(m.reach), 0)::bigint,
         coalesce(sum(m.clicks), 0)::bigint, coalesce(sum(m.platform_leads), 0)::bigint,
         coalesce(sum(m.platform_conversions), 0)::bigint, coalesce(sum(m.platform_conversion_value), 0)::numeric,
         min(m.metric_date), max(m.metric_date), max(m.updated_at)
  from public.campaign_daily_metrics m
  where p_client is null or m.client_org_id = p_client
  group by m.campaign_id
$$;

create function public.campaign_status_counts(p_client uuid default null)
returns table (status public.campaign_status, total bigint)
language sql stable set search_path = ''
as $$
  select c.status, count(*)::bigint
  from public.campaigns c
  where p_client is null or c.client_org_id = p_client
  group by c.status
$$;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('import_campaign_metrics', 'dashboard_totals', 'dashboard_series', 'dashboard_by_platform',
                        'dashboard_by_client', 'campaign_totals', 'campaign_status_counts')
  loop
    execute format('revoke all on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;
