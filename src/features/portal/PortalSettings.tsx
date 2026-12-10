import { useOutletContext } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { useAuth } from '@/features/auth/useAuth';
import { ClientForm } from '@/features/clients/ClientForm';
import { updateClientOrg, type ClientFields } from '@/features/clients/api';
import { MembersPanel } from '@/features/team/MembersPanel';
import type { PortalContext } from '@/app/portal-context';
import { NotificationPreferences } from '@/features/notifications/NotificationPreferences';

/** Business settings and team for a client organization. Client owners manage; members read. */
export function PortalSettings() {
  const { access } = useOutletContext<PortalContext>();
  const { user, refresh } = useAuth();
  const queryClient = useQueryClient();
  if (!user) return null;
  const { organization: o, membership } = access;
  const isOwner = membership.role === 'client_owner';

  const fields: ClientFields = {
    name: o.name, industry: o.industry ?? '', website_url: o.website_url ?? '', country_code: o.country_code ?? '',
    base_currency: o.base_currency, timezone: o.timezone, status: o.status,
  };

  return (
    <>
      <PageHeader title="Business Settings" description="Your business details and the people who can use this portal." />
      <div className="space-y-4 md:space-y-6">
        <Card className="max-w-3xl p-4 md:p-6">
          <h2 className="mb-4 text-base font-semibold text-navy">Business details</h2>
          {isOwner ? (
            <ClientForm
              key={o.updated_at}
              defaults={fields}
              submitLabel="Save changes"
              onSubmit={async (values) => {
                await updateClientOrg(o.id, values, 'client');
                await queryClient.invalidateQueries({ queryKey: ['access'] });
                await refresh();
              }}
            />
          ) : (
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[['Business', o.name], ['Industry', o.industry], ['Website', o.website_url], ['Time zone', o.timezone]].map(([k, v]) => (
                <div key={k}><dt className="text-xs font-semibold uppercase tracking-wider text-muted">{k}</dt><dd className="mt-1 text-sm text-ink">{v || '—'}</dd></div>
              ))}
            </dl>
          )}
          <p className="mt-4 text-xs text-muted">Your reporting currency ({o.base_currency}) is managed by your agency.</p>
        </Card>
        <MembersPanel orgId={o.id} kind="client" actorRole={membership.role} actorUserId={user.id} title="Your team" />
        <div className="max-w-3xl"><NotificationPreferences userId={user.id} userEmail={user.email} userEmailVerified={Boolean(user.email_confirmed_at)} /></div>
      </div>
    </>
  );
}
