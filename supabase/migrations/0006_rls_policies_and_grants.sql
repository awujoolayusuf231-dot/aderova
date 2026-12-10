-- ADEROVA PULSE 0006: Row Level Security policies and minimal table grants
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.agency_client_assignments enable row level security;
alter table public.invitations enable row level security;
alter table public.audit_logs enable row level security;

revoke all on public.organizations, public.profiles, public.organization_memberships,
  public.agency_client_assignments, public.invitations, public.audit_logs from anon, authenticated;

grant select, insert, update on public.organizations to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.organization_memberships to authenticated;
grant select, insert, delete on public.agency_client_assignments to authenticated;
-- token_hash is never readable from the client; invitations are created by an Edge Function (service role).
grant select (id, organization_id, email, role, module_permissions, status, invited_by,
              expires_at, accepted_by, accepted_at, created_at, updated_at) on public.invitations to authenticated;
grant update (status) on public.invitations to authenticated;
grant select on public.audit_logs to authenticated;

create policy organizations_select on public.organizations for select to authenticated
using (
  (type = 'agency' and (select private.has_any_membership()))
  or (select private.has_client_access(id))
);
create policy organizations_insert on public.organizations for insert to authenticated
with check (type = 'client' and (select private.agency_role()) = 'agency_owner');
create policy organizations_update on public.organizations for update to authenticated
using (
  (select private.agency_role()) = 'agency_owner'
  or (select private.can_manage_client(id))
  or (select private.is_client_owner(id))
)
with check (
  (select private.agency_role()) = 'agency_owner'
  or (select private.can_manage_client(id))
  or (select private.is_client_owner(id))
);

create policy profiles_select on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select private.can_view_profile(id)));
create policy profiles_update on public.profiles for update to authenticated
using (id = (select auth.uid()) or (select private.agency_role()) = 'agency_owner')
with check (id = (select auth.uid()) or (select private.agency_role()) = 'agency_owner');

create policy memberships_select on public.organization_memberships for select to authenticated
using (
  user_id = (select auth.uid())
  or (select private.has_client_access(organization_id))
  or (organization_id = (select private.agency_org_id()) and (select private.agency_role()) is not null)
);
create policy memberships_insert on public.organization_memberships for insert to authenticated
with check (
  (select private.agency_role()) = 'agency_owner'
  or (role in ('client_owner', 'client_member') and (select private.can_manage_client(organization_id)))
  or (role = 'client_member' and (select private.is_client_owner(organization_id)))
);
create policy memberships_update on public.organization_memberships for update to authenticated
using (
  (select private.agency_role()) = 'agency_owner'
  or (role in ('client_owner', 'client_member') and (select private.can_manage_client(organization_id)))
  or (role = 'client_member' and (select private.is_client_owner(organization_id)))
)
with check (
  (select private.agency_role()) = 'agency_owner'
  or (role in ('client_owner', 'client_member') and (select private.can_manage_client(organization_id)))
  or (role = 'client_member' and (select private.is_client_owner(organization_id)))
);
create policy memberships_delete on public.organization_memberships for delete to authenticated
using (
  (select private.agency_role()) = 'agency_owner'
  or (role in ('client_owner', 'client_member') and (select private.can_manage_client(organization_id)))
  or (role = 'client_member' and (select private.is_client_owner(organization_id)))
);

create policy assignments_select on public.agency_client_assignments for select to authenticated
using (
  user_id = (select auth.uid())
  or (select private.agency_role()) = 'agency_owner'
  or (select private.has_client_access(client_org_id))
);
create policy assignments_insert on public.agency_client_assignments for insert to authenticated
with check ((select private.agency_role()) = 'agency_owner' or (select private.can_manage_client(client_org_id)));
create policy assignments_delete on public.agency_client_assignments for delete to authenticated
using ((select private.agency_role()) = 'agency_owner' or (select private.can_manage_client(client_org_id)));

create policy invitations_select on public.invitations for select to authenticated
using (
  (select private.agency_role()) = 'agency_owner'
  or (select private.can_manage_client(organization_id))
  or (select private.is_client_owner(organization_id))
);
create policy invitations_update on public.invitations for update to authenticated
using (
  (select private.agency_role()) = 'agency_owner'
  or (select private.can_manage_client(organization_id))
  or (select private.is_client_owner(organization_id))
)
with check (
  (select private.agency_role()) = 'agency_owner'
  or (select private.can_manage_client(organization_id))
  or (select private.is_client_owner(organization_id))
);

create policy audit_logs_select on public.audit_logs for select to authenticated
using (
  (select private.agency_role()) = 'agency_owner'
  or (organization_id is not null and (select private.can_manage_client(organization_id)))
);
