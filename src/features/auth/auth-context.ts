import { createContext } from 'react';
import type { User } from '@supabase/supabase-js';
import type { MembershipRow, OrganizationRow, ProfileRow } from '@/types/database';

export type Area = 'agency' | 'client' | 'none';

export interface Access {
  membership: MembershipRow;
  organization: OrganizationRow;
}

export interface AuthContextValue {
  status: 'loading' | 'signed-out' | 'error' | 'ready';
  user: User | null;
  profile: ProfileRow | null;
  area: Area;
  agency: Access | null;
  clientAccess: Access[];
  error: string | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
