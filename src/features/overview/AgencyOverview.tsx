import { PageHeader } from '@/components/ui/PageHeader';
import { DashboardView } from '@/features/dashboard/DashboardView';
import { useAuth } from '@/features/auth/useAuth';
import { ROLE_LABELS } from '@/lib/roles';

export function AgencyOverview() {
  const { agency, profile, user } = useAuth();
  const name = profile?.full_name ?? user?.email ?? 'there';
  return (
    <>
      <PageHeader
        title={`Welcome, ${name}`}
        description={agency ? `${ROLE_LABELS[agency.membership.role]} · ${agency.organization.name}` : undefined}
      />
      <DashboardView scope="agency" />
    </>
  );
}
