-- ADEROVA PULSE 0012: clients must not see timeline entries of draft campaigns
drop policy events_select on public.campaign_events;
create policy events_select on public.campaign_events for select to authenticated
using (
  (select private.can_access_module(client_org_id, 'campaigns'))
  and (
    (select private.agency_role()) is not null
    or (visibility = 'client'
        and exists (select 1 from public.campaigns c where c.id = campaign_id and c.status <> 'draft'))
  )
);
