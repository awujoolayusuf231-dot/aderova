import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { AppRole, InvitationRow, Json, MembershipRow, ProfileRow } from '@/types/database';

export type Member = { membership: MembershipRow; profile: ProfileRow | null };
export type InvitationItem = Pick<
  InvitationRow,
  'id' | 'organization_id' | 'email' | 'role' | 'module_permissions' | 'status' | 'invited_by' | 'expires_at' | 'created_at'
>;
export type Permissions = { [key: string]: Json | undefined };

const NOT_ALLOWED = "You don't have permission to do that.";

export async function fetchProfiles(ids: string[]): Promise<ProfileRow[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from('profiles').select('*').in('id', ids);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export function useMembers(orgId: string) {
  return useQuery({
    queryKey: ['members', orgId],
    queryFn: async (): Promise<Member[]> => {
      const { data, error } = await supabase
        .from('organization_memberships')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: true });
      if (error) throw new Error(error.message);
      const memberships = data ?? [];
      const profiles = await fetchProfiles(memberships.map((m) => m.user_id));
      return memberships.map((membership) => ({ membership, profile: profiles.find((p) => p.id === membership.user_id) ?? null }));
    },
  });
}

export function usePendingInvitations(orgId: string) {
  return useQuery({
    queryKey: ['invitations', orgId],
    queryFn: async (): Promise<InvitationItem[]> => {
      const { data, error } = await supabase
        .from('invitations')
        .select('id, organization_id, email, role, module_permissions, status, invited_by, expires_at, created_at')
        .eq('organization_id', orgId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as InvitationItem[];
    },
  });
}

export async function updateMembership(
  id: string,
  patch: { role?: AppRole; status?: 'active' | 'suspended'; module_permissions?: Permissions },
): Promise<void> {
  const { data, error } = await supabase.from('organization_memberships').update(patch).eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export async function removeMembership(id: string): Promise<void> {
  const { data, error } = await supabase.from('organization_memberships').delete().eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export async function revokeInvitation(id: string): Promise<void> {
  const { data, error } = await supabase.from('invitations').update({ status: 'revoked' }).eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export interface InviteResult {
  email: string;
  link: string;
  emailed: boolean;
  expiresAt: string;
}

/**
 * Creates the invitation in the database (which returns the secret token once), then asks the
 * Edge Function to email it. If email is not configured, the inviter gets the link to share.
 */
export async function inviteMember(input: { orgId: string; email: string; role: AppRole; permissions: Permissions }): Promise<InviteResult> {
  const { data, error } = await supabase.rpc('create_invitation', {
    p_org: input.orgId,
    p_email: input.email,
    p_role: input.role,
    p_module_permissions: input.permissions,
  });
  if (error) throw new Error(error.message);
  const row = data?.[0];
  if (!row) throw new Error('The invitation could not be created.');

  const link = `${window.location.origin}/accept-invite?token=${row.out_token}`;
  let emailed = false;
  try {
    const res = await supabase.functions.invoke('send-invitation-email', {
      body: { invitation_id: row.out_invitation_id, token: row.out_token },
    });
    emailed = !res.error && (res.data as { sent?: boolean } | null)?.sent === true;
  } catch {
    emailed = false;
  }
  return { email: input.email.trim().toLowerCase(), link, emailed, expiresAt: row.out_expires_at };
}
