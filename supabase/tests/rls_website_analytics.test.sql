-- Website analytics RLS and key confidentiality tests. Rolls back all fixtures.
begin;
do $test$
declare
  u_owner uuid := gen_random_uuid(); u_member uuid := gen_random_uuid(); u_no uuid := gen_random_uuid(); u_other uuid := gen_random_uuid();
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid(); site_id uuid; event_id uuid := gen_random_uuid();
  result text; passed int := 0; failed int := 0;
begin
  create schema zz_website_analytics_test;
  create function zz_website_analytics_test.q(p_uid uuid,p_sql text) returns text language plpgsql as $f$
  declare n bigint; o text;
  begin
    perform set_config('request.jwt.claims',json_build_object('sub',p_uid,'role','authenticated')::text,true);
    perform set_config('request.jwt.claim.sub',p_uid::text,true); set local role authenticated;
    begin execute 'select count(*) from ('||p_sql||') s' into n; o:=n::text; exception when others then o:='ERR:'||sqlerrm; end;
    reset role; return o;
  end $f$;
  create function zz_website_analytics_test.s(p_uid uuid,p_sql text) returns text language plpgsql as $f$
  declare o text;
  begin
    perform set_config('request.jwt.claims',json_build_object('sub',p_uid,'role','authenticated')::text,true);
    perform set_config('request.jwt.claim.sub',p_uid::text,true); set local role authenticated;
    begin execute p_sql into o; exception when others then o:='ERR:'||sqlerrm; end;
    reset role; return coalesce(o,'NULL');
  end $f$;
  insert into auth.users(id,instance_id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values (u_owner,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','owner@website-test.invalid',now(),'{}','{}',now(),now()),
         (u_member,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','member@website-test.invalid',now(),'{}','{}',now(),now()),
         (u_no,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','noanalytics@website-test.invalid',now(),'{}','{}',now(),now()),
         (u_other,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','other@website-test.invalid',now(),'{}','{}',now(),now());
  insert into public.organizations(id,type,name,slug) values (org_a,'client','Website Analytics A','website-analytics-a'),(org_b,'client','Website Analytics B','website-analytics-b');
  insert into public.organization_memberships(organization_id,user_id,role,module_permissions) values
    (org_a,u_owner,'client_owner','{}'),(org_a,u_member,'client_member','{"analytics":true}'),
    (org_a,u_no,'client_member','{}'),(org_b,u_other,'client_owner','{}');
  perform set_config('request.jwt.claims','',true); perform set_config('request.jwt.claim.sub','',true);

  result := zz_website_analytics_test.s(u_owner,format('select site_id::text from public.create_website_tracking_site(%L,%L,%L)',org_a,'Test Site','website-test.invalid'));
  if result ~ '^[0-9a-f-]{36}$' then site_id:=result::uuid; passed:=passed+1; else failed:=failed+1; raise notice 'FAIL client owner can create tracking site: %',result; end if;
  insert into public.website_events(site_id,event_id,visitor_id,session_id,page_url,page_path,occurred_at)
  values(site_id,event_id,gen_random_uuid(),gen_random_uuid(),'https://website-test.invalid/','/',now());
  if zz_website_analytics_test.q(u_owner,format('select id from public.website_tracking_sites where id=%L',site_id))='1' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL client owner can see site'; end if;
  if zz_website_analytics_test.q(u_member,format('select id from public.website_tracking_sites where id=%L',site_id))='1' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL analytics member can see site'; end if;
  if zz_website_analytics_test.q(u_no,format('select id from public.website_tracking_sites where id=%L',site_id))='0' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL member without Analytics permission is blocked'; end if;
  if zz_website_analytics_test.q(u_other,format('select id from public.website_tracking_sites where id=%L',site_id))='0' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL other client cannot see site'; end if;
  if zz_website_analytics_test.q(u_owner,format('select id from public.website_events where site_id=%L',site_id))='1' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL client owner can see events'; end if;
  if zz_website_analytics_test.q(u_no,format('select id from public.website_events where site_id=%L',site_id))='0' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL non-analytics member cannot see events'; end if;
  if not has_column_privilege('authenticated','public.website_tracking_sites','write_key_hash','SELECT') then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL site key hash must not be readable by authenticated users'; end if;
  if not has_function_privilege('anon','public.create_website_tracking_site(uuid,text,text)','EXECUTE') then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL anonymous users cannot create tracking keys'; end if;
  raise notice 'WEBSITE_ANALYTICS_TEST_RESULT: % passed, % failed',passed,failed;
  if failed > 0 then raise exception 'Website analytics RLS tests failed: % passed, % failed',passed,failed; end if;
  drop schema zz_website_analytics_test cascade;
end
$test$;
rollback;
