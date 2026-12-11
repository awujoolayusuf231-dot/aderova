import { useState } from 'react';
import { Navigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Icon } from '@/components/ui/Icon';
import { Logo } from '@/components/ui/Logo';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { useAuth } from '@/features/auth/useAuth';
import { supabase } from '@/lib/supabase';
import { BRAND } from '@/lib/brand';
import { cn } from '@/lib/utils';

const emailField = z.string().trim().email('Enter a valid email address');
const passwordSchema = z.object({ email: emailField, password: z.string().min(1, 'Enter your password') });
const linkSchema = z.object({ email: emailField });
type PasswordValues = z.infer<typeof passwordSchema>;
type LinkValues = z.infer<typeof linkSchema>;

function PasswordForm() {
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema) });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const { error } = await supabase.auth.signInWithPassword(values);
    if (error) setFormError('Invalid email or password.');
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
      <Input label="Password" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
      {formError ? <p role="alert" className="text-sm text-danger">{formError}</p> : null}
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>Sign in</Button>
    </form>
  );
}

function EmailLinkForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LinkValues>({ resolver: zodResolver(linkSchema) });

  const onSubmit = handleSubmit(async ({ email }) => {
    setFormError(null);
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}/app` } });
    if (error) setFormError('We could not send the sign-in link. Please try again in a moment.');
    else setSentTo(email);
  });

  if (sentTo) {
    return (
      <div role="status" className="rounded-lg bg-success-subtle p-4 text-sm text-ink">
        <p className="font-semibold text-success">Check your email</p>
        <p className="mt-1">If {sentTo} can access Aderova Pulse, a one-time sign-in link is on its way.</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Input label="Email" type="email" autoComplete="email" hint="We'll email you a one-time sign-in link." error={errors.email?.message} {...register('email')} />
      {formError ? <p role="alert" className="text-sm text-danger">{formError}</p> : null}
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>Email me a sign-in link</Button>
    </form>
  );
}

export function SignIn() {
  const { status } = useAuth();
  const [mode, setMode] = useState<'password' | 'link'>('password');

  if (status === 'loading') return <FullPageSpinner />;
  if (status === 'ready' || status === 'error') return <Navigate to="/app" replace />;

  const tab = (active: boolean) =>
    cn('flex-1 rounded-md px-3 py-2 text-sm font-semibold transition-colors', active ? 'bg-white text-navy shadow-card' : 'text-muted hover:text-ink');

  return (
    <div className="grid min-h-dvh bg-white lg:grid-cols-2">
      <section className="hidden flex-col justify-between bg-navy p-12 text-white lg:flex">
        <Logo tone="light" />
        <div>
          <h1 className="max-w-md text-4xl font-extrabold leading-tight">{BRAND.productTagline}</h1>
          <p className="mt-4 max-w-md text-base text-white/70">
            The private growth intelligence platform of {BRAND.agency}: campaigns, leads and results for every client, in one place.
          </p>
        </div>
        <p className="text-sm text-white/50">{BRAND.agencyTagline}</p>
      </section>

      <section className="flex flex-col justify-center px-5 py-10 sm:px-10" style={{ paddingTop: 'max(2.5rem, env(safe-area-inset-top))' }}>
        <div className="mx-auto w-full max-w-sm">
          <Logo className="mb-8 lg:hidden" />
          <h2 className="text-2xl font-bold text-navy">Sign in</h2>
          <p className="mt-1 text-sm text-muted">Access to Aderova Pulse is private and by invitation.</p>

          <div role="tablist" aria-label="Sign-in method" className="mt-6 flex gap-1 rounded-lg bg-cloud p-1">
            <button type="button" role="tab" aria-selected={mode === 'password'} className={tab(mode === 'password')} onClick={() => setMode('password')}>Password</button>
            <button type="button" role="tab" aria-selected={mode === 'link'} className={tab(mode === 'link')} onClick={() => setMode('link')}>Email link</button>
          </div>

          <div className="mt-6" role="tabpanel">{mode === 'password' ? <PasswordForm /> : <EmailLinkForm />}</div>

          <p className="mt-8 flex items-start gap-2 text-xs text-muted">
            <Icon name="lock" className="mt-px text-[16px]" />
            Your data is isolated per organization and protected by database-level access rules.
          </p>
        </div>
      </section>
    </div>
  );
}
