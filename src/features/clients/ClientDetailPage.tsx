import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/ui/Icon';
import { LinkButton } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/features/auth/useAuth';
import { MembersPanel } from '@/features/team/MembersPanel';
import { errorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { updateClientOrg, useClient, type ClientFields } from './api';
import { AssignmentsPanel } from './AssignmentsPanel';
import { ClientForm } from './ClientForm';

type Tab = 'details' | 'team' | 'agency';
const TABS: { id: Tab; label: string }[] = [
  { id: 'details', label: 'Details' },
  { id: 'team', label: 'Client team' },
  { id: 'agency', label: 'Agency team' },
];

export function ClientDetailPage() {
  const { clientId } = useParams();
  const { agency, user } = useAuth();
  const client = useClient(clientId);
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('details');

  if (!agency || !user) return null;
  const role = agency.membership.role;
  const canEdit = role === 'agency_owner' || role === 'agency_admin';

  if (client.isPending) return <Skeleton className="h-40" />;
  if (client.isError) return <Card><ErrorState message={errorMessage(client.error)} onRetry={() => void client.refetch()} /></Card>;
  if (!client.data) {
    return (
      <Card>
        <EmptyState icon="search_off" title="Client not found" description="It may not exist, or you may not be assigned to it." action={<LinkButton to="/agency/clients" variant="secondary">Back to clients</LinkButton>} />
      </Card>
    );
  }
  const c = client.data;
  const fields: ClientFields = {
    name: c.name, industry: c.industry ?? '', website_url: c.website_url ?? '', country_code: c.country_code ?? '',
    base_currency: c.base_currency, timezone: c.timezone, status: c.status,
  };

  return (
    <>
      <Link to="/agency/clients" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-cobalt hover:underline">
        <Icon name="arrow_back" className="text-[18px]" /> Clients
      </Link>
      <PageHeader
        title={c.name}
        description={`${c.base_currency} · ${c.timezone}`}
        actions={<StatusPill tone={c.status === 'active' ? 'success' : c.status === 'suspended' ? 'warning' : 'neutral'}>{c.status}</StatusPill>}
      />

      <div role="tablist" aria-label="Client sections" className="mb-4 flex gap-1 overflow-x-auto rounded-lg bg-white p-1 shadow-card ring-1 ring-line">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn('min-h-10 shrink-0 rounded-md px-4 text-sm font-semibold transition-colors', tab === t.id ? 'bg-cobalt text-white' : 'text-muted hover:text-ink')}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === 'details' ? (
          canEdit ? (
            <Card className="max-w-3xl p-4 md:p-6">
              <ClientForm
                key={c.updated_at}
                defaults={fields}
                agencyFields
                submitLabel="Save changes"
                onSubmit={async (values) => {
                  await updateClientOrg(c.id, values, 'agency');
                  await queryClient.invalidateQueries({ queryKey: ['client', c.id] });
                  await queryClient.invalidateQueries({ queryKey: ['clients'] });
                }}
              />
            </Card>
          ) : (
            <Card className="max-w-3xl p-4 md:p-6">
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {[['Industry', c.industry], ['Website', c.website_url], ['Country', c.country_code], ['Time zone', c.timezone], ['Currency', c.base_currency]].map(([k, v]) => (
                  <div key={k}><dt className="text-xs font-semibold uppercase tracking-wider text-muted">{k}</dt><dd className="mt-1 text-sm text-ink">{v || '—'}</dd></div>
                ))}
              </dl>
              <p className="mt-4 text-xs text-muted">Only the agency owner and administrators can edit client details.</p>
            </Card>
          )
        ) : null}
        {tab === 'team' ? (
          <MembersPanel
            orgId={c.id}
            kind="client"
            actorRole={role}
            actorUserId={user.id}
            title={`${c.name} team`}
            canInviteClientMembers={role === 'agency_staff' && agency.membership.module_permissions.settings === true}
          />
        ) : null}
        {tab === 'agency' ? <AssignmentsPanel clientId={c.id} agencyOrgId={agency.organization.id} canManage={canEdit} /> : null}
      </div>
    </>
  );
}
