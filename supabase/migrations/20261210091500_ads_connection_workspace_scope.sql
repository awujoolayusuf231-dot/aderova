drop policy if exists ad_platform_connections_read on public.ad_platform_connections;
create policy ad_platform_connections_read on public.ad_platform_connections for select to authenticated
using ((select private.agency_role()) is not null and (select private.can_access_module(client_org_id, 'campaigns')));
