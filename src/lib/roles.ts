import type { AppRole } from '@/types/database';

export const ROLE_LABELS: Record<AppRole, string> = {
  agency_owner: 'Agency Owner',
  agency_admin: 'Agency Administrator',
  agency_staff: 'Agency Staff',
  client_owner: 'Client Owner',
  client_member: 'Client Member',
};
