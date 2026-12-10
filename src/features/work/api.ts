import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { ApprovalRequestRow, NotificationRow, TaskRow, TaskStatus } from '@/types/database';

export function useTasks(clientId: string | undefined) {
  return useQuery({
    queryKey: ['tasks', clientId],
    enabled: Boolean(clientId),
    queryFn: async (): Promise<TaskRow[]> => {
      const { data, error } = await supabase.from('tasks').select('*').eq('client_org_id', clientId as string).order('due_date', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useApprovals(clientId: string | undefined) {
  return useQuery({
    queryKey: ['approvals', clientId],
    enabled: Boolean(clientId),
    queryFn: async (): Promise<ApprovalRequestRow[]> => {
      const { data, error } = await supabase.from('approval_requests').select('*').eq('client_org_id', clientId as string).order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useMyNotifications() {
  return useQuery({
    queryKey: ['my-notifications'],
    queryFn: async (): Promise<NotificationRow[]> => {
      const { data, error } = await supabase.from('notifications').select('*').eq('in_app_visible', true).order('created_at', { ascending: false }).limit(20);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useCreateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { client_org_id: string; title: string; description: string | null; priority: TaskRow['priority']; due_date: string | null; assigned_to: string | null; created_by: string | null }) => {
      const { error } = await supabase.from('tasks').insert(input);
      if (error) throw new Error(error.message);
    },
    onSuccess: (_, input) => qc.invalidateQueries({ queryKey: ['tasks', input.client_org_id] }),
  });
}

export function useUpdateTaskStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, clientId, status }: { id: string; clientId: string; status: TaskStatus }) => {
      const { error } = await supabase.from('tasks').update({ status, completed_at: status === 'done' ? new Date().toISOString() : null }).eq('id', id);
      if (error) throw new Error(error.message);
      return clientId;
    },
    onSuccess: (clientId) => qc.invalidateQueries({ queryKey: ['tasks', clientId] }),
  });
}

export function useCreateApproval() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { client_org_id: string; title: string; description: string | null; requested_by: string }) => {
      const { error } = await supabase.from('approval_requests').insert(input);
      if (error) throw new Error(error.message);
    },
    onSuccess: (_, input) => qc.invalidateQueries({ queryKey: ['approvals', input.client_org_id] }),
  });
}

export function useReviewApproval() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; clientId: string; status: 'approved' | 'changes_requested'; review_note: string | null; reviewed_by: string }) => {
      const { error } = await supabase.from('approval_requests').update({ status: input.status, review_note: input.review_note, reviewed_by: input.reviewed_by, reviewed_at: new Date().toISOString() }).eq('id', input.id);
      if (error) throw new Error(error.message);
      return input.clientId;
    },
    onSuccess: (clientId) => qc.invalidateQueries({ queryKey: ['approvals', clientId] }),
  });
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['my-notifications'] }),
  });
}
