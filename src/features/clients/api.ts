import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { slugify } from '@/lib/locale';
import type { AssignmentRow, OrganizationRow, OrgStatus, ProfileRow } from '@/types/database';
import { fetchProfiles } from '@/features/team/api';

const NOT_ALLOWED = "You don't have permission to do that.";

export type ClientFields = {
  name: string;
  industry: string;
  website_url: string;
  country_code: string;
  base_currency: string;
  timezone: string;
  status: OrgStatus;
};

const nullIfEmpty = (v: string) => (v.trim() === '' ? null : v.trim());

export function useClients() {
  return useQuery({
    queryKey: ['clients'],
    queryFn: async (): Promise<OrganizationRow[]> => {
      const { data, error } = await supabase.from('organizations').select('*').eq('type', 'client').order('name');
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useClient(id: string | undefined) {
  return useQuery({
    queryKey: ['client', id],
    enabled: Boolean(id),
    queryFn: async (): Promise<OrganizationRow | null> => {
      const { data, error } = await supabase.from('organizations').select('*').eq('id', id as string).eq('type', 'client').maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

/**
 * Creates a client workspace. The id is generated here so we never need INSERT ... RETURNING,
 * and a taken workspace address is retried with a short suffix.
 */
export async function createClientOrg(input: ClientFields): Promise<string> {
  const id = crypto.randomUUID();
  const base = slugify(input.name);
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = attempt === 0 ? base : `${base.slice(0, 34)}-${Math.random().toString(36).slice(2, 6)}`;
    const { error } = await supabase.from('organizations').insert({
      id,
      type: 'client',
      name: input.name.trim(),
      slug,
      industry: nullIfEmpty(input.industry),
      website_url: nullIfEmpty(input.website_url),
      country_code: nullIfEmpty(input.country_code),
      base_currency: input.base_currency,
      timezone: input.timezone,
    });
    if (!error) return id;
    if (error.code !== '23505') throw new Error(error.message);
  }
  throw new Error('Could not create a unique workspace address. Try a slightly different name.');
}

/** Agency staff may change everything; client owners only business details (the database enforces this). */
export async function updateClientOrg(id: string, values: ClientFields, scope: 'agency' | 'client'): Promise<void> {
  const patch: Partial<OrganizationRow> = {
    name: values.name.trim(),
    industry: nullIfEmpty(values.industry),
    website_url: nullIfEmpty(values.website_url),
    country_code: nullIfEmpty(values.country_code),
    timezone: values.timezone,
  };
  if (scope === 'agency') {
    patch.base_currency = values.base_currency;
    patch.status = values.status;
  }
  const { data, error } = await supabase.from('organizations').update(patch).eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export type AssignedUser = { assignment: AssignmentRow; profile: ProfileRow | null };

export function useAssignments(clientId: string) {
  return useQuery({
    queryKey: ['assignments', clientId],
    queryFn: async (): Promise<AssignedUser[]> => {
      const { data, error } = await supabase.from('agency_client_assignments').select('*').eq('client_org_id', clientId).order('created_at');
      if (error) throw new Error(error.message);
      const rows = data ?? [];
      const profiles = await fetchProfiles(rows.map((r) => r.user_id));
      return rows.map((assignment) => ({ assignment, profile: profiles.find((p) => p.id === assignment.user_id) ?? null }));
    },
  });
}

/** Active agency admins and staff who could be assigned to a client. */
export function useAssignableStaff(agencyOrgId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['assignable-staff', agencyOrgId],
    enabled,
    queryFn: async (): Promise<ProfileRow[]> => {
      const { data, error } = await supabase
        .from('organization_memberships')
        .select('user_id')
        .eq('organization_id', agencyOrgId)
        .eq('status', 'active')
        .in('role', ['agency_admin', 'agency_staff']);
      if (error) throw new Error(error.message);
      return fetchProfiles((data ?? []).map((r) => r.user_id));
    },
  });
}

export async function assignUser(clientId: string, userId: string): Promise<void> {
  const { error } = await supabase.from('agency_client_assignments').insert({ client_org_id: clientId, user_id: userId });
  if (error) throw new Error(error.message);
}

export async function unassignUser(assignmentId: string): Promise<void> {
  const { data, error } = await supabase.from('agency_client_assignments').delete().eq('id', assignmentId).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}
