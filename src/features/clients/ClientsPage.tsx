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
import { useAuth } from '@/features/auth/useAuth';
import { errorMessage } from '@/lib/errors';
import { initials } from '@/lib/utils';
import type { OrgStatus } from '@/types/database';
import { useClients } from './api';

const STATUS_TONE: Record<OrgStatus, PillTone> = { active: 'success', suspended: 'warning', archived: 'neutral' };

export function ClientsPage() {
  const { agency } = useAuth();
  const clients = useClients();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | OrgStatus>('all');
  const isOwner = agency?.membership.role === 'agency_owner';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (clients.data ?? []).filter(
      (c) => (status === 'all' || c.status === status) && (q === '' || c.name.toLowerCase().includes(q) || (c.industry ?? '').toLowerCase().includes(q)),
    );
  }, [clients.data, search, status]);

  return (
    <>
      <PageHeader
        title="Clients"
        description="Every client workspace you can access."
        actions={isOwner ? <LinkButton to="/agency/clients/new" icon="add">New client</LinkButton> : undefined}
      />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_200px]">
        <Input label="Search clients" type="search" placeholder="Name or industry" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value as 'all' | OrgStatus)}>
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="archived">Archived</option>
        </Select>
      </div>

      <Card>
        {clients.isPending ? (
          <div className="space-y-3 p-4"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
        ) : clients.isError ? (
          <ErrorState message={errorMessage(clients.error)} onRetry={() => void clients.refetch()} />
        ) : filtered.length === 0 ? (
          (clients.data ?? []).length === 0 ? (
            <EmptyState
              icon="groups"
              title="No clients yet"
              description={isOwner ? 'Create your first client workspace to start inviting their team.' : 'Clients assigned to you will appear here.'}
              action={isOwner ? <LinkButton to="/agency/clients/new" icon="add">New client</LinkButton> : undefined}
            />
          ) : (
            <EmptyState icon="search_off" title="No matching clients" description="Try a different search or status." />
          )
        ) : (
          <ul className="divide-y divide-line">
            {filtered.map((c) => (
              <li key={c.id}>
                <Link to={`/agency/clients/${c.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-cloud md:px-5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-navy text-sm font-semibold text-white" aria-hidden="true">{initials(c.name)}</span>
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate text-sm font-semibold text-ink">{c.name}</p>
                    <p className="truncate text-xs text-muted">{[c.industry, c.base_currency].filter(Boolean).join(' · ')}</p>
                  </div>
                  <StatusPill tone={STATUS_TONE[c.status]}>{c.status}</StatusPill>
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
