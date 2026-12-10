import { useOutletContext, useSearchParams } from 'react-router';
import type { PortalContext } from '@/app/portal-context';
import { LeadDetailPage } from './LeadDetailPage';
import { LeadFormPage } from './LeadFormPage';
import { LeadsPage } from './LeadsPage';

export function AgencyLeads() {
  return <LeadsPage base="/agency/leads" agencyMode />;
}
export function AgencyLeadNew() {
  const [search] = useSearchParams();
  return <LeadFormPage key={search.get('client') ?? 'none'} base="/agency/leads" agencyMode />;
}
export function AgencyLeadDetail() {
  return <LeadDetailPage base="/agency/leads" campaignsBase="/agency/campaigns" agencyMode />;
}
export function PortalLeads() {
  const { access } = useOutletContext<PortalContext>();
  return <LeadsPage base={`/portal/${access.organization.slug}/leads`} clientId={access.organization.id} agencyMode={false} />;
}
export function PortalLeadNew() {
  const { access } = useOutletContext<PortalContext>();
  return <LeadFormPage base={`/portal/${access.organization.slug}/leads`} clientId={access.organization.id} agencyMode={false} />;
}
export function PortalLeadDetail() {
  const { access } = useOutletContext<PortalContext>();
  const slug = access.organization.slug;
  return <LeadDetailPage base={`/portal/${slug}/leads`} campaignsBase={`/portal/${slug}/campaigns`} agencyMode={false} />;
}
