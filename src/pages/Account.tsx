import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { Logo } from '@/components/ui/Logo';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { useAuth } from '@/features/auth/useAuth';
import { errorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** The signed-in person's own profile and password. Works for agency and client users alike. */
export function Account() {
  const { status, user, profile, refresh, signOut } = useAuth();
  const [name, setName] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [profileMsg, setProfileMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingPw, setSavingPw] = useState(false);

  if (status === 'loading') return <FullPageSpinner />;
  if (status === 'signed-out' || !user) return <Navigate to="/sign-in" replace />;

  const nameValue = name ?? profile?.full_name ?? '';
  const phoneValue = phone ?? profile?.phone ?? '';

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setSavingProfile(true);
    const { data, error } = await supabase.from('profiles').update({ full_name: nameValue.trim() || null, phone: phoneValue.trim() || null }).eq('id', user.id).select('id');
    setSavingProfile(false);
    if (error || !data || data.length === 0) return setProfileMsg({ ok: false, text: error ? errorMessage(error) : "You don't have permission to do that." });
    await refresh();
    setProfileMsg({ ok: true, text: 'Saved.' });
  };

  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (password.length < 10) return setPwMsg({ ok: false, text: 'Use at least 10 characters.' });
    if (password !== confirm) return setPwMsg({ ok: false, text: 'The passwords do not match.' });
    setSavingPw(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSavingPw(false);
    if (error) return setPwMsg({ ok: false, text: 'We could not update the password. Try a different one.' });
    setPassword('');
    setConfirm('');
    setPwMsg({ ok: true, text: 'Password updated. You can now sign in with your email and password.' });
  };

  return (
    <div className="min-h-dvh bg-cloud">
      <header className="border-b border-line bg-white" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <Logo />
          <Link to="/" className="flex items-center gap-1 text-sm font-medium text-cobalt hover:underline"><Icon name="arrow_back" className="text-[18px]" /> Back to workspace</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6 md:space-y-6">
        <h1 className="text-2xl font-bold text-navy">Your account</h1>

        <Card className="p-4 md:p-6">
          <h2 className="mb-4 text-base font-semibold text-navy">Profile</h2>
          <form onSubmit={(e) => void saveProfile(e)} className="space-y-4">
            <Input label="Email" value={user.email ?? ''} readOnly disabled hint="Your sign-in email can't be changed here." />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input label="Full name" autoComplete="name" value={nameValue} onChange={(e) => setName(e.target.value)} />
              <Input label="Phone (optional)" type="tel" autoComplete="tel" value={phoneValue} onChange={(e) => setPhone(e.target.value)} />
            </div>
            {profileMsg ? <p role={profileMsg.ok ? 'status' : 'alert'} className={profileMsg.ok ? 'text-sm text-success' : 'text-sm text-danger'}>{profileMsg.text}</p> : null}
            <div className="flex justify-end"><Button type="submit" loading={savingProfile}>Save profile</Button></div>
          </form>
        </Card>

        <Card className="p-4 md:p-6">
          <h2 className="mb-1 text-base font-semibold text-navy">Password</h2>
          <p className="mb-4 text-sm text-muted">Signed in with an email link and no password yet? Set one here to sign in with your email and password too.</p>
          <form onSubmit={(e) => void savePassword(e)} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint="At least 10 characters." />
              <Input label="Confirm password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </div>
            {pwMsg ? <p role={pwMsg.ok ? 'status' : 'alert'} className={pwMsg.ok ? 'text-sm text-success' : 'text-sm text-danger'}>{pwMsg.text}</p> : null}
            <div className="flex justify-end"><Button type="submit" loading={savingPw}>Update password</Button></div>
          </form>
        </Card>

        <Card className="flex items-center justify-between gap-3 p-4 md:p-6">
          <div><h2 className="text-base font-semibold text-navy">Sign out</h2><p className="text-sm text-muted">End this session on this device.</p></div>
          <Button variant="secondary" icon="logout" onClick={() => void signOut()}>Sign out</Button>
        </Card>
      </main>
    </div>
  );
}
