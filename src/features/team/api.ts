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

export function useInvitations(orgId: string) {
  return useQuery({
    queryKey: ['invitations', orgId],
    queryFn: async (): Promise<InvitationItem[]> => {
      const { data, error } = await supabase
        .from('invitations')
        .select('id, organization_id, email, role, module_permissions, status, invited_by, expires_at, created_at')
        .eq('organization_id', orgId)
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

export async function updateAccountStatus(userId: string, isActive: boolean): Promise<void> {
  const { data, error } = await supabase.from('profiles').update({ is_active: isActive }).eq('id', userId).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export async function sendPasswordResetEmail(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  });
  if (error) throw new Error(error.message);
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
  accountCreated: boolean | null;
}

interface CreatedInvitationResponse {
  invitation_id: string;
  token: string;
  expires_at: string;
  account_created: boolean;
}

function isCreatedInvitationResponse(value: unknown): value is CreatedInvitationResponse {
  return typeof value === 'object' && value !== null &&
    'invitation_id' in value && typeof value.invitation_id === 'string' &&
    'token' in value && typeof value.token === 'string' &&
    'expires_at' in value && typeof value.expires_at === 'string' &&
    'account_created' in value && typeof value.account_created === 'boolean';
}

async function invitationFunctionError(error: unknown): Promise<Error> {
  if (typeof error === 'object' && error !== null && 'context' in error && error.context instanceof Response) {
    const body: unknown = await error.context.clone().json().catch(() => null);
    if (typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string') {
      return new Error(body.message);
    }
  }
  return error instanceof Error ? error : new Error('The invitation could not be created.');
}

/**
 * Creates a password-backed account and invitation for a new invite. Resends omit the password
 * and reuse the database invitation RPC for an existing account.
 */
export async function inviteMember(input: {
  orgId: string;
  email: string;
  role: AppRole;
  permissions: Permissions;
  fullName?: string;
  initialPassword?: string;
}): Promise<InviteResult> {
  let invitation: { out_invitation_id: string; out_token: string; out_expires_at: string };
  let accountCreated: boolean | null = null;

  if (input.initialPassword !== undefined) {
    const { data, error } = await supabase.functions.invoke('create-user-invitation', {
      body: {
        orgId: input.orgId,
        email: input.email,
        fullName: input.fullName,
        role: input.role,
        permissions: input.permissions,
        initialPassword: input.initialPassword,
      },
    });
    if (error) throw await invitationFunctionError(error);
    if (!isCreatedInvitationResponse(data)) {
      throw new Error('The invitation service returned an invalid response.');
    }
    invitation = {
      out_invitation_id: data.invitation_id,
      out_token: data.token,
      out_expires_at: data.expires_at,
    };
    accountCreated = data.account_created;
  } else {
    const { data, error } = await supabase.rpc('create_invitation', {
      p_org: input.orgId,
      p_email: input.email,
      p_role: input.role,
      p_module_permissions: input.permissions,
    });
    if (error) throw new Error(error.message);
    const row = data?.[0];
    if (!row) throw new Error('The invitation could not be created.');
    invitation = row;
  }

  const link = `${window.location.origin}/accept-invite?token=${invitation.out_token}`;
  let emailed = false;
  try {
    const res = await supabase.functions.invoke('send-invitation-email', {
      body: { invitation_id: invitation.out_invitation_id, token: invitation.out_token },
    });
    emailed = !res.error && (res.data as { sent?: boolean } | null)?.sent === true;
  } catch {
    emailed = false;
  }
  return {
    email: input.email.trim().toLowerCase(),
    link,
    emailed,
    expiresAt: invitation.out_expires_at,
    accountCreated,
  };
}
