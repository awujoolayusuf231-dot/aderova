import type { AppRole, Json } from '@/types/database';

export type ModuleKey = 'overview' | 'campaigns' | 'leads' | 'sales' | 'analytics' | 'reports' | 'tasks' | 'assets' | 'settings';

export interface NavItem {
  id: string;
  label: string;
  /** Shorter label for the mobile bottom bar. */
  short?: string;
  /** Path relative to the shell base; '' is the overview. */
  path: string;
  icon: string;
  /** Module permission required for staff and client members. */
  module?: ModuleKey;
  /** Restrict to specific roles. */
  roles?: AppRole[];
  /** Shown in the mobile bottom bar (everything else lives under "More"). */
  primary?: boolean;
}

const OWNER_ADMIN: AppRole[] = ['agency_owner', 'agency_admin'];

export const agencyNav: NavItem[] = [
  { id: 'overview', label: 'Overview', short: 'Dashboard', path: '', icon: 'dashboard', primary: true },
  { id: 'clients', label: 'Clients', path: 'clients', icon: 'groups', primary: true },
  { id: 'campaigns', label: 'Campaigns', path: 'campaigns', icon: 'campaign', module: 'campaigns', primary: true },
  { id: 'ad-accounts', label: 'Connected Ad Accounts', short: 'Ad Accounts', path: 'ad-accounts', icon: 'hub', roles: OWNER_ADMIN },
  { id: 'leads', label: 'Leads', short: 'CRM', path: 'leads', icon: 'contacts', module: 'leads', primary: true },
  { id: 'sales', label: 'Sales & Orders', short: 'Sales', path: 'sales', icon: 'receipt_long', module: 'sales' },
  { id: 'analytics', label: 'Website Analytics', short: 'Analytics', path: 'analytics', icon: 'insights', module: 'analytics', primary: true },
  { id: 'products', label: 'Products & Costs', short: 'Products', path: 'products', icon: 'inventory_2', module: 'sales' },
  { id: 'reports', label: 'Reports', path: 'reports', icon: 'description', module: 'reports' },
  { id: 'tasks', label: 'Tasks & Approvals', short: 'Tasks', path: 'tasks', icon: 'task_alt', module: 'tasks' },
  { id: 'assets', label: 'Assets & Files', short: 'Assets', path: 'assets', icon: 'folder_open', module: 'assets' },
  { id: 'team', label: 'Team & Roles', short: 'Team', path: 'team', icon: 'badge', roles: OWNER_ADMIN },
  { id: 'audit-log', label: 'Audit Log', short: 'Audit', path: 'audit-log', icon: 'history', roles: ['agency_owner'] },
  { id: 'settings', label: 'Settings', path: 'settings', icon: 'settings', roles: OWNER_ADMIN },
];

export const portalNav: NavItem[] = [
  { id: 'overview', label: 'Overview', path: '', icon: 'dashboard', primary: true },
  { id: 'campaigns', label: 'Campaigns', path: 'campaigns', icon: 'campaign', module: 'campaigns', primary: true },
  { id: 'leads', label: 'Leads', path: 'leads', icon: 'contacts', module: 'leads', primary: true },
  { id: 'sales', label: 'Sales & Orders', short: 'Sales', path: 'sales', icon: 'receipt_long', module: 'sales' },
  { id: 'analytics', label: 'Website Analytics', short: 'Analytics', path: 'analytics', icon: 'insights', module: 'analytics', primary: true },
  { id: 'reports', label: 'Reports', path: 'reports', icon: 'description', module: 'reports' },
  { id: 'tasks', label: 'Tasks & Approvals', short: 'Tasks', path: 'tasks', icon: 'task_alt', module: 'tasks' },
  { id: 'assets', label: 'Assets & Files', short: 'Assets', path: 'assets', icon: 'folder_open', module: 'assets' },
  { id: 'settings', label: 'Business Settings', short: 'Settings', path: 'settings', icon: 'tune', module: 'settings' },
];

/**
 * UI visibility only. The database enforces the same rules with RLS
 * (private.can_access_module); hiding a link is never the security boundary.
 */
export function isNavVisible(item: NavItem, role: AppRole, permissions: { [key: string]: Json | undefined }): boolean {
  if (item.roles && !item.roles.includes(role)) return false;
  if (!item.module) return true;
  if (role === 'agency_owner' || role === 'agency_admin' || role === 'client_owner') return true;
  return permissions[item.module] === true;
}
