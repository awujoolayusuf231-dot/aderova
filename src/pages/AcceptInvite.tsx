import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { StatusScreen } from '@/components/layout/StatusScreen';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { useAuth } from '@/features/auth/useAuth';
import { errorMessage } from '@/lib/errors';
import { ROLE_LABELS } from '@/lib/roles';
import { supabase } from '@/lib/supabase';
import type { AppRole } from '@/types/database';

interface InvitePreview {
  organization_name: string;
  organization_type: 'agency' | 'client';
  role: AppRole;
  email: string;
  expires_at: string;
}

function isPreview(value: unknown): value is InvitePreview {
  return typeof value === 'object' && value !== null && 'organization_name' in value && 'email' in value && 'role' in value;
}

export function AcceptInvite() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const auth = useAuth();
  const [linkSent, setLinkSent] = useState(false);
  const [useEmailLink, setUseEmailLink] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const preview = useQuery({
    queryKey: ['invite-preview', token],
    enabled: token.length > 0,
    retry: false,
    queryFn: async (): Promise<InvitePreview | null> => {
      const { data, error: rpcError } = await supabase.rpc('invitation_preview', { p_token: token });
      if (rpcError) throw new Error(rpcError.message);
      return isPreview(data) ? data : null;
    },
  });

  const accept = useMutation({
    mutationFn: async () => {
      const { error: rpcError } = await supabase.rpc('accept_invitation', { p_token: token });
      if (rpcError) throw new Error(rpcError.message);
    },
    onSuccess: async () => {
      await auth.refresh();
      navigate('/', { replace: true });
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const sendLink = useMutation({
    mutationFn: async (email: string) => {
      const { error: otpError } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.href } });
      if (otpError) throw new Error(otpError.message);
    },
    onSuccess: () => setLinkSent(true),
    onError: () => setError('We could not send the sign-in link. Please try again in a moment.'),
  });

  const signIn = useMutation({
    mutationFn: async ({ email, password: submittedPassword }: { email: string; password: string }) => {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password: submittedPassword });
      if (signInError) throw new Error('The email or password is incorrect.');
    },
    onSuccess: () => setPassword(''),
    onError: (e) => setError(errorMessage(e)),
  });

  const invalid = (
    <StatusScreen>
      <EmptyState
        icon="link_off"
        title="This invitation can't be used"
        description="The link may have expired, been used already, or been replaced by a newer one. Ask your Aderova Digital contact for a new invitation."
        action={<LinkButton to="/" variant="secondary">Go to Aderova Pulse</LinkButton>}
      />
    </StatusScreen>
  );

  if (!token) return invalid;
  if (preview.isPending || auth.status === 'loading') return <FullPageSpinner />;
  if (preview.isError) {
    return (
      <StatusScreen>
        <ErrorState message={errorMessage(preview.error)} onRetry={() => void preview.refetch()} />
      </StatusScreen>
    );
  }
  if (!preview.data) return invalid;

  const inv = preview.data;
  const signedInEmail = auth.user?.email?.toLowerCase() ?? null;
  const matches = signedInEmail === inv.email.toLowerCase();

  return (
    <StatusScreen>
      <div className="p-6">
        <h1 className="text-xl font-bold text-navy">Join {inv.organization_name}</h1>
        <p className="mt-2 text-sm text-muted">
          You've been invited as <span className="font-medium text-ink">{ROLE_LABELS[inv.role]}</span>. This invitation is for{' '}
          <span className="font-medium text-ink">{inv.email}</span>.
        </p>

        <div className="mt-6">
          {auth.status === 'ready' && auth.user ? (
            matches ? (
              <>
                <Button size="lg" className="w-full" loading={accept.isPending} onClick={() => { setError(null); accept.mutate(); }}>
                  Accept invitation
                </Button>
              </>
            ) : (
              <div className="space-y-3">
                <p role="alert" className="rounded-lg bg-warning-subtle p-3 text-sm text-ink">
                  You're signed in as {auth.user.email}, but this invitation is for {inv.email}. Sign out and sign in with the invited address.
                </p>
                <Button variant="secondary" className="w-full" icon="logout" onClick={() => void auth.signOut()}>Sign out</Button>
              </div>
            )
          ) : linkSent ? (
            <p role="status" className="rounded-lg bg-success-subtle p-3 text-sm text-ink">
              <span className="font-semibold text-success">Check your email.</span> We sent a one-time link to {inv.email}. Opening it brings you back here to accept.
            </p>
          ) : useEmailLink ? (
            <div className="space-y-3">
              <p className="text-sm text-muted">Use a one-time sign-in link if you already have an account but don't know its password.</p>
              <Button size="lg" className="w-full" loading={sendLink.isPending} onClick={() => { setError(null); sendLink.mutate(inv.email); }}>
                Email me a sign-in link
              </Button>
              <Button variant="ghost" className="w-full" onClick={() => { setUseEmailLink(false); setError(null); }}>
                Use my password instead
              </Button>
            </div>
          ) : (
            <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); setError(null); signIn.mutate({ email: inv.email, password }); }}>
              <p className="text-sm text-muted">Sign in with the email and initial password provided by your inviter.</p>
              <Input
                label="Password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <Button type="submit" size="lg" className="w-full" loading={signIn.isPending}>Sign in and continue</Button>
              <Button variant="ghost" className="w-full" onClick={() => { setUseEmailLink(true); setError(null); }}>
                Use a one-time email link instead
              </Button>
            </form>
          )}
          {error ? <p role="alert" className="mt-3 text-sm text-danger">{error}</p> : null}
        </div>
      </div>
    </StatusScreen>
  );
}
