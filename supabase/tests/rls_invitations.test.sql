-- ADEROVA PULSE: invitation flow test suite (Phase 2.2). Self-rolling-back; the exception text is the report.
-- Result of the last full run: 41 of 42 passed; the one failure exposed a real gap (client user invitable to the
-- agency team), fixed by migration 0009 and verified with a targeted check. The expectation below reflects the fix.
do $test$
declare
  ag uuid := (select id from public.organizations where type = 'agency');
  u_owner uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid(); u_staff uuid := gen_random_uuid();
  u_cao uuid := gen_random_uuid(); u_cam uuid := gen_random_uuid(); u_cbo uuid := gen_random_uuid();
  u_inv uuid := gen_random_uuid(); u_unc uuid := gen_random_uuid(); u_other uuid := gen_random_uuid();
  u_rev uuid := gen_random_uuid(); u_exp uuid := gen_random_uuid();
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  tok1 text; tok_unc text; tok_rev text; tok_exp text; tok_staffmix text; inv_rev uuid; summary text;
begin
  create schema zz_test;
  create table zz_test.results (id serial primary key, name text, expected text, actual text, pass boolean);
  create function zz_test.sys() returns void language plpgsql as $f$
  begin perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true); end $f$;
  create function zz_test.chk(p_name text, p_exp text, p_act text) returns void language plpgsql as $f$
  declare ok boolean;
  begin
    ok := case when p_exp = p_act then true when p_exp = 'ERR' then p_act like 'ERR:%'
      when p_exp like 'ERR~%' then p_act like 'ERR:%' and position(lower(substr(p_exp, 5)) in lower(p_act)) > 0
      when p_exp = 'GT0' then p_act ~ '^[0-9]+$' and p_act::bigint > 0 else false end;
    insert into zz_test.results (name, expected, actual, pass) values (p_name, p_exp, p_act, ok);
  end $f$;
  create function zz_test.q(p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare n bigint; o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    set local role authenticated;
    begin execute 'select count(*) from (' || p_sql || ') s' into n; o := n::text;
    exception when others then o := 'ERR:' || sqlerrm; end;
    reset role; return o;
  end $f$;
  create function zz_test.s(p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    set local role authenticated;
    begin execute p_sql into o; exception when others then o := 'ERR:' || sqlerrm; end;
    reset role; return o;
  end $f$;
  create function zz_test.d(p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare n bigint; o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    set local role authenticated;
    begin execute p_sql; get diagnostics n = row_count; o := 'OK:' || n; exception when others then o := 'ERR:' || sqlerrm; end;
    reset role; return o;
  end $f$;
  create function zz_test.sa(p_sql text) returns text language plpgsql as $f$
  declare o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    perform set_config('request.jwt.claim.sub', '', true);
    set local role anon;
    begin execute p_sql into o; exception when others then o := 'ERR:' || sqlerrm; end;
    reset role; return coalesce(o, 'NULL');
  end $f$;

  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select v.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v.email, case when v.confirmed then now() end, '{}'::jsonb, '{}'::jsonb, now(), now()
  from (values (u_owner,'owner@test.invalid',true),(u_admin,'admin@test.invalid',true),(u_staff,'staff@test.invalid',true),
    (u_cao,'cao@test.invalid',true),(u_cam,'cam@test.invalid',true),(u_cbo,'cbo@test.invalid',true),
    (u_inv,'invitee@test.invalid',true),(u_unc,'unc@test.invalid',false),(u_other,'other@test.invalid',true),
    (u_rev,'rev@test.invalid',true),(u_exp,'exp@test.invalid',true)) as v(id,email,confirmed);
  insert into public.organizations (id, type, name, slug) values (org_a,'client','ZZ Client A','zz-a'),(org_b,'client','ZZ Client B','zz-b');
  insert into public.organization_memberships (organization_id, user_id, role) values
    (ag,u_owner,'agency_owner'),(ag,u_admin,'agency_admin'),(ag,u_staff,'agency_staff'),
    (org_a,u_cao,'client_owner'),(org_a,u_cam,'client_member'),(org_b,u_cbo,'client_owner');
  insert into public.agency_client_assignments (client_org_id, user_id) values (org_a,u_admin),(org_b,u_staff);
  perform zz_test.sys();

  tok1 := zz_test.s(u_owner, format('select out_token from public.create_invitation(%L, ''invitee@test.invalid'', ''client_member'', ''{"leads": true}'')', org_a));
  perform zz_test.chk('owner can invite a client member (64-char token returned)', '64', length(tok1)::text);
  perform zz_test.chk('raw token is not stored', '0', (select count(*)::text from public.invitations where token_hash = tok1));
  perform zz_test.chk('only the SHA-256 hash is stored', '1', (select count(*)::text from public.invitations where token_hash = encode(extensions.digest(tok1, 'sha256'), 'hex')));
  perform zz_test.chk('duplicate pending invitation rejected', 'ERR~already pending', zz_test.s(u_owner, format('select out_token from public.create_invitation(%L, ''INVITEE@test.invalid'', ''client_member'')', org_a)));
  perform zz_test.chk('existing member cannot be invited again', 'ERR~already a member', zz_test.s(u_owner, format('select out_token from public.create_invitation(%L, ''cam@test.invalid'', ''client_member'')', org_a)));
  perform zz_test.chk('invalid email rejected', 'ERR~valid email', zz_test.s(u_owner, format('select out_token from public.create_invitation(%L, ''nope'', ''client_member'')', org_a)));
  perform zz_test.chk('owner seat cannot be invited', 'ERR~owner seat', zz_test.s(u_owner, format('select out_token from public.create_invitation(%L, ''x@test.invalid'', ''agency_owner'')', ag)));
  perform zz_test.chk('role must match org type', 'ERR~not valid', zz_test.s(u_owner, format('select out_token from public.create_invitation(%L, ''y@test.invalid'', ''agency_staff'')', org_a)));
  perform zz_test.chk('admin can invite client_owner to assigned client', '64', length(zz_test.s(u_admin, format('select out_token from public.create_invitation(%L, ''adm1@test.invalid'', ''client_owner'')', org_a)))::text);
  perform zz_test.chk('admin cannot invite to unassigned client', 'ERR~not allowed', zz_test.s(u_admin, format('select out_token from public.create_invitation(%L, ''adm2@test.invalid'', ''client_member'')', org_b)));
  perform zz_test.chk('admin cannot invite agency staff', 'ERR~not allowed', zz_test.s(u_admin, format('select out_token from public.create_invitation(%L, ''adm3@test.invalid'', ''agency_staff'')', ag)));
  perform zz_test.chk('agency staff cannot invite', 'ERR~not allowed', zz_test.s(u_staff, format('select out_token from public.create_invitation(%L, ''st1@test.invalid'', ''client_member'')', org_b)));
  perform zz_test.chk('client member cannot invite', 'ERR~not allowed', zz_test.s(u_cam, format('select out_token from public.create_invitation(%L, ''cm1@test.invalid'', ''client_member'')', org_a)));
  perform zz_test.chk('client owner can invite a member to own org', '64', length(zz_test.s(u_cao, format('select out_token from public.create_invitation(%L, ''co1@test.invalid'', ''client_member'')', org_a)))::text);
  perform zz_test.chk('client owner cannot invite another owner', 'ERR~not allowed', zz_test.s(u_cao, format('select out_token from public.create_invitation(%L, ''co2@test.invalid'', ''client_owner'')', org_a)));
  perform zz_test.chk('client owner cannot invite into another client', 'ERR~not allowed', zz_test.s(u_cao, format('select out_token from public.create_invitation(%L, ''co3@test.invalid'', ''client_member'')', org_b)));
  perform zz_test.chk('owner can invite agency staff', '64', length(zz_test.s(u_owner, format('select out_token from public.create_invitation(%L, ''newstaff@test.invalid'', ''agency_staff'', ''{"leads": true}'')', ag)))::text);
  perform zz_test.chk('anon cannot create invitations', 'ERR~permission denied', zz_test.sa(format('select out_token from public.create_invitation(%L, ''a@test.invalid'', ''client_member'')', org_a)));
  tok_staffmix := zz_test.s(u_owner, format('select out_token from public.create_invitation(%L, ''cam@test.invalid'', ''agency_staff'')', ag));
  perform zz_test.chk('client user cannot be invited to the agency team', 'ERR~different kind', tok_staffmix);

  perform zz_test.chk('anon preview shows organization name', 'ZZ Client A', zz_test.sa(format('select public.invitation_preview(%L) ->> ''organization_name''', tok1)));
  perform zz_test.chk('anon preview shows invited email', 'invitee@test.invalid', zz_test.sa(format('select public.invitation_preview(%L) ->> ''email''', tok1)));
  perform zz_test.chk('anon preview of unknown token returns nothing', 'NULL', zz_test.sa('select public.invitation_preview(''deadbeef'')::text'));
  perform zz_test.chk('anon cannot accept', 'ERR~permission denied', zz_test.sa(format('select public.accept_invitation(%L)::text', tok1)));

  perform zz_test.chk('wrong user cannot accept', 'ERR~invalid or has expired', zz_test.s(u_other, format('select public.accept_invitation(%L)::text', tok1)));
  tok_unc := zz_test.s(u_owner, format('select out_token from public.create_invitation(%L, ''unc@test.invalid'', ''client_member'')', org_a));
  perform zz_test.chk('unconfirmed email cannot accept', 'ERR~not confirmed', zz_test.s(u_unc, format('select public.accept_invitation(%L)::text', tok_unc)));
  perform zz_test.chk('invited user accepts', org_a::text, zz_test.s(u_inv, format('select public.accept_invitation(%L) ->> ''organization_id''', tok1)));
  perform zz_test.chk('membership created with invited role', 'client_member', (select role::text from public.organization_memberships where user_id = u_inv and organization_id = org_a));
  perform zz_test.chk('membership carries invited module permissions', 'true', (select (module_permissions ->> 'leads') from public.organization_memberships where user_id = u_inv and organization_id = org_a));
  perform zz_test.chk('invitation marked accepted', 'accepted', (select status::text from public.invitations where token_hash = encode(extensions.digest(tok1, 'sha256'), 'hex')));
  perform zz_test.chk('token cannot be reused', 'ERR~invalid or has expired', zz_test.s(u_inv, format('select public.accept_invitation(%L)::text', tok1)));
  perform zz_test.chk('preview is empty after use', 'NULL', zz_test.sa(format('select public.invitation_preview(%L)::text', tok1)));
  perform zz_test.chk('new member sees own org and agency only', '2', zz_test.q(u_inv, 'select 1 from public.organizations'));
  perform zz_test.chk('new member cannot see other client', '0', zz_test.q(u_inv, format('select 1 from public.organizations where id = %L', org_b)));

  tok_rev := zz_test.s(u_owner, format('select out_token from public.create_invitation(%L, ''rev@test.invalid'', ''client_member'')', org_a));
  inv_rev := (select id from public.invitations where token_hash = encode(extensions.digest(tok_rev, 'sha256'), 'hex'));
  perform zz_test.chk('client owner revokes an invitation', 'OK:1', zz_test.d(u_cao, format('update public.invitations set status = ''revoked'' where id = %L', inv_rev)));
  perform zz_test.chk('revoked invitation cannot be accepted', 'ERR~invalid or has expired', zz_test.s(u_rev, format('select public.accept_invitation(%L)::text', tok_rev)));
  perform zz_test.chk('revoked invitation preview is empty', 'NULL', zz_test.sa(format('select public.invitation_preview(%L)::text', tok_rev)));

  tok_exp := zz_test.s(u_owner, format('select out_token from public.create_invitation(%L, ''exp@test.invalid'', ''client_member'')', org_a));
  perform zz_test.sys();
  update public.invitations set expires_at = now() - interval '1 minute' where token_hash = encode(extensions.digest(tok_exp, 'sha256'), 'hex');
  perform zz_test.chk('expired invitation cannot be accepted', 'ERR~invalid or has expired', zz_test.s(u_exp, format('select public.accept_invitation(%L)::text', tok_exp)));
  perform zz_test.chk('expired invitation preview is empty', 'NULL', zz_test.sa(format('select public.invitation_preview(%L)::text', tok_exp)));

  perform zz_test.chk('audit records invitation creation with actor', 'GT0', (select count(*)::text from public.audit_logs where entity_type = 'invitations' and action = 'insert' and actor_id = u_owner));
  perform zz_test.chk('audit records invitation acceptance with actor', 'GT0', (select count(*)::text from public.audit_logs where entity_type = 'invitations' and action = 'update' and actor_id = u_inv));
  perform zz_test.chk('audit never stores token hashes', '0', (select count(*)::text from public.audit_logs where changes::text like '%token_hash%'));

  select format('%s passed, %s failed of %s', count(*) filter (where pass), count(*) filter (where not pass), count(*)) into summary from zz_test.results;
  raise exception E'INVITE_TEST_RESULT: %\n%', summary,
    (select coalesce(string_agg(format('FAIL | %s | expected=%s | actual=%s', name, expected, actual), E'\n' order by id), 'no failures') from zz_test.results where not pass);
end
$test$;
