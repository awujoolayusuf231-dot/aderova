import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { StatusScreen } from '@/components/layout/StatusScreen';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { useAuth } from '@/features/auth/useAuth';
import { supabase } from '@/lib/supabase';

/** Landing page for the password-reset email link (the link signs the person in, then they choose a new password). */
export function ResetPassword() {
  const { status, user } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (status === 'loading') return <FullPageSpinner />;
  if (!user) {
    return (
      <StatusScreen>
        <EmptyState
          icon="link_off"
          title="Open the reset link from your email"
          description="This page works from the link in the password reset email. It may have expired; you can request a new one."
          action={<LinkButton to="/sign-in" variant="secondary">Back to sign in</LinkButton>}
        />
      </StatusScreen>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 10) return setError('Use at least 10 characters.');
    if (password !== confirm) return setError('The passwords do not match.');
    setSaving(true);
    if (user.app_metadata?.must_change_password === true) {
      const { error: functionError } = await supabase.functions.invoke('complete-initial-password-change', {
        body: { currentPassword: '', newPassword: password },
      });
      if (functionError) {
        setSaving(false);
        return setError('We could not complete the password setup. Request a fresh reset link and try again.');
      }
      const { error: refreshError } = await supabase.auth.refreshSession();
      setSaving(false);
      if (refreshError) return setError('Password saved, but your session needs refreshing. Please sign in again.');
    } else {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      setSaving(false);
      if (updateError) return setError('We could not update the password. Choose a different one or request a new reset link.');
    }
    navigate('/', { replace: true });
  };

  return (
    <StatusScreen>
      <form onSubmit={(e) => void submit(e)} className="space-y-4 p-6">
        <h1 className="text-xl font-bold text-navy">Choose a new password</h1>
        <Input label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint="At least 10 characters." />
        <Input label="Confirm password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" size="lg" className="w-full" loading={saving}>Save password</Button>
      </form>
    </StatusScreen>
  );
}
