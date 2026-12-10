import { useQuery, type QueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { fetchProfiles } from '@/features/team/api';
import type {
  ActivityVisibility, CustomerRow, Json, LeadActivityRow, LeadActivityType, LeadOverviewRow, LeadSource, LeadStatus, ProfileRow,
} from '@/types/database';

const NOT_ALLOWED = "You don't have permission to do that.";
export const PAGE_SIZE = 25;
export const BOARD_LIMIT = 500;

export interface LeadFilters {
  clientId?: string;
  status?: LeadStatus | '';
  source?: LeadSource | '';
  campaignId?: string;
  /** '' = anyone, 'unassigned', or a user id. */
  assignedTo?: string;
  search?: string;
  followUpDue?: boolean;
}

type Q = ReturnType<typeof baseQuery>;

function baseQuery() {
  return supabase.from('lead_overview').select('*', { count: 'exact' });
}

function applyFilters(q: Q, f: LeadFilters, includeStatus: boolean): Q {
  let out = q;
  if (f.clientId) out = out.eq('client_org_id', f.clientId);
  if (includeStatus && f.status) out = out.eq('status', f.status);
  if (f.source) out = out.eq('source', f.source);
  if (f.campaignId) out = out.eq('campaign_id', f.campaignId);
  if (f.assignedTo === 'unassigned') out = out.is('assigned_to', null);
  else if (f.assignedTo) out = out.eq('assigned_to', f.assignedTo);
  if (f.followUpDue) out = out.lte('follow_up_at', new Date().toISOString()).not('status', 'in', '(won,lost)');
  const s = (f.search ?? '').replace(/[,()*%\\]/g, ' ').trim();
  if (s) out = out.or(`customer_name.ilike.%${s}%,customer_email.ilike.%${s}%,customer_phone.ilike.%${s}%,customer_company.ilike.%${s}%`);
  return out;
}

export function useLeads(filters: LeadFilters, page: number) {
  return useQuery({
    queryKey: ['leads', 'list', filters, page],
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<{ rows: LeadOverviewRow[]; count: number }> => {
      const from = page * PAGE_SIZE;
      const { data, error, count } = await applyFilters(baseQuery(), filters, true)
        .order('created_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      return { rows: data ?? [], count: count ?? 0 };
    },
  });
}

export function useBoardLeads(filters: LeadFilters) {
  return useQuery({
    queryKey: ['leads', 'board', filters],
    queryFn: async (): Promise<{ rows: LeadOverviewRow[]; count: number }> => {
      const { data, error, count } = await applyFilters(baseQuery(), filters, false)
        .order('updated_at', { ascending: false })
        .limit(BOARD_LIMIT);
      if (error) throw new Error(error.message);
      return { rows: data ?? [], count: count ?? 0 };
    },
  });
}

export function useLead(id: string | undefined) {
  return useQuery({
    queryKey: ['leads', 'one', id],
    enabled: Boolean(id),
    queryFn: async (): Promise<LeadOverviewRow | null> => {
      const { data, error } = await supabase.from('lead_overview').select('*').eq('id', id as string).maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export function useCustomer(id: string | undefined) {
  return useQuery({
    queryKey: ['leads', 'customer', id],
    enabled: Boolean(id),
    queryFn: async (): Promise<CustomerRow | null> => {
      const { data, error } = await supabase.from('customers').select('*').eq('id', id as string).maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export function useLeadActivities(leadId: string | undefined) {
  return useQuery({
    queryKey: ['leads', 'activities', leadId],
    enabled: Boolean(leadId),
    queryFn: async (): Promise<LeadActivityRow[]> => {
      const { data, error } = await supabase.from('lead_activities').select('*').eq('lead_id', leadId as string).order('created_at', { ascending: false }).limit(300);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

/** People who can be assigned (the database re-checks eligibility on every assignment). */
export function useAssignees(clientId: string | undefined) {
  return useQuery({
    queryKey: ['leads', 'assignees', clientId],
    enabled: Boolean(clientId),
    queryFn: async (): Promise<ProfileRow[]> => {
      const [members, assigned, owners] = await Promise.all([
        supabase.from('organization_memberships').select('user_id, role, module_permissions').eq('organization_id', clientId as string).eq('status', 'active'),
        supabase.from('agency_client_assignments').select('user_id').eq('client_org_id', clientId as string),
        supabase.from('organization_memberships').select('user_id').eq('role', 'agency_owner').eq('status', 'active'),
      ]);
      if (members.error) throw new Error(members.error.message);
      const ids = new Set<string>();
      for (const m of members.data ?? []) if (m.role === 'client_owner' || m.module_permissions.leads === true) ids.add(m.user_id);
      for (const o of owners.data ?? []) ids.add(o.user_id);
      const assignedIds = (assigned.data ?? []).map((a) => a.user_id);
      if (assignedIds.length > 0) {
        const staff = await supabase.from('organization_memberships').select('user_id, role, module_permissions').in('user_id', assignedIds).in('role', ['agency_admin', 'agency_staff']).eq('status', 'active');
        for (const s of staff.data ?? []) if (s.role === 'agency_admin' || s.module_permissions.leads === true) ids.add(s.user_id);
      }
      return fetchProfiles([...ids]);
    },
  });
}

export function refreshLeadData(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: (q) => {
      const key = String(q.queryKey[0]);
      return key === 'leads' || key.startsWith('dash-');
    },
  });
}

export interface NewLeadInput {
  clientId: string;
  fullName: string;
  email: string;
  phone: string;
  company: string;
  countryCode: string;
  source: LeadSource;
  campaignId: string;
  assignedTo: string;
  followUpAt: string;
  estimatedValue: string;
  note: string;
  tracking: { utm_source: string; utm_medium: string; utm_campaign: string; utm_content: string; utm_term: string; click_id: string; landing_page: string };
}

export async function createLead(i: NewLeadInput): Promise<string> {
  const value = i.estimatedValue.trim() === '' ? null : Number(i.estimatedValue.replace(/,/g, ''));
  if (value !== null && (!Number.isFinite(value) || value < 0)) throw new Error('Estimated value must be a number of 0 or more.');
  const { data, error } = await supabase.rpc('create_lead', {
    p_client: i.clientId,
    p_full_name: i.fullName,
    p_email: i.email || null,
    p_phone: i.phone || null,
    p_company: i.company || null,
    p_country_code: i.countryCode || null,
    p_source: i.source,
    p_campaign_id: i.campaignId || null,
    p_assigned_to: i.assignedTo || null,
    p_follow_up_at: i.followUpAt ? new Date(i.followUpAt).toISOString() : null,
    p_estimated_value: value,
    p_note: i.note || null,
    p_tracking: i.tracking as unknown as Json,
  });
  if (error) throw new Error(error.message);
  return data;
}

export interface LeadPatch {
  status?: LeadStatus;
  lost_reason?: string | null;
  source?: LeadSource;
  campaign_id?: string | null;
  assigned_to?: string | null;
  follow_up_at?: string | null;
  estimated_value?: number | null;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  utm_term?: string | null;
  click_id?: string | null;
  landing_page?: string | null;
}

export async function updateLead(id: string, patch: LeadPatch): Promise<void> {
  const { data, error } = await supabase.from('leads').update(patch).eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export async function updateCustomer(id: string, patch: Partial<Pick<CustomerRow, 'full_name' | 'email' | 'phone' | 'company' | 'country_code' | 'city' | 'notes'>>): Promise<void> {
  const { data, error } = await supabase.from('customers').update(patch).eq('id', id).select('id');
  if (error) throw new Error(error.code === '23505' ? 'Another customer already uses that email address.' : error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}

export async function addActivity(leadId: string, type: LeadActivityType, body: string, visibility: ActivityVisibility): Promise<void> {
  const { error } = await supabase.from('lead_activities').insert({ lead_id: leadId, activity_type: type, body, visibility });
  if (error) throw new Error(error.message);
}

export async function deleteLead(id: string): Promise<void> {
  const { data, error } = await supabase.from('leads').delete().eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED);
}
