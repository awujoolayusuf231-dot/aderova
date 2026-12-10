import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { supabase } from '@/lib/supabase';
import { fetchProfiles } from '@/features/team/api';
import type { AuditLogRow, ProfileRow } from '@/types/database';

export function AuditLogPage() {
  const [search, setSearch] = useState('');
  const [entity, setEntity] = useState('all');
  const logs = useQuery({
    queryKey: ['audit-logs'],
    queryFn: async () => {
      const { data, error } = await supabase.from('audit_logs').select('*').order('occurred_at', { ascending: false }).limit(200);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as AuditLogRow[];
      const profiles = await fetchProfiles([...new Set(rows.map((r) => r.actor_id).filter((id): id is string => Boolean(id)))]);
      return { rows, profiles };
    },
  });
  const visible = useMemo(() => {
    const rows = logs.data?.rows ?? [];
    const q = search.trim().toLowerCase();
    return rows.filter((row) => (entity === 'all' || row.entity_type === entity) && (!q || `${row.action} ${row.entity_type} ${row.entity_id ?? ''} ${row.organization_id ?? ''}`.toLowerCase().includes(q)));
  }, [logs.data, search, entity]);
  const profileMap = new Map<string, ProfileRow>((logs.data?.profiles ?? []).map((p) => [p.id, p]));
  const entities = [...new Set((logs.data?.rows ?? []).map((r) => r.entity_type))].sort();

  return (
    <>
      <PageHeader title="Audit Log" description="A read-only history of important changes across the agency and client workspaces." />
      <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-[minmax(220px,1fr)_220px]"><Input label="Search events" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Action, record or workspace ID" /><Select label="Record type" value={entity} onChange={(e) => setEntity(e.target.value)}><option value="all">All record types</option>{entities.map((name) => <option key={name} value={name}>{name}</option>)}</Select></Card>
      <Card className="overflow-hidden">
        {logs.isLoading ? <p className="p-8 text-center text-sm text-muted">Loading audit history…</p> : logs.isError ? <ErrorState message={logs.error.message} onRetry={() => void logs.refetch()} /> : visible.length ? (
          <div className="divide-y divide-line">{visible.map((row) => {
            const actor = row.actor_id ? profileMap.get(row.actor_id) : null;
            return <article key={row.id} className="grid gap-2 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-ink">{row.action.replaceAll('_', ' ')}</span><span className="rounded-full bg-cloud px-2 py-0.5 text-xs text-muted">{row.entity_type}</span></div><p className="mt-1 text-sm text-muted">{actor?.full_name || actor?.email || 'System'}{row.entity_id ? ` · Record ${row.entity_id.slice(0, 8)}` : ''}</p>{row.changes && typeof row.changes === 'object' ? <p className="mt-1 text-xs text-muted">Changed fields: {Array.isArray((row.changes as Record<string, unknown>).fields_changed) ? ((row.changes as Record<string, unknown>).fields_changed as string[]).join(', ') : 'Details recorded'}</p> : null}</div><time className="text-xs text-muted sm:text-right">{new Date(row.occurred_at).toLocaleString()}</time></article>;
          })}</div>
        ) : <EmptyState icon="history" title="No matching audit events" description="New changes will appear here as users work in the CRM." />}
      </Card>
      <p className="mt-3 text-xs text-muted">Showing up to the 200 most recent events. Audit records are read-only and cannot be edited from the CRM.</p>
    </>
  );
}
