import { useOutletContext, useSearchParams } from 'react-router';
import type { PortalContext } from '@/app/portal-context';
import { OrderDetailPage } from './OrderDetailPage';
import { OrderFormPage } from './OrderFormPage';
import { OrdersPage } from './OrdersPage';

export function AgencyOrders() {
  return <OrdersPage base="/agency/sales" agencyMode />;
}
export function AgencyOrderNew() {
  const [search] = useSearchParams();
  return <OrderFormPage key={`${search.get('client')}-${search.get('lead')}`} base="/agency/sales" agencyMode />;
}
export function AgencyOrderDetail() {
  return <OrderDetailPage base="/agency/sales" campaignsBase="/agency/campaigns" leadsBase="/agency/leads" agencyMode />;
}
export function PortalOrders() {
  const { access } = useOutletContext<PortalContext>();
  return <OrdersPage base={`/portal/${access.organization.slug}/sales`} clientId={access.organization.id} agencyMode={false} />;
}
export function PortalOrderNew() {
  const { access } = useOutletContext<PortalContext>();
  const [search] = useSearchParams();
  return <OrderFormPage key={search.get('lead') ?? 'none'} base={`/portal/${access.organization.slug}/sales`} clientId={access.organization.id} agencyMode={false} />;
}
export function PortalOrderDetail() {
  const { access } = useOutletContext<PortalContext>();
  const slug = access.organization.slug;
  return <OrderDetailPage base={`/portal/${slug}/sales`} campaignsBase={`/portal/${slug}/campaigns`} leadsBase={`/portal/${slug}/leads`} agencyMode={false} />;
}
