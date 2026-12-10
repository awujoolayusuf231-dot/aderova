-- Notification preference isolation and delivery behaviour. Self-rolling-back.
begin;
do $test$
declare
  ag uuid := (select id from public.organizations where type='agency' limit 1);
  u_ag uuid := (select user_id from public.organization_memberships where organization_id=ag and role='agency_owner' and status='active' limit 1);
  u_owner uuid := gen_random_uuid(); u_member uuid := gen_random_uuid(); org_id uuid := gen_random_uuid();
  task_id uuid; result text; passed int := 0; failed int := 0;
begin
  create schema zz_notification_preferences_test;
  create function zz_notification_preferences_test.q(p_uid uuid,p_sql text) returns text language plpgsql as $f$
  declare n bigint; o text;
  begin
    perform set_config('request.jwt.claims',json_build_object('sub',p_uid,'role','authenticated')::text,true);
    perform set_config('request.jwt.claim.sub',p_uid::text,true); set local role authenticated;
    begin execute 'select count(*) from ('||p_sql||') s' into n; o:=n::text; exception when others then o:='ERR:'||sqlerrm; end;
    reset role; return o;
  end $f$;
  create function zz_notification_preferences_test.s(p_uid uuid,p_sql text) returns text language plpgsql as $f$
  declare o text;
  begin
    perform set_config('request.jwt.claims',json_build_object('sub',p_uid,'role','authenticated')::text,true);
    perform set_config('request.jwt.claim.sub',p_uid::text,true); set local role authenticated;
    begin execute p_sql into o; exception when others then o:='ERR:'||sqlerrm; end;
    reset role; return coalesce(o,'NULL');
  end $f$;
  insert into auth.users(id,instance_id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values (u_owner,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','pref-owner@tests.invalid',now(),'{}','{}',now(),now()),
         (u_member,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','pref-member@tests.invalid',now(),'{}','{}',now(),now());
  insert into public.organizations(id,type,name,slug) values(org_id,'client','Preference Test','preference-test');
  insert into public.organization_memberships(organization_id,user_id,role,module_permissions) values
    (org_id,u_owner,'client_owner','{}'),(org_id,u_member,'client_member','{"tasks":true}');
  perform set_config('request.jwt.claims','',true); perform set_config('request.jwt.claim.sub','',true);

  if zz_notification_preferences_test.q(u_owner,'select category from public.notification_preferences')='0' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL preferences default to enabled without stored rows'; end if;
  result:=zz_notification_preferences_test.s(u_owner,format('insert into public.notification_preferences(user_id,category,in_app_enabled) values (%L,''task'',false) returning category',u_owner));
  if result='task' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL user can save own preference: %',result; end if;
  if zz_notification_preferences_test.q(u_member,format('select category from public.notification_preferences where user_id=%L',u_owner))='0' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL another user cannot read preference'; end if;
  if zz_notification_preferences_test.s(u_member,format('insert into public.notification_preferences(user_id,category,in_app_enabled) values (%L,''approval'',false) returning category',u_owner)) like 'ERR:%' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL user cannot write another user preference'; end if;

  result:=zz_notification_preferences_test.s(u_ag,format('insert into public.tasks(client_org_id,title,assigned_to,created_by) values (%L,%L,%L,%L) returning id::text',org_id,'Task with alerts off',u_owner,u_ag));
  if result ~ '^[0-9a-f-]{36}$' then task_id:=result::uuid; passed:=passed+1; else failed:=failed+1; raise notice 'FAIL create assigned task: %',result; end if;
  if zz_notification_preferences_test.q(u_owner,format('select id from public.notifications where entity_id=%L and category=''task''',task_id))='0' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL disabled task notification was delivered'; end if;

  raise notice 'NOTIFICATION_PREFERENCES_TEST_RESULT: % passed, % failed',passed,failed;
  if failed>0 then raise exception 'Notification preference tests failed: % passed, % failed',passed,failed; end if;
  drop schema zz_notification_preferences_test cascade;
end
$test$;
rollback;
