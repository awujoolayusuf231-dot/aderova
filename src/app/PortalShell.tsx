import { useNavigate, useParams } from 'react-router';
import { ResponsiveShell } from '@/components/layout/ResponsiveShell';
import { StatusScreen } from '@/components/layout/StatusScreen';
import { EmptyState } from '@/components/ui/EmptyState';
import { LinkButton } from '@/components/ui/Button';
import { useAuth } from '@/features/auth/useAuth';
import { ROLE_LABELS } from '@/lib/roles';
import { isNavVisible, portalNav } from './navigation';
import type { PortalContext } from './portal-context';
import { NotificationBell } from '@/features/notifications/NotificationBell';

export function PortalShell() {
  const { orgSlug } = useParams();
  const { clientAccess, profile, user, signOut } = useAuth();
  const navigate = useNavigate();

  const current = clientAccess.find((a) => a.organization.slug === orgSlug);
  if (!current) {
    return (
      <StatusScreen>
        <EmptyState
          icon="lock"
          title="You don't have access to this workspace"
          description="This portal belongs to a different organization. Open one of your own workspaces instead."
          action={<LinkButton to="/">Go to my workspace</LinkButton>}
        />
      </StatusScreen>
    );
  }

  const role = current.membership.role;
  const items = portalNav.filter((item) => isNavVisible(item, role, current.membership.module_permissions));
  const email = profile?.email ?? user?.email ?? '';
  const context: PortalContext = { access: current };

  const switcher =
    clientAccess.length > 1 ? (
      <select
        aria-label="Switch workspace"
        value={current.organization.slug}
        onChange={(e) => navigate(`/portal/${e.target.value}`)}
        className="min-h-11 max-w-[160px] rounded-lg border border-line-strong bg-white px-2 text-sm text-ink"
      >
        {clientAccess.map((a) => (
          <option key={a.organization.id} value={a.organization.slug}>
            {a.organization.name}
          </option>
        ))}
      </select>
    ) : null;

  return (
    <ResponsiveShell
      base={`/portal/${current.organization.slug}`}
      items={items}
      workspaceLabel={current.organization.name}
      roleLabel={ROLE_LABELS[role]}
      userName={profile?.full_name ?? email}
      userEmail={email}
      onSignOut={() => void signOut()}
      headerExtra={<div className="flex items-center gap-1">{switcher}<NotificationBell base={`/portal/${current.organization.slug}`} showTasks={items.some((item) => item.id === 'tasks')} /></div>}
      outletContext={context}
    />
  );
}
