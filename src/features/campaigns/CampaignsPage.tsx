import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { LinkButton } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusPill, type PillTone } from '@/components/ui/StatusPill';
import { useClients } from '@/features/clients/api';
import { errorMessage } from '@/lib/errors';
import { formatMoney, OBJECTIVE_LABELS, PLATFORM_LABELS, STATUS_LABELS } from '@/lib/format';
import type { AdPlatform, CampaignStatus } from '@/types/database';
import { useCampaigns, useCampaignTotals } from './api';
import { useCampaignRights } from './permissions';

const STATUS_TONE: Record<CampaignStatus, PillTone> = {
  draft: 'neutral', active: 'success', paused: 'warning', completed: 'info', archived: 'neutral',
};

interface CampaignsPageProps {
  /** Route prefix for links, e.g. /agency/campaigns or /portal/acme/campaigns. */
  base: string;
  /** Set in the client portal to scope the list to one organization. */
  clientId?: string;
  agencyMode: boolean;
}

export function CampaignsPage({ base, clientId, agencyMode }: CampaignsPageProps) {
  const campaigns = useCampaigns(clientId);
  const totals = useCampaignTotals(clientId);
  const clients = useClients();
  const { canWrite } = useCampaignRights();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | CampaignStatus>('');
  const [platform, setPlatform] = useState<'' | AdPlatform>('');
  const [client, setClient] = useState('');

  const clientName = useMemo(() => new Map((clients.data ?? []).map((c) => [c.id, c.name])), [clients.data]);
  const spendById = useMemo(() => new Map((totals.data ?? []).map((t) => [t.campaign_id, t.spend])), [totals.data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (campaigns.data ?? []).filter(
      (c) =>
        (!status || c.status === status) && (!platform || c.platform === platform) && (!client || c.client_org_id === client) &&
        (q === '' || c.name.toLowerCase().includes(q)),
    );
  }, [campaigns.data, search, status, platform, client]);

  return (
    <>
      <PageHeader
        title="Campaigns"
        description={agencyMode ? 'Campaign records and their recorded performance.' : 'Your campaigns and their recorded performance.'}
        actions={agencyMode && canWrite ? (
          <>
            <LinkButton to="/agency/campaigns/import" variant="secondary" icon="upload_file">Import CSV</LinkButton>
            <LinkButton to="/agency/campaigns/new" icon="add">New campaign</LinkButton>
          </>
        ) : undefined}
      />

      <div className={`mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 ${agencyMode ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        <Input label="Search" type="search" placeholder="Campaign name" value={search} onChange={(e) => setSearch(e.target.value)} />
        {agencyMode ? (
          <Select label="Client" value={client} onChange={(e) => setClient(e.target.value)}>
            <option value="">All clients</option>
            {(clients.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        ) : null}
        <Select label="Platform" value={platform} onChange={(e) => setPlatform(e.target.value as '' | AdPlatform)}>
          <option value="">All platforms</option>
          {Object.entries(PLATFORM_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value as '' | CampaignStatus)}>
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </div>

      <Card>
        {campaigns.isPending ? (
          <div className="space-y-3 p-4"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
        ) : campaigns.isError ? (
          <ErrorState message={errorMessage(campaigns.error)} onRetry={() => void campaigns.refetch()} />
        ) : filtered.length === 0 ? (
          (campaigns.data ?? []).length === 0 ? (
            <EmptyState
              icon="campaign"
              title="No campaigns yet"
              description={agencyMode ? 'Create a campaign record, then add daily metrics or import a CSV.' : 'Your agency will add campaigns here.'}
              action={agencyMode && canWrite ? <LinkButton to="/agency/campaigns/new" icon="add">New campaign</LinkButton> : undefined}
            />
          ) : (
            <EmptyState icon="search_off" title="No matching campaigns" description="Try different filters." />
          )
        ) : (
          <ul className="divide-y divide-line">
            {filtered.map((c) => (
              <li key={c.id}>
                <Link to={`${base}/${c.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-cloud md:px-5">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate text-sm font-semibold text-ink">{c.name}</p>
                    <p className="truncate text-xs text-muted">
                      {[agencyMode ? clientName.get(c.client_org_id) : null, PLATFORM_LABELS[c.platform], OBJECTIVE_LABELS[c.objective]].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-navy">{formatMoney(spendById.get(c.id) ?? 0, c.currency)}</p>
                    <p className="text-xs text-muted">
                      {c.budget_amount !== null ? `${formatMoney(c.budget_amount, c.currency)} ${c.budget_type}` : 'No budget set'}
                    </p>
                  </div>
                  <StatusPill tone={STATUS_TONE[c.status]}>{c.platform === 'meta' && c.status === 'archived' ? 'Inactive' : STATUS_LABELS[c.status]}</StatusPill>
                  <Icon name="chevron_right" className="text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
