import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { OrganizationRow, ProfileRow } from '@/types/database';
import { AuthContext, type Access, type Area, type AuthContextValue } from './auth-context';
import { isOneSignalConfigured, getOneSignal } from '@/features/notifications/onesignal';

interface LoadedAccess {
  profile: ProfileRow | null;
  accesses: Access[];
}

/** Everything is read through Row Level Security: the database decides what this user may see. */
async function loadAccess(userId: string): Promise<LoadedAccess> {
  const [profileRes, membershipRes] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    supabase.from('organization_memberships').select('*').eq('user_id', userId).eq('status', 'active'),
  ]);
  if (profileRes.error) throw new Error(profileRes.error.message);
  if (membershipRes.error) throw new Error(membershipRes.error.message);

  const memberships = membershipRes.data ?? [];
  let organizations: OrganizationRow[] = [];
  if (memberships.length > 0) {
    const orgRes = await supabase
      .from('organizations')
      .select('*')
      .in('id', memberships.map((m) => m.organization_id));
    if (orgRes.error) throw new Error(orgRes.error.message);
    organizations = orgRes.data ?? [];
  }

  // A membership whose organization is not visible (for example a suspended client) grants nothing.
  const accesses: Access[] = [];
  for (const membership of memberships) {
    const organization = organizations.find((o) => o.id === membership.organization_id);
    if (organization) accesses.push({ membership, organization });
  }
  return { profile: profileRes.data ?? null, accesses };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [sessionReady, setSessionReady] = useState(false);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setSessionReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setSessionReady(true);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id ?? null;
  const previousOneSignalUser = useRef<string | null>(null);

  // Keep each signed-in Supabase user linked to the same OneSignal identity across browsers.
  // Email and push subscriptions are only activated when the user has opted in in Settings.
  useEffect(() => {
    if (!isOneSignalConfigured) return;
    let active = true;
    if (!userId) {
      if (previousOneSignalUser.current) {
        void getOneSignal().then((sdk) => sdk.logout()).catch(() => undefined);
        previousOneSignalUser.current = null;
      }
      return () => { active = false; };
    }
    void (async () => {
      try {
        const sdk = await getOneSignal();
        if (!active) return;
        await sdk.login(userId);
        previousOneSignalUser.current = userId;
        const { data: preferences, error } = await supabase
          .from('notification_preferences')
          .select('email_enabled,push_enabled')
          .eq('user_id', userId);
        if (error || !active) return;
        const emailEnabled = (preferences ?? []).some((item) => item.email_enabled);
        const pushEnabled = (preferences ?? []).some((item) => item.push_enabled);
        const email = session?.user.email;
        if (email) {
          if (emailEnabled && session?.user.email_confirmed_at) await sdk.User.addEmail(email);
          else await sdk.User.removeEmail(email);
        }
        if (pushEnabled && sdk.Notifications.permission) await sdk.User.PushSubscription.optIn();
        else if (!pushEnabled) await sdk.User.PushSubscription.optOut();
      } catch (error) {
        console.warn('OneSignal identity sync unavailable:', error);
      }
    })();
    return () => { active = false; };
  }, [userId, session?.user.email]);
  const access = useQuery({
    queryKey: ['access', userId],
    queryFn: () => loadAccess(userId as string),
    enabled: userId !== null,
  });
  const { data: accessData, refetch } = access;

  // First sign-in of the configured owner mailbox: ask the server to grant the owner seat.
  // The database decides (confirmed email + configured address + no existing owner); errors are expected for everyone else.
  const attemptedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || !accessData || accessData.accesses.length > 0 || attemptedFor.current === userId) return;
    attemptedFor.current = userId;
    void supabase.rpc('bootstrap_agency_owner').then(({ data, error }) => {
      if (!error && (data === 'claimed' || data === 'already_owner')) void refetch();
    });
  }, [userId, accessData, refetch]);

  const refresh = useCallback(async () => {
    await refetch();
  }, [refetch]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(() => {
    const accesses = accessData?.accesses ?? [];
    const agency = accesses.find((a) => a.organization.type === 'agency') ?? null;
    const clientAccess = accesses.filter((a) => a.organization.type === 'client');
    const area: Area = agency ? 'agency' : clientAccess.length > 0 ? 'client' : 'none';

    let status: AuthContextValue['status'] = 'ready';
    if (!sessionReady) status = 'loading';
    else if (!session) status = 'signed-out';
    else if (access.isError) status = 'error';
    else if (access.isPending) status = 'loading';

    return {
      status,
      user: session?.user ?? null,
      profile: accessData?.profile ?? null,
      area,
      agency,
      clientAccess,
      error: access.error ? access.error.message : null,
      refresh,
      signOut,
    };
  }, [accessData, access.isError, access.isPending, access.error, session, sessionReady, refresh, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
