do $test$
declare
  agency_id uuid := (select id from public.organizations where type = 'agency');
  client_id uuid := gen_random_uuid();
  other_client_id uuid := gen_random_uuid();
  agency_staff_id uuid := gen_random_uuid();
  authorized_staff_id uuid := gen_random_uuid();
  client_owner_id uuid := gen_random_uuid();
  client_member_id uuid := gen_random_uuid();
  summary text;
begin
  create schema zz_password_gate;
  create table zz_password_gate.results (id serial primary key, name text, expected text, actual text, pass boolean);

  create function zz_password_gate.check_access(p_name text, p_user uuid, p_required boolean, p_query text, p_expected text)
  returns void language plpgsql as $f$
  declare actual text;
  begin
    perform set_config('request.jwt.claims',
      json_build_object(
        'sub', p_user,
        'role', 'authenticated',
        'app_metadata', json_build_object('must_change_password', p_required)
      )::text, true);
    perform set_config('request.jwt.claim.sub', p_user::text, true);
    set local role authenticated;
    begin
      execute p_query into actual;
    exception when others then
      actual := 'ERR:' || sqlerrm;
    end;
    reset role;
    insert into zz_password_gate.results (name, expected, actual, pass)
    values (p_name, p_expected, actual, p_expected = actual);
  end
  $f$;

  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (agency_staff_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff-password@test.invalid', now(), '{"must_change_password":true}', '{}', now(), now()),
    (authorized_staff_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'authorized-staff-password@test.invalid', now(), '{"must_change_password":true}', '{}', now(), now()),
    (client_owner_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner-password@test.invalid', now(), '{"must_change_password":true}', '{}', now(), now()),
    (client_member_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'member-password@test.invalid', now(), '{"must_change_password":true}', '{}', now(), now());
  insert into public.organizations (id, type, name, slug) values
    (client_id, 'client', 'Password Gate Test', 'password-gate-test'),
    (other_client_id, 'client', 'Other Password Gate Client', 'other-password-gate-test');
  insert into public.organization_memberships (organization_id, user_id, role, module_permissions) values
    (agency_id, agency_staff_id, 'agency_staff', '{"leads":true}'),
    (agency_id, authorized_staff_id, 'agency_staff', '{"settings":true}'),
    (client_id, client_owner_id, 'client_owner', '{}'),
    (client_id, client_member_id, 'client_member', '{"leads":true}');
  insert into public.agency_client_assignments (client_org_id, user_id) values
    (client_id, agency_staff_id),
    (client_id, authorized_staff_id);
  insert into public.notifications (user_id, client_org_id, title, body, category)
  values (client_member_id, client_id, 'Workspace notification', 'Private client update', 'task');

  perform zz_password_gate.check_access('agency staff is blocked before initial password change', agency_staff_id, true, 'select coalesce(private.agency_role()::text, ''none'')', 'none');
  perform zz_password_gate.check_access('agency staff cannot see assigned workspaces before initial password change', agency_staff_id, true, 'select count(*)::text from public.agency_client_assignments where user_id = auth.uid()', '0');
  perform zz_password_gate.check_access('client owner is blocked before initial password change', client_owner_id, true, 'select coalesce(private.client_role((select id from public.organizations where slug = ''password-gate-test''))::text, ''none'')', 'none');
  perform zz_password_gate.check_access('client member is blocked before initial password change', client_member_id, true, 'select count(*)::text from public.organizations', '0');
  perform zz_password_gate.check_access('client member cannot see workspace notifications before initial password change', client_member_id, true, 'select count(*)::text from public.notifications where user_id = auth.uid()', '0');
  perform zz_password_gate.check_access('agency staff access resumes after password change', agency_staff_id, false, 'select private.agency_role()::text', 'agency_staff');
  perform zz_password_gate.check_access('agency staff assignments return after password change', agency_staff_id, false, 'select count(*)::text from public.agency_client_assignments where user_id = auth.uid()', '1');
  perform zz_password_gate.check_access('agency staff cannot invite before initial password change', authorized_staff_id, true, format('select count(*)::text from public.create_invitation(%L, ''blocked-staff-invite@test.invalid'', ''client_member'')', client_id), 'ERR:you are not allowed to invite this role to this organization');
  perform zz_password_gate.check_access('assigned agency staff with settings can invite a client member', authorized_staff_id, false, format('select count(*)::text from public.create_invitation(%L, ''staff-invite@test.invalid'', ''client_member'')', client_id), '1');
  perform zz_password_gate.check_access('assigned agency staff without settings cannot invite a client member', agency_staff_id, false, format('select count(*)::text from public.create_invitation(%L, ''unauthorized-staff-invite@test.invalid'', ''client_member'')', client_id), 'ERR:you are not allowed to invite this role to this organization');
  perform zz_password_gate.check_access('client owner access resumes after password change', client_owner_id, false, 'select private.client_role((select id from public.organizations where slug = ''password-gate-test''))::text', 'client_owner');
  perform zz_password_gate.check_access('client member access resumes after password change', client_member_id, false, 'select private.client_role((select id from public.organizations where slug = ''password-gate-test''))::text', 'client_member');
  perform zz_password_gate.check_access('client member notifications return after password change', client_member_id, false, 'select count(*)::text from public.notifications where user_id = auth.uid()', '1');
  perform zz_password_gate.check_access('client member cannot see another client after password change', client_member_id, false, 'select count(*)::text from public.organizations where slug = ''other-password-gate-test''', '0');

  select format('%s passed, %s failed of %s', count(*) filter (where pass), count(*) filter (where not pass), count(*))
    into summary from zz_password_gate.results;
  raise exception E'INITIAL_PASSWORD_TEST_RESULT: %\n%', summary,
    (select coalesce(string_agg(format('FAIL | %s | expected=%s | actual=%s', name, expected, actual), E'\n' order by id), 'no failures')
     from zz_password_gate.results where not pass);
end
$test$;
