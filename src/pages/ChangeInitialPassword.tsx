import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { StatusScreen } from '@/components/layout/StatusScreen';
import { Button, LinkButton } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { useAuth } from '@/features/auth/useAuth';
import { errorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

type ReturnLocation = { pathname?: string; search?: string; hash?: string };

async function isPasswordChangeAlreadyCompleted(error: unknown): Promise<boolean> {
  if (typeof error !== 'object' || error === null || !('context' in error) || !(error.context instanceof Response)) {
    return false;
  }
  const body: unknown = await error.context.clone().json().catch(() => null);
  return typeof body === 'object' && body !== null && 'error' in body && body.error === 'password_change_not_required';
}

async function passwordChangeError(error: unknown): Promise<Error> {
  if (typeof error === 'object' && error !== null && 'context' in error && error.context instanceof Response) {
    const body: unknown = await error.context.clone().json().catch(() => null);
    if (typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string') {
      return new Error(body.message);
    }
  }
  return error instanceof Error ? error : new Error('The password could not be updated. Please try again.');
}

function getReturnPath(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('from' in state)) return '/';
  const from = state.from;
  if (typeof from !== 'object' || from === null) return '/';
  const location = from as ReturnLocation;
  const pathname = typeof location.pathname === 'string' && location.pathname.startsWith('/') && !location.pathname.startsWith('//')
    ? location.pathname
    : '/';
  const search = typeof location.search === 'string' && location.search.startsWith('?') ? location.search : '';
  const hash = typeof location.hash === 'string' && location.hash.startsWith('#') ? location.hash : '';
  return `${pathname}${search}${hash}`;
}

export function ChangeInitialPassword() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const returnPath = getReturnPath(location.state);

  const changePassword = useMutation({
    mutationFn: async () => {
      if (newPassword.length < 10 || newPassword.length > 128) {
        throw new Error('Use a new password between 10 and 128 characters.');
      }
      if (newPassword !== confirmPassword) throw new Error('The new passwords do not match.');
      const { error: functionError } = await supabase.functions.invoke('complete-initial-password-change', {
        body: { currentPassword: currentPassword.trim(), newPassword },
      });
      // A previous request may already have saved the password while this browser
      // still holds a stale JWT. Treat the server's already-completed response as success.
      const alreadyCompleted = functionError
        ? await isPasswordChangeAlreadyCompleted(functionError)
        : false;
      if (functionError && !alreadyCompleted) {
        throw await passwordChangeError(functionError);
      }
      const { error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError) {
        // The password is already saved on the server. If the old refresh token
        // cannot be renewed, clear the stale session and send the user to sign in.
        await supabase.auth.signOut();
      }
    },
    onSuccess: async () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await auth.refresh();
      navigate(returnPath, { replace: true });
    },
    onError: (cause) => setError(errorMessage(cause)),
  });

  if (auth.status === 'loading') return <FullPageSpinner />;
  if (!auth.user) {
    return (
      <StatusScreen>
        <div className="space-y-4 p-6 text-center">
          <h1 className="text-xl font-bold text-navy">Sign in to continue</h1>
          <p className="text-sm text-muted">Sign in with the initial password from your invitation before changing it.</p>
          <LinkButton to="/sign-in" state={{ from: location }} className="w-full">Go to sign in</LinkButton>
        </div>
      </StatusScreen>
    );
  }

  if (auth.user.app_metadata?.must_change_password !== true) {
    return (
      <StatusScreen>
        <div className="space-y-4 p-6 text-center">
          <h1 className="text-xl font-bold text-navy">Password already updated</h1>
          <p className="text-sm text-muted">Your account no longer requires an initial password change.</p>
          <Link to={returnPath} className="text-sm font-semibold text-cobalt">Continue to Aderova Pulse</Link>
        </div>
      </StatusScreen>
    );
  }

  return (
    <StatusScreen>
      <form className="space-y-4 p-6" onSubmit={(event) => { event.preventDefault(); setError(null); changePassword.mutate(); }}>
        <h1 className="text-xl font-bold text-navy">Create your personal password</h1>
        <p className="text-sm text-muted">
          Create a personal password before accessing your workspace. If you signed in using the secure one-time link sent to your invited email, you can leave the initial password field blank.
        </p>
        <Input label="Initial password (optional if you used an email sign-in link)" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
        <Input label="New password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} hint="Use 10-128 characters." />
        <Input label="Confirm new password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" size="lg" className="w-full" loading={changePassword.isPending}>Update password</Button>
      </form>
    </StatusScreen>
  );
}
