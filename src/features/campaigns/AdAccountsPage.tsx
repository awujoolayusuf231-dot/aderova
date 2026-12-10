import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/features/auth/useAuth';
import { useClients } from '@/features/clients/api';
import { errorMessage } from '@/lib/errors';
import { PLATFORM_LABELS } from '@/lib/format';
import type { AdAccountRow, AdPlatform } from '@/types/database';
import { createAdAccount, deleteAdAccount, disconnectAdPlatformConnection, startAdPlatformConnection, synchronizeAdPlatform, updateAdAccount, useAdAccounts, useAdPlatformConnections, useAdSyncRuns } from './api';

type Status = 'active' | 'paused' | 'closed';

function AccountModal({ account, clientIds, onClose }: { account: AdAccountRow | 'new' | null; clientIds: { id: string; name: string }[]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const editing = account !== null && account !== 'new' ? account : null;
  const [client, setClient] = useState(editing?.client_org_id ?? '');
  const [platform, setPlatform] = useState<AdPlatform>(editing?.platform ?? 'meta');
  const [name, setName] = useState(editing?.name ?? '');
  const [externalId, setExternalId] = useState(editing?.external_account_id ?? '');
  const [status, setStatus] = useState<Status>(editing?.status ?? 'active');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      if (name.trim().length < 2) throw new Error('Enter an account name.');
      const base = { platform, name: name.trim(), external_account_id: externalId.trim() || null, status, notes: notes.trim() || null };
      if (editing) await updateAdAccount(editing.id, base);
      else {
        if (!client) throw new Error('Choose a client.');
        await createAdAccount({ client_org_id: client, ...base });
      }
    },
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['ad-accounts'] }); onClose(); },
    onError: (e) => setError(errorMessage(e)),
  });

  if (account === null) return null;
  return (
    <Modal open onClose={onClose} title={editing ? 'Edit ad account' : 'Add ad account'}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(null); save.mutate(); }}>
        {!editing ? (
          <Select label="Client" value={client} onChange={(e) => setClient(e.target.value)}>
            <option value="">Choose a client</option>
            {clientIds.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        ) : null}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select label="Platform" value={platform} onChange={(e) => setPlatform(e.target.value as AdPlatform)}>
            {Object.entries(PLATFORM_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            <option value="active">Active</option><option value="paused">Paused</option><option value="closed">Closed</option>
          </Select>
        </div>
        <Input label="Account name" value={name} onChange={(e) => setName(e.target.value)} />
        <Input label="Platform account ID (optional)" value={externalId} onChange={(e) => setExternalId(e.target.value)} />
        <Input label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.isPending}>Save</Button>
        </div>
      </form>
    </Modal>
  );
}

