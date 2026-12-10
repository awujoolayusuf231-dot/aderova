import { useOutletContext } from 'react-router';
import { PageHeader } from '@/components/ui/PageHeader';
import { DashboardView } from '@/features/dashboard/DashboardView';
import { useAuth } from '@/features/auth/useAuth';
import { ROLE_LABELS } from '@/lib/roles';
import type { PortalContext } from '@/app/portal-context';

export function PortalOverview() {
  const { access } = useOutletContext<PortalContext>();
  const { profile, user } = useAuth();
  const { organization, membership } = access;
  const canSeeCampaigns = membership.role === 'client_owner' || membership.module_permissions.campaigns === true;

  return (
    <>
      <PageHeader
        title={`Welcome, ${profile?.full_name ?? user?.email ?? 'there'}`}
        description={`${organization.name} · ${ROLE_LABELS[membership.role]}`}
      />
      {canSeeCampaigns ? (
        <DashboardView scope="client" clientId={organization.id} baseCurrency={organization.base_currency} />
      ) : (
        <p className="rounded-xl border border-line bg-white p-5 text-sm text-muted">
          You don't have access to campaign results. Ask your organization's owner or your agency to grant the Campaigns module.
        </p>
      )}
    </>
  );
}
