alter table public.leads
  add column if not exists source_label text
  check (source_label is null or char_length(source_label) between 1 and 100);

create or replace view public.lead_overview with (security_invoker = true) as
select
  l.id, l.client_org_id, l.customer_id, l.campaign_id, l.status, l.source,
  l.utm_source, l.utm_medium, l.utm_campaign, l.utm_content, l.utm_term, l.click_id,
  l.landing_page, l.assigned_to, l.follow_up_at, l.estimated_value, l.lost_reason,
  l.qualified_at, l.won_at, l.lost_at, l.created_by, l.created_at, l.updated_at,
  c.full_name as customer_name, c.email as customer_email, c.phone as customer_phone, c.company as customer_company,
  camp.name as campaign_name,
  ap.full_name as assigned_name, ap.email as assigned_email,
  l.source_label
from public.leads l
join public.customers c on c.id = l.customer_id
left join public.campaigns camp on camp.id = l.campaign_id
left join public.profiles ap on ap.id = l.assigned_to;

revoke all on public.lead_overview from anon, authenticated;
grant select on public.lead_overview to authenticated;