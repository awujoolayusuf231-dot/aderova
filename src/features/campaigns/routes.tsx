import { useOutletContext } from 'react-router';
import type { PortalContext } from '@/app/portal-context';
import { CampaignDetailPage } from './CampaignDetailPage';
import { CampaignsPage } from './CampaignsPage';

export function AgencyCampaigns() {
  return <CampaignsPage base="/agency/campaigns" agencyMode />;
}
export function AgencyCampaignDetail() {
  return <CampaignDetailPage base="/agency/campaigns" mode="agency" />;
}
export function PortalCampaigns() {
  const { access } = useOutletContext<PortalContext>();
  return <CampaignsPage base={`/portal/${access.organization.slug}/campaigns`} clientId={access.organization.id} agencyMode={false} />;
}
export function PortalCampaignDetail() {
  const { access } = useOutletContext<PortalContext>();
  return <CampaignDetailPage base={`/portal/${access.organization.slug}/campaigns`} mode="client" />;
}