export function AdAccountsPage() {
  const { agency } = useAuth();
  const queryClient = useQueryClient();
  const clients = useClients();
  const [filter, setFilter] = useState('');
  const accounts = useAdAccounts(filter || undefined);
  const activeClients = (clients.data ?? []).filter((c) => c.status === 'active');
  const connectClientId = filter || activeClients[0]?.id || '';
  const connections = useAdPlatformConnections(filter || undefined);
  const syncRuns = useAdSyncRuns(filter || undefined);
  const [searchParams, setSearchParams] = useSearchParams();
  const [notice, setNotice] = useState<string | null>(null);
  const [connectingPlatform, setConnectingPlatform] = useState<'meta' | 'tiktok' | 'google' | null>(null);
  const [metaAccountId, setMetaAccountId] = useState('');
  const [editing, setEditing] = useState<AdAccountRow | 'new' | null>(null);
  const [removing, setRemoving] = useState<AdAccountRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const role = agency?.membership.role;
  const canManage = role === 'agency_owner' || role === 'agency_admin';
  const names = new Map((clients.data ?? []).map((c) => [c.id, c.name]));
  useEffect(() => {
    const result = searchParams.get('oauth');
    if (!result) return;
    if (result === 'connected') setNotice(`${searchParams.get('platform') ?? 'Advertising'} connection completed. ${searchParams.get('accounts') ?? '0'} account(s) discovered.`);
    else if (result === 'denied') setNotice('The advertising platform authorization was cancelled.');
    else if (result === 'expired') setNotice('The connection request expired. Please try again.');
    else if (result === 'account_selection_required') setNotice(`Meta can see ${searchParams.get('accounts') ?? 'multiple'} ad accounts. Enter the exact account ID below and reconnect. No accounts were assigned automatically.`);
    else setNotice('The advertising platform connection could not be completed. Please try again.');
    const next = new URLSearchParams(searchParams); next.delete('oauth'); next.delete('platform'); next.delete('accounts'); setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const connect = useMutation({
    mutationFn: (platform: 'meta' | 'tiktok' | 'google') => {
      if (platform === 'meta' && metaAccountId.trim() && !/^(act_)?[0-9]{5,30}$/.test(metaAccountId.trim())) throw new Error('Enter a valid numeric Meta ad account ID.');
      setConnectingPlatform(platform);
      return startAdPlatformConnection(connectClientId, platform, metaAccountId);
    },
    onSuccess: (url) => { window.location.assign(url); },
    onError: (e) => { setError(errorMessage(e)); setConnectingPlatform(null); },
  });
  const sync = useMutation({
    mutationFn: () => synchronizeAdPlatform(connectClientId),
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ad-sync-runs'] }),
        queryClient.invalidateQueries({ queryKey: ['ad-platform-connections'] }),
        queryClient.invalidateQueries({ queryKey: ['ad-accounts'] }),
        queryClient.invalidateQueries({ queryKey: ['campaigns'] }),
        queryClient.invalidateQueries({ queryKey: ['campaign-totals'] }),
        queryClient.invalidateQueries({ queryKey: ['dash-totals'] }),
        queryClient.invalidateQueries({ queryKey: ['dash-series'] }),
        queryClient.invalidateQueries({ queryKey: ['dash-platforms'] }),
        queryClient.invalidateQueries({ queryKey: ['dash-clients'] }),
        queryClient.invalidateQueries({ queryKey: ['campaign-metrics'] }),
      ]);
      setNotice(`Sync finished: ${result.summary.campaigns_seen} campaigns and ${result.summary.metrics_written} daily metric rows processed.`);
      if (!result.ok) setError(result.results.map((r) => r.error).filter(Boolean).join(' · ') || 'Some platforms could not be synchronized.');
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const disconnect = useMutation({
    mutationFn: (input: { clientId: string; connectionId: string }) => disconnectAdPlatformConnection(input.clientId, input.connectionId),
    onSuccess: async () => { await Promise.all([queryClient.invalidateQueries({ queryKey: ['ad-platform-connections'] }), queryClient.invalidateQueries({ queryKey: ['ad-accounts'] })]); setNotice('Advertising account disconnected.'); },
    onError: (e) => setError(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteAdAccount(id),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['ad-accounts'] }); setRemoving(null); },
    onError: (e) => setError(errorMessage(e)),
  });

  return (
    <>
      <PageHeader
        title="Connected Ad Accounts"
        description="Manage connected advertising accounts across your client workspaces."
        actions={canManage ? <Button icon="add" onClick={() => setEditing('new')}>Add account</Button> : undefined}
      />
      {notice ? <div role="status" className="mb-4 rounded-lg border border-success/30 bg-success-subtle p-3 text-sm text-ink">{notice}</div> : null}
      <Card className="mb-5 p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-base font-semibold text-ink">Live platform connections</h2><p className="mt-1 text-sm text-muted">Securely connect advertising accounts to import account details and prepare campaign reporting.</p></div>
          <div className="flex items-center gap-2"><StatusPill tone="info">Stage 3</StatusPill><Button icon="sync" disabled={!connectClientId || sync.isPending || (connections.data ?? []).length === 0} loading={sync.isPending} onClick={() => { setError(null); sync.mutate(); }}>Sync now</Button></div>
        </div>
        <div className="mb-4 max-w-sm"><Select label="Client workspace to connect" value={connectClientId} onChange={(e) => setFilter(e.target.value)}><option value="">Choose a client</option>{activeClients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
        <div className="mb-3 max-w-sm"><Input label="Meta ad account ID (optional)" value={metaAccountId} onChange={(e) => setMetaAccountId(e.target.value)} placeholder="e.g. 123456789012345" hint="If your Business Portfolio has multiple client ad accounts, enter the exact account ID to connect only that account. Find it in Meta Ads Manager under Account settings." /></div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {([['meta','Meta Ads','campaign'],['tiktok','TikTok Ads','video_library'],['google','Google Ads','search']] as const).map(([platform,label,icon]) => <Button key={platform} icon={icon} disabled={!connectClientId || connect.isPending} loading={connectingPlatform === platform && connect.isPending} variant="secondary" onClick={() => connect.mutate(platform)}>Connect {label}</Button>)}
        </div>
        {connections.isPending ? <p className="mt-4 text-xs text-muted">Loading connections…</p> : connections.isError ? <p className="mt-4 text-xs text-danger">{errorMessage(connections.error)}</p> : (connections.data ?? []).length > 0 ? <div className="mt-4 border-t border-line pt-3"><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Connected platforms</p><ul className="divide-y divide-line">{(connections.data ?? []).map((connection) => <li key={connection.id} className="flex flex-wrap items-center gap-2 py-3"><div className="min-w-0 flex-1"><p className="text-sm font-medium text-ink">{PLATFORM_LABELS[connection.platform]} · {names.get(connection.client_org_id) ?? 'Client'}</p><p className="text-xs text-muted">{connection.status === 'connected' ? 'Authorization active' : connection.status} · {connection.last_sync_at ? `Last sync ${new Date(connection.last_sync_at).toLocaleString()}` : 'Not synced yet'}</p></div><StatusPill tone={connection.status === 'connected' ? 'success' : 'warning'}>{connection.status}</StatusPill><Button variant="ghost" disabled={disconnect.isPending} onClick={() => disconnect.mutate({ clientId: connection.client_org_id, connectionId: connection.id })}>Disconnect</Button></li>)}</ul></div> : <p className="mt-4 text-xs text-muted">No live platform connections yet. Connect a provider to discover its advertising accounts.</p>}
        {syncRuns.data && syncRuns.data.length > 0 ? <div className="mt-4 border-t border-line pt-3"><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Recent synchronization activity</p><div className="space-y-2">{syncRuns.data.slice(0,5).map((run: any) => <div key={run.id} className="flex flex-wrap items-center gap-2 text-xs"><span className="font-medium text-ink">{PLATFORM_LABELS[run.platform] ?? run.platform}</span><span className="text-muted">{run.trigger_source === 'scheduled' ? 'Automatic' : 'Manual'}</span><StatusPill tone={run.status === 'success' ? 'success' : run.status === 'running' ? 'info' : 'warning'}>{run.status}</StatusPill><span className="text-muted">{run.campaigns_seen} campaigns · {run.metrics_written} metric rows · {new Date(run.started_at).toLocaleString()}</span>{run.error_message ? <span className="basis-full text-danger">{run.error_message}</span> : null}</div>)}</div></div> : null}
      </Card>
      <div className="mb-4 sm:w-72">
        <Select label="Client" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All clients</option>
          {(clients.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </div>
      {error ? <p role="alert" className="mb-3 text-sm text-danger">{error}</p> : null}
      <Card>
        {accounts.isPending ? <div className="space-y-3 p-4"><Skeleton className="h-14" /><Skeleton className="h-14" /></div> : accounts.isError ? (
          <ErrorState message={errorMessage(accounts.error)} onRetry={() => void accounts.refetch()} />
        ) : (accounts.data ?? []).length === 0 ? (
          <EmptyState icon="hub" title="No ad accounts recorded" description={canManage ? 'Add the accounts your clients advertise from.' : undefined} />
        ) : (
          <ul className="divide-y divide-line">
            {(accounts.data ?? []).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-5">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate text-sm font-semibold text-ink">{a.name}</p>
                  <p className="truncate text-xs text-muted">{[names.get(a.client_org_id), PLATFORM_LABELS[a.platform], a.external_account_id].filter(Boolean).join(' · ')}</p>
                </div>
                <StatusPill tone={a.status === 'active' ? 'success' : a.status === 'paused' ? 'warning' : 'neutral'}>{a.status}</StatusPill>
                <StatusPill tone="neutral">{a.connection === 'api' ? 'API synced' : 'Manual record'}</StatusPill>
                {canManage ? (
                  <div className="flex gap-1">
                    <Button variant="ghost" className="!px-2.5" aria-label={`Edit ${a.name}`} onClick={() => setEditing(a)}><Icon name="edit" /></Button>
                    <Button variant="ghost" className="!px-2.5 hover:!text-danger" aria-label={`Delete ${a.name}`} onClick={() => setRemoving(a)}><Icon name="delete" /></Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <AccountModal key={editing === 'new' ? 'new' : editing?.id ?? 'none'} account={editing} clientIds={(clients.data ?? []).filter((c) => c.status === 'active').map((c) => ({ id: c.id, name: c.name }))} onClose={() => setEditing(null)} />
      <Modal open={removing !== null} onClose={() => setRemoving(null)} title="Delete ad account?" footer={<><Button variant="secondary" onClick={() => setRemoving(null)}>Cancel</Button><Button variant="danger" loading={remove.isPending} onClick={() => { setError(null); if (removing) remove.mutate(removing.id); }}>Delete</Button></>}>
        <p className="text-sm text-ink">{removing?.name} will be removed. Campaigns that used it keep their data and are simply unlinked.</p>
      </Modal>
    </>
  );
}
