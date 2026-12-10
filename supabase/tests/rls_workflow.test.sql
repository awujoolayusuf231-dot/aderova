-- ADEROVA PULSE: Tasks, approvals and notification isolation tests.
-- Self-rolling-back. Execute against a disposable test database or SQL editor.
do $test$
declare
  ag uuid := (select id from public.organizations where type = 'agency');
  u_ag uuid := (select user_id from public.organization_memberships where organization_id = ag and role = 'agency_owner' and status = 'active' limit 1); u_co uuid := gen_random_uuid(); u_member uuid := gen_random_uuid();
  u_no uuid := gen_random_uuid(); u_other uuid := gen_random_uuid();
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  task_id uuid; approval_id uuid; result text; passed int := 0; failed int := 0;
begin
  create schema zz_workflow_test;
  create function zz_workflow_test.q(p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare n bigint; o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    set local role authenticated;
    begin execute 'select count(*) from (' || p_sql || ') s' into n; o := n::text;
    exception when others then o := 'ERR:' || sqlerrm; end;
    reset role; return o;
  end $f$;
  create function zz_workflow_test.s(p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    set local role authenticated;
    begin execute p_sql into o; exception when others then o := 'ERR:' || sqlerrm; end;
    reset role; return coalesce(o, 'NULL');
  end $f$;
  create function zz_workflow_test.d(p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare n bigint; o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    set local role authenticated;
    begin execute p_sql; get diagnostics n = row_count; o := 'OK:' || n; exception when others then o := 'ERR:' || sqlerrm; end;
    reset role; return o;
  end $f$;

  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select v.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v.email, now(), '{}'::jsonb, '{}'::jsonb, now(), now()
  from (values (u_co,'owner@workflow.invalid'),(u_member,'member@workflow.invalid'),(u_no,'no-module@workflow.invalid'),(u_other,'other@workflow.invalid')) as v(id,email);
  insert into public.organizations (id,type,name,slug) values (org_a,'client','Workflow A','workflow-a'),(org_b,'client','Workflow B','workflow-b');
  insert into public.organization_memberships (organization_id,user_id,role,module_permissions) values
    (org_a,u_co,'client_owner','{}'),
    (org_a,u_member,'client_member','{"tasks":true}'),(org_a,u_no,'client_member','{}'),(org_b,u_other,'client_owner','{}');
  perform set_config('request.jwt.claims','',true); perform set_config('request.jwt.claim.sub','',true);

  result := zz_workflow_test.s(u_ag, format('insert into public.tasks(client_org_id,title,assigned_to,created_by) values (%L,%L,%L,%L) returning id::text',org_a,'Launch checklist',u_ag,u_ag));
  if result ~ '^[0-9a-f-]{36}$' then passed := passed + 1; task_id := result::uuid; else failed := failed + 1; raise notice 'FAIL agency creates and assigns task to self: %', result; end if;
  if zz_workflow_test.q(u_co, format('select id from public.tasks where id=%L',task_id))='1' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL client owner sees task'; end if;
  if zz_workflow_test.q(u_member, format('select id from public.tasks where id=%L',task_id))='1' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL permitted member sees task'; end if;
  if zz_workflow_test.q(u_no, format('select id from public.tasks where id=%L',task_id))='0' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL member without Tasks permission is isolated'; end if;
  if zz_workflow_test.q(u_other, format('select id from public.tasks where id=%L',task_id))='0' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL other client is isolated'; end if;
  if zz_workflow_test.d(u_member, format('update public.tasks set status=''in_progress'' where id=%L',task_id))='OK:1' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL permitted member updates task'; end if;

  result := zz_workflow_test.s(u_ag, format('insert into public.approval_requests(client_org_id,title,requested_by) values (%L,%L,%L) returning id::text',org_a,'Approve campaign creative',u_ag));
  if result ~ '^[0-9a-f-]{36}$' then passed:=passed+1; approval_id:=result::uuid; else failed:=failed+1; raise notice 'FAIL agency creates approval: %',result; end if;
  if zz_workflow_test.q(u_co, format('select id from public.notifications where entity_id=%L and category=''approval''',approval_id))='1' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL client owner receives approval notification'; end if;
  if zz_workflow_test.q(u_member, format('select id from public.notifications where entity_id=%L and category=''approval''',approval_id))='1' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL permitted member receives approval notification'; end if;
  if zz_workflow_test.q(u_no, format('select id from public.notifications where entity_id=%L and category=''approval''',approval_id))='0' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL member without Tasks permission receives no approval notification'; end if;
  if zz_workflow_test.d(u_co, format('update public.approval_requests set status=''approved'', reviewed_by=%L, reviewed_at=now() where id=%L',u_co,approval_id))='OK:1' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL client owner reviews approval'; end if;
  if zz_workflow_test.d(u_member, format('update public.approval_requests set status=''approved'', reviewed_by=%L where id=%L',u_member,approval_id))='OK:0' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL second review is blocked'; end if;
  if zz_workflow_test.s(u_co, format('insert into public.approval_requests(client_org_id,title,requested_by) values (%L,%L,%L) returning id::text',org_a,'Client-created approval',u_co)) like 'ERR:%' then passed:=passed+1; else failed:=failed+1; raise notice 'FAIL client cannot create agency approval request'; end if;

  raise notice 'WORKFLOW_TEST_RESULT: % passed, % failed',passed,failed;
  drop schema zz_workflow_test cascade;
end
$test$;
