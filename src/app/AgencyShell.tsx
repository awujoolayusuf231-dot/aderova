import { Navigate } from 'react-router';
import { ResponsiveShell } from '@/components/layout/ResponsiveShell';
import { useAuth } from '@/features/auth/useAuth';
import { ROLE_LABELS } from '@/lib/roles';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { agencyNav, isNavVisible } from './navigation';

export function AgencyShell() {
  const { agency, profile, user, signOut } = useAuth();
  if (!agency) return <Navigate to="/" replace />;

  const role = agency.membership.role;
  const items = agencyNav.filter((item) => isNavVisible(item, role, agency.membership.module_permissions));
  const email = profile?.email ?? user?.email ?? '';

  return (
    <ResponsiveShell
      base="/agency"
      items={items}
      workspaceLabel={agency.organization.name}
      roleLabel={ROLE_LABELS[role]}
      userName={profile?.full_name ?? email}
      userEmail={email}
      onSignOut={() => void signOut()}
      headerExtra={<NotificationBell base="/agency" showTasks={items.some((item) => item.id === 'tasks')} />}
    />
  );
}
