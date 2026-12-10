import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { useAuth } from '@/features/auth/useAuth';
import { ROLE_LABELS } from '@/lib/roles';
import type { AppRole } from '@/types/database';
import { MembersPanel } from './MembersPanel';

const ROLE_DESCRIPTIONS: Record<AppRole, string> = {
  agency_owner: 'Full access to every client, the team, integrations, reporting, audit logs and settings.',
  agency_admin: 'Manages the clients they are assigned to: campaigns, leads, sales, reports and client teams.',
  agency_staff: 'Works only on assigned clients and only in the modules they have been granted.',
  client_owner: "Runs their organization's private portal, reviews approvals and manages their own team.",
  client_member: 'Sees only the portal modules their client owner or agency has granted.',
};

export function AgencyTeamPage() {
  const { agency, user } = useAuth();
  if (!agency || !user) return null;
  const role = agency.membership.role;

  return (
    <>
      <PageHeader
        title="Team & Roles"
        description={role === 'agency_owner' ? 'Invite your team and control what each person can open.' : 'Your agency team. Only the owner can change team access.'}
      />
      <MembersPanel orgId={agency.organization.id} kind="agency" actorRole={role} actorUserId={user.id} title="Agency team" />
      <Card className="mt-4 p-4 md:mt-6 md:p-5">
        <h2 className="text-base font-semibold text-navy">What each role can do</h2>
        <dl className="mt-3 space-y-3">
          {(Object.keys(ROLE_DESCRIPTIONS) as AppRole[]).map((r) => (
            <div key={r}>
              <dt className="text-sm font-semibold text-ink">{ROLE_LABELS[r]}</dt>
              <dd className="text-sm text-muted">{ROLE_DESCRIPTIONS[r]}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-muted">Access is enforced by the database, not just by what the menu shows.</p>
      </Card>
    </>
  );
}
