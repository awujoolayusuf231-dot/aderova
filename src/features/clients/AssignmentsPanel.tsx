import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { errorMessage } from '@/lib/errors';
import { initials } from '@/lib/utils';
import { assignUser, unassignUser, useAssignableStaff, useAssignments } from './api';

interface AssignmentsPanelProps {
  clientId: string;
  agencyOrgId: string;
  canManage: boolean;
}

/** Which agency admins and staff work on this client. Staff only ever see clients they are assigned to. */
export function AssignmentsPanel({ clientId, agencyOrgId, canManage }: AssignmentsPanelProps) {
  const queryClient = useQueryClient();
  const assigned = useAssignments(clientId);
  const staff = useAssignableStaff(agencyOrgId, canManage);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState<string | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['assignments', clientId] });
  const add = useMutation({
    mutationFn: () => assignUser(clientId, selected),
    onSuccess: () => { setSelected(''); void refresh(); },
    onError: (e) => setError(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => unassignUser(id),
    onSuccess: () => void refresh(),
    onError: (e) => setError(errorMessage(e)),
  });

  const assignedIds = new Set((assigned.data ?? []).map((a) => a.assignment.user_id));
  const available = (staff.data ?? []).filter((p) => !assignedIds.has(p.id));

  return (
    <Card>
      <div className="border-b border-line px-4 py-3 md:px-5">
        <h2 className="text-base font-semibold text-navy">Assigned agency team</h2>
        <p className="text-xs text-muted">The agency administrators and staff who work on this client.</p>
      </div>

      {assigned.isPending ? (
        <div className="space-y-3 p-4"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
      ) : assigned.isError ? (
        <ErrorState message={errorMessage(assigned.error)} onRetry={() => void assigned.refetch()} />
      ) : assigned.data.length === 0 ? (
        <EmptyState icon="badge" title="No one assigned yet" description="Only the agency owner can see this client until you assign someone." />
      ) : (
        <ul className="divide-y divide-line">
          {assigned.data.map(({ assignment, profile }) => {
            const name = profile?.full_name || profile?.email || 'Unknown user';
            return (
              <li key={assignment.id} className="flex items-center gap-3 px-4 py-3 md:px-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cobalt-subtle text-sm font-semibold text-cobalt" aria-hidden="true">{initials(name)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{name}</p>
                  <p className="truncate text-xs text-muted">{profile?.email}</p>
                </div>
                {canManage ? (
                  <Button variant="ghost" className="!px-2.5 hover:!text-danger" aria-label={`Unassign ${name}`} loading={remove.isPending && remove.variables === assignment.id} onClick={() => { setError(null); remove.mutate(assignment.id); }}>
                    <Icon name="person_remove" />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {canManage ? (
        <form
          className="flex flex-col gap-3 border-t border-line p-4 sm:flex-row sm:items-end md:px-5"
          onSubmit={(e) => { e.preventDefault(); setError(null); if (selected) add.mutate(); }}
        >
          <div className="flex-1">
            <Select label="Assign a team member" value={selected} onChange={(e) => setSelected(e.target.value)} disabled={staff.isPending || available.length === 0}>
              <option value="">{available.length === 0 ? 'Everyone is already assigned' : 'Choose a person'}</option>
              {available.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}
            </Select>
          </div>
          <Button type="submit" disabled={!selected} loading={add.isPending}>Assign</Button>
        </form>
      ) : null}
      {error ? <p role="alert" className="px-4 pb-4 text-sm text-danger md:px-5">{error}</p> : null}
    </Card>
  );
}
