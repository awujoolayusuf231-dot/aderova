import { useAuth } from '@/features/auth/useAuth';

/** UI hint only: the database decides who may write (assigned clients, module permissions). */
export function useCampaignRights(): { canWrite: boolean; canDelete: boolean } {
  const { agency } = useAuth();
  if (!agency) return { canWrite: false, canDelete: false };
  const role = agency.membership.role;
  const ownerOrAdmin = role === 'agency_owner' || role === 'agency_admin';
  return { canWrite: ownerOrAdmin || agency.membership.module_permissions.campaigns === true, canDelete: ownerOrAdmin };
}
