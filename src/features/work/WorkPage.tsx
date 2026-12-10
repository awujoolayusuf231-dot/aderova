import { useMemo, useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/features/auth/useAuth';
import { useClients } from '@/features/clients/api';
import type { PortalContext } from '@/app/portal-context';
import type { TaskPriority, TaskStatus } from '@/types/database';
import {
  useApprovals, useCreateApproval, useCreateTask, useMarkNotificationRead, useMyNotifications,
  useReviewApproval, useTasks, useUpdateTaskStatus,
} from './api';

const taskStatusLabel: Record<TaskStatus, string> = { todo: 'To do', in_progress: 'In progress', blocked: 'Blocked', done: 'Done' };
const priorityTone: Record<TaskPriority, 'neutral' | 'info' | 'warning' | 'danger'> = { low: 'neutral', normal: 'info', high: 'warning', urgent: 'danger' };
const statusTone = (status: TaskStatus) => status === 'done' ? 'success' : status === 'blocked' ? 'danger' : status === 'in_progress' ? 'info' : 'neutral';

export function WorkPage({ mode }: { mode: 'agency' | 'portal' }) {
  const { user } = useAuth();
  const outletContext = useOutletContext<PortalContext | undefined>();
  const portal = mode === 'portal' ? outletContext ?? null : null;
  const clients = useClients();
  const [selectedClient, setSelectedClient] = useState('');
  const clientId = mode === 'portal' ? portal?.access.organization.id : selectedClient || clients.data?.[0]?.id;
  const clientName = mode === 'portal' ? portal?.access.organization.name : clients.data?.find((c) => c.id === clientId)?.name;
  const tasks = useTasks(clientId);
  const approvals = useApprovals(clientId);
  const notifications = useMyNotifications();
  const createTask = useCreateTask();
  const updateTask = useUpdateTaskStatus();
  const createApproval = useCreateApproval();
  const reviewApproval = useReviewApproval();
  const markRead = useMarkNotificationRead();
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('normal');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [approvalTitle, setApprovalTitle] = useState('');
  const [approvalDescription, setApprovalDescription] = useState('');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<'tasks' | 'approvals' | 'notifications'>('tasks');
  const [error, setError] = useState('');

  const pendingApprovals = useMemo(() => (approvals.data ?? []).filter((item) => item.status === 'pending').length, [approvals.data]);
  const isClient = mode === 'portal';

  async function onCreateTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!clientId || !taskTitle.trim()) return;
    setError('');
    try {
      await createTask.mutateAsync({ client_org_id: clientId, title: taskTitle.trim(), description: taskDescription.trim() || null, priority: taskPriority, due_date: taskDueDate || null, assigned_to: user?.id ?? null, created_by: user?.id ?? null });
      setTaskTitle(''); setTaskDescription(''); setTaskDueDate(''); setTaskPriority('normal');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create task.'); }
  }

  async function onCreateApproval(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!clientId || !approvalTitle.trim() || !user?.id) return;
    setError('');
    try {
      await createApproval.mutateAsync({ client_org_id: clientId, title: approvalTitle.trim(), description: approvalDescription.trim() || null, requested_by: user.id });
      setApprovalTitle(''); setApprovalDescription('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not submit approval request.'); }
  }

  async function onReview(id: string, status: 'approved' | 'changes_requested') {
    if (!clientId || !user?.id) return;
    setError('');
    try { await reviewApproval.mutateAsync({ id, clientId, status, review_note: reviewNotes[id]?.trim() || null, reviewed_by: user.id }); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not update approval.'); }
  }

  if (mode === 'agency' && clients.isLoading) return <div className="p-8 text-sm text-muted">Loading client workspaces…</div>;
  if (mode === 'agency' && clients.isError) return <ErrorState message={clients.error.message} onRetry={() => void clients.refetch()} />;

  return (
    <>
      <PageHeader title="Tasks & Approvals" description="Keep delivery work visible and get client decisions recorded in one place." />
      {mode === 'agency' ? (
        <div className="mb-4 max-w-sm"><Select label="Client workspace" value={clientId ?? ''} onChange={(e) => setSelectedClient(e.target.value)}>
          {(clients.data ?? []).map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
        </Select></div>
      ) : null}
      {!clientId ? <Card><EmptyState icon="workspaces" title="No client workspace available" description="Create or assign a client workspace before managing tasks." /></Card> : (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            <Button variant={tab === 'tasks' ? 'primary' : 'secondary'} onClick={() => setTab('tasks')}>Tasks</Button>
            <Button variant={tab === 'approvals' ? 'primary' : 'secondary'} onClick={() => setTab('approvals')}>Approvals {pendingApprovals > 0 ? `(${pendingApprovals})` : ''}</Button>
            <Button variant={tab === 'notifications' ? 'primary' : 'secondary'} onClick={() => setTab('notifications')}>Notifications</Button>
          </div>
          {error ? <div role="alert" className="mb-4 rounded-lg border border-danger/30 bg-danger-subtle px-4 py-3 text-sm text-danger">{error}</div> : null}
          {tab === 'tasks' ? (
            <div className="grid gap-4 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.5fr)]">
              <Card className="p-5">
                <h2 className="mb-4 text-base font-semibold text-navy">Create a task</h2>
                <form className="space-y-4" onSubmit={(e) => void onCreateTask(e)}>
                  <Input label="Task title" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} required minLength={2} maxLength={180} placeholder="e.g. Prepare campaign landing page" />
                  <div><label className="mb-1.5 block text-sm font-medium text-ink">Description</label><textarea value={taskDescription} onChange={(e) => setTaskDescription(e.target.value)} maxLength={4000} rows={3} className="w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-sm outline-none focus:border-cobalt" placeholder="Add context or delivery requirements…" /></div>
                  <Select label="Priority" value={taskPriority} onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}>
                    <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
                  </Select>
                  <Input label="Due date" type="date" value={taskDueDate} onChange={(e) => setTaskDueDate(e.target.value)} />
                  <p className="text-xs text-muted">This task will be assigned to your current account. Team assignment can be managed once the team directory is connected.</p>
                  <Button type="submit" loading={createTask.isPending} disabled={!taskTitle.trim()}>Create task</Button>
                </form>
              </Card>
              <Card className="p-5">
                <div className="mb-4 flex items-center justify-between"><div><h2 className="text-base font-semibold text-navy">{clientName ?? 'Workspace'} tasks</h2><p className="text-xs text-muted">{tasks.data?.length ?? 0} tasks</p></div><Button variant="ghost" icon="refresh" onClick={() => void tasks.refetch()}>Refresh</Button></div>
                {tasks.isLoading ? <p className="py-8 text-center text-sm text-muted">Loading tasks…</p> : tasks.isError ? <ErrorState message={tasks.error.message} onRetry={() => void tasks.refetch()} /> : tasks.data?.length ? (
                  <div className="divide-y divide-line">{tasks.data.map((task) => (
                    <div key={task.id} className="py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold text-ink">{task.title}</p>{task.description ? <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{task.description}</p> : null}<div className="mt-2 flex flex-wrap items-center gap-2"><StatusPill tone={priorityTone[task.priority]}>{task.priority}</StatusPill>{task.due_date ? <span className="text-xs text-muted">Due {new Date(`${task.due_date}T00:00:00`).toLocaleDateString()}</span> : null}</div></div><StatusPill tone={statusTone(task.status)}>{taskStatusLabel[task.status]}</StatusPill></div>
                      <div className="mt-3 flex flex-wrap gap-2">{(['todo', 'in_progress', 'blocked', 'done'] as TaskStatus[]).filter((s) => s !== task.status).map((status) => <Button key={status} size="md" variant="secondary" onClick={() => updateTask.mutate({ id: task.id, clientId, status })} loading={updateTask.isPending}>{`Move to ${taskStatusLabel[status]}`}</Button>)}</div>
                    </div>
                  ))}</div>
                ) : <EmptyState icon="task_alt" title="No tasks yet" description="Create the first task for this workspace." />}
              </Card>
            </div>
          ) : tab === 'approvals' ? (
            <div className="grid gap-4 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.5fr)]">
              {!isClient ? <Card className="p-5"><h2 className="mb-4 text-base font-semibold text-navy">Request an approval</h2><form className="space-y-4" onSubmit={(e) => void onCreateApproval(e)}><Input label="What needs approval?" value={approvalTitle} onChange={(e) => setApprovalTitle(e.target.value)} required minLength={2} maxLength={180} placeholder="e.g. Approve the new campaign creative" /><div><label className="mb-1.5 block text-sm font-medium text-ink">Details</label><textarea value={approvalDescription} onChange={(e) => setApprovalDescription(e.target.value)} maxLength={4000} rows={4} className="w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-sm outline-none focus:border-cobalt" placeholder="Add the review link, context or decision needed…" /></div><Button type="submit" loading={createApproval.isPending} disabled={!approvalTitle.trim()}>Submit request</Button></form></Card> : <Card className="p-5"><EmptyState icon="fact_check" title="Review requests from your agency" description="Your agency will send approval requests here. You can approve them or request changes." /></Card>}
              <Card className="p-5"><h2 className="mb-4 text-base font-semibold text-navy">Approval history</h2>{approvals.isLoading ? <p className="py-8 text-center text-sm text-muted">Loading approvals…</p> : approvals.isError ? <ErrorState message={approvals.error.message} onRetry={() => void approvals.refetch()} /> : approvals.data?.length ? <div className="divide-y divide-line">{approvals.data.map((item) => <div key={item.id} className="py-4 first:pt-0 last:pb-0"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold text-ink">{item.title}</p>{item.description ? <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{item.description}</p> : null}</div><StatusPill tone={item.status === 'approved' ? 'success' : item.status === 'changes_requested' ? 'warning' : 'info'}>{item.status === 'changes_requested' ? 'Changes requested' : item.status}</StatusPill></div>{item.review_note ? <p className="mt-2 rounded-lg bg-cloud px-3 py-2 text-sm text-muted">{item.review_note}</p> : null}{isClient && item.status === 'pending' && item.requested_by !== user?.id ? <div className="mt-3 space-y-2"><textarea value={reviewNotes[item.id] ?? ''} onChange={(e) => setReviewNotes((v) => ({ ...v, [item.id]: e.target.value }))} rows={2} maxLength={2000} className="w-full rounded-lg border border-line-strong px-3 py-2 text-sm" placeholder="Optional note for the agency" /><div className="flex gap-2"><Button size="md" onClick={() => void onReview(item.id, 'approved')} loading={reviewApproval.isPending}>Approve</Button><Button size="md" variant="secondary" onClick={() => void onReview(item.id, 'changes_requested')} loading={reviewApproval.isPending}>Request changes</Button></div></div> : null}</div>)}</div> : <EmptyState icon="fact_check" title="No approval requests" description="Requests and decisions will appear here." />}</Card>
            </div>
          ) : (
            <Card className="p-5"><div className="mb-4 flex items-center justify-between"><h2 className="text-base font-semibold text-navy">Your notifications</h2><Button variant="ghost" icon="refresh" onClick={() => void notifications.refetch()}>Refresh</Button></div>{notifications.isLoading ? <p className="py-8 text-center text-sm text-muted">Loading notifications…</p> : notifications.isError ? <ErrorState message={notifications.error.message} onRetry={() => void notifications.refetch()} /> : notifications.data?.length ? <div className="divide-y divide-line">{notifications.data.map((notice) => <div key={notice.id} className="flex items-start justify-between gap-3 py-3 first:pt-0"><div className="min-w-0"><div className="flex items-center gap-2"><p className="font-semibold text-ink">{notice.title}</p>{!notice.read_at ? <span className="h-2 w-2 rounded-full bg-cobalt" /> : null}</div>{notice.body ? <p className="mt-1 text-sm text-muted">{notice.body}</p> : null}<p className="mt-1 text-xs text-muted">{new Date(notice.created_at).toLocaleString()}</p></div>{!notice.read_at ? <Button size="md" variant="secondary" onClick={() => markRead.mutate(notice.id)}>Mark read</Button> : <StatusPill>Read</StatusPill>}</div>)}</div> : <EmptyState icon="notifications" title="You're all caught up" description="Task assignments and approval requests will show here." />}</Card>
          )}
        </>
      )}
    </>
  );
}
