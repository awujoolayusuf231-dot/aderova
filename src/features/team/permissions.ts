import type { Json, MembershipRow } from '@/types/database';

export const PERMISSION_MODULES = [
  { key: 'campaigns', label: 'Campaigns', description: 'Campaign records and metrics' },
  { key: 'leads', label: 'Leads', description: 'Lead pipeline and activities' },
  { key: 'sales', label: 'Sales & Orders', description: 'Orders, products and costs' },
  { key: 'analytics', label: 'Website Analytics', description: 'Traffic and attribution' },
  { key: 'reports', label: 'Reports', description: 'Reports and exports' },
  { key: 'tasks', label: 'Tasks & Approvals', description: 'Tasks and sign-offs' },
  { key: 'assets', label: 'Assets & Files', description: 'Shared files' },
  { key: 'settings', label: 'Settings', description: 'Business settings' },
] as const;

export type PermissionSet = Record<string, boolean>;

export const DEFAULT_MEMBER_PERMISSIONS: PermissionSet = {
  campaigns: true, leads: true, sales: true, analytics: true, reports: true, tasks: true, assets: true, settings: false,
};

export function toPermissionSet(perms: MembershipRow['module_permissions']): PermissionSet {
  const out: PermissionSet = {};
  for (const m of PERMISSION_MODULES) out[m.key] = perms[m.key] === true;
  return out;
}

export function fromPermissionSet(set: PermissionSet): { [key: string]: Json | undefined } {
  const out: { [key: string]: Json | undefined } = {};
  for (const m of PERMISSION_MODULES) out[m.key] = set[m.key] === true;
  return out;
}
