import { useState } from 'react';
import { useOutletContext } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { useClients } from '@/features/clients/api';
import { useAuth } from '@/features/auth/useAuth';
import type { PortalContext } from '@/app/portal-context';
import { supabase } from '@/lib/supabase';

type StoredAsset = { id: string; name: string; created_at: string; metadata: { size?: number; mimetype?: string } | null };
const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED = new Set(['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','image/jpeg','image/png','image/webp','image/gif','text/plain','text/csv','application/zip']);
const safeName = (name: string) => name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(-120) || 'file';
const sizeLabel = (bytes?: number) => !bytes ? '—' : bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export function AssetsPage({ mode }: { mode: 'agency' | 'portal' }) {
  const { agency } = useAuth();
  const outlet = useOutletContext<PortalContext | undefined>();
  const canDelete = mode === 'agency' ? ['agency_owner', 'agency_admin'].includes(agency?.membership.role ?? '') : outlet?.access.membership.role === 'client_owner';
  const clients = useClients();
  const [selectedClient, setSelectedClient] = useState('');
  const clientId = mode === 'portal' ? outlet?.access.organization.id : selectedClient || clients.data?.[0]?.id;
  const clientName = mode === 'portal' ? outlet?.access.organization.name : clients.data?.find((c) => c.id === clientId)?.name;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const queryClient = useQueryClient();
  const assets = useQuery({
    queryKey: ['client-assets', clientId],
    enabled: Boolean(clientId),
    queryFn: async (): Promise<StoredAsset[]> => {
      const { data, error: listError } = await supabase.storage.from('client-assets').list(clientId as string, { limit: 100, sortBy: { column: 'created_at', order: 'desc' } });
      if (listError) throw new Error(listError.message);
      return (data ?? []).filter((item) => item.id && item.name).map((item) => ({ id: item.id as string, name: item.name, created_at: item.created_at ?? '', metadata: item.metadata as StoredAsset['metadata'] }));
    },
  });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (!clientId) throw new Error('Choose a client workspace first.');
      if (file.size > MAX_BYTES) throw new Error('Files must be 25 MB or smaller.');
      if (!ALLOWED.has(file.type)) throw new Error('This file type is not supported. Upload PDF, Office documents, images, text, CSV or ZIP files.');
      const path = `${clientId}/${crypto.randomUUID()}-${safeName(file.name)}`;
      const { error: uploadError } = await supabase.storage.from('client-assets').upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw new Error(uploadError.message);
    },
    onSuccess: async () => { setNotice('File uploaded.'); setError(''); await queryClient.invalidateQueries({ queryKey: ['client-assets', clientId] }); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Upload failed.'),
  });
  const remove = useMutation({
    mutationFn: async (name: string) => {
      const { error: removeError } = await supabase.storage.from('client-assets').remove([`${clientId}/${name}`]);
      if (removeError) throw new Error(removeError.message);
    },
    onSuccess: async () => { setNotice('File deleted.'); await queryClient.invalidateQueries({ queryKey: ['client-assets', clientId] }); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Delete failed.'),
  });

  async function download(name: string) {
    setError('');
    const { data, error: signedError } = await supabase.storage.from('client-assets').createSignedUrl(`${clientId}/${name}`, 60);
    if (signedError) { setError(signedError.message); return; }
    if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  return (
    <>
      <PageHeader title="Assets & Files" description="Share campaign creative, reports, briefs and documents securely inside each client workspace." />
      {mode === 'agency' ? <div className="mb-4 max-w-sm"><Select label="Client workspace" value={clientId ?? ''} onChange={(e) => setSelectedClient(e.target.value)}>{(clients.data ?? []).map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</Select></div> : null}
      {!clientId ? <Card><EmptyState icon="folder_open" title="No client workspace available" description="Create or assign a client workspace before sharing files." /></Card> : <>
        <Card className="mb-4 p-5"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-semibold text-navy">{clientName ?? 'Workspace'} files</h2><p className="mt-1 text-sm text-muted">Private storage · 25 MB maximum per file · 100 files shown</p></div><label className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg bg-cobalt px-4 text-sm font-semibold text-white hover:bg-cobalt-hover">{upload.isPending ? 'Uploading…' : 'Upload file'}<input type="file" className="sr-only" disabled={upload.isPending} onChange={(e) => { const file = e.target.files?.[0]; if (file) upload.mutate(file); e.currentTarget.value = ''; }} /></label></div>{error ? <p role="alert" className="mt-3 rounded-lg bg-danger-subtle px-3 py-2 text-sm text-danger">{error}</p> : null}{notice ? <p role="status" className="mt-3 rounded-lg bg-success-subtle px-3 py-2 text-sm text-success">{notice}</p> : null}</Card>
        <Card className="overflow-hidden">{assets.isLoading ? <p className="p-8 text-center text-sm text-muted">Loading files…</p> : assets.isError ? <ErrorState message={assets.error.message} onRetry={() => void assets.refetch()} /> : assets.data?.length ? <div className="divide-y divide-line">{assets.data.map((asset) => <div key={asset.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex min-w-0 items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cloud text-muted"><span className="material-symbols-rounded">{asset.metadata?.mimetype?.startsWith('image/') ? 'image' : 'description'}</span></span><div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">{asset.name}</p><p className="text-xs text-muted">{sizeLabel(asset.metadata?.size)}{asset.created_at ? ` · ${new Date(asset.created_at).toLocaleDateString()}` : ''}</p></div></div><div className="flex gap-2"><Button size="md" variant="secondary" onClick={() => void download(asset.name)}>Download</Button>{canDelete ? <Button size="md" variant="ghost" onClick={() => { if (window.confirm(`Delete ${asset.name}?`)) remove.mutate(asset.name); }} loading={remove.isPending}>Delete</Button> : null}</div></div>)}</div> : <EmptyState icon="folder_open" title="No files yet" description="Upload a file to share it with authorized people in this workspace." />}</Card>
      </>}
    </>
  );
}
