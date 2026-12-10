import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { useAuth } from '@/features/auth/useAuth';
import { supabase } from '@/lib/supabase';
import { NotificationPreferences } from '@/features/notifications/NotificationPreferences';

export function AgencySettingsPage() {
  const { agency, profile, user, refresh } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = useState(agency?.organization.name ?? '');
  const [industry, setIndustry] = useState(agency?.organization.industry ?? '');
  const [website, setWebsite] = useState(agency?.organization.website_url ?? '');
  const [timezone, setTimezone] = useState(agency?.organization.timezone ?? 'UTC');
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [jobTitle, setJobTitle] = useState(profile?.job_title ?? '');
  const [profileTimezone, setProfileTimezone] = useState(profile?.timezone ?? 'UTC');
  const [busy, setBusy] = useState<'agency' | 'profile' | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const isOwner = agency?.membership.role === 'agency_owner';
  if (!agency || !profile) return null;
  const profileId = profile.id;
  const profileEmail = profile.email;

  async function saveAgency(event: FormEvent) {
    event.preventDefault(); if (!isOwner) return;
    setBusy('agency'); setError(''); setMessage('');
    const { error: saveError } = await supabase.from('organizations').update({ name: name.trim(), industry: industry.trim() || null, website_url: website.trim() || null, timezone }).eq('id', agency.organization.id);
    setBusy(null);
    if (saveError) { setError(saveError.message); return; }
    await qc.invalidateQueries({ queryKey: ['access'] }); await refresh(); setMessage('Agency details saved.');
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setBusy('profile'); setError(''); setMessage('');
    const { error: saveError } = await supabase.from('profiles').update({ full_name: fullName.trim() || null, phone: phone.trim() || null, job_title: jobTitle.trim() || null, timezone: profileTimezone }).eq('id', profileId);
    setBusy(null);
    if (saveError) { setError(saveError.message); return; }
    await refresh(); setMessage('Your profile settings were saved.');
  }

  return (
    <>
      <PageHeader title="Settings" description="Manage the agency workspace and your personal account details." />
      {error ? <p role="alert" className="mb-4 rounded-lg bg-danger-subtle px-4 py-3 text-sm text-danger">{error}</p> : null}
      {message ? <p role="status" className="mb-4 rounded-lg bg-success-subtle px-4 py-3 text-sm text-success">{message}</p> : null}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="p-5"><h2 className="mb-1 font-semibold text-navy">Agency workspace</h2><p className="mb-4 text-sm text-muted">Workspace details shown across Aderova Pulse.</p><form className="space-y-4" onSubmit={(e) => void saveAgency(e)}><Input label="Agency name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={160} disabled={!isOwner} /><Input label="Industry" value={industry} onChange={(e) => setIndustry(e.target.value)} maxLength={120} disabled={!isOwner} /><Input label="Website" type="url" value={website} onChange={(e) => setWebsite(e.target.value)} disabled={!isOwner} /><Input label="Workspace time zone" value={timezone} onChange={(e) => setTimezone(e.target.value)} disabled={!isOwner} /><Button type="submit" loading={busy === 'agency'} disabled={!isOwner}>Save agency details</Button>{!isOwner ? <p className="text-xs text-muted">Only the agency owner can change workspace details.</p> : null}</form></Card>
        <Card className="p-5"><h2 className="mb-1 font-semibold text-navy">Your profile</h2><p className="mb-4 text-sm text-muted">These details identify you to your team and clients.</p><form className="space-y-4" onSubmit={(e) => void saveProfile(e)}><Input label="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={120} /><Input label="Email" value={profileEmail} disabled /><Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} /><Input label="Job title" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} maxLength={100} /><Input label="Your time zone" value={profileTimezone} onChange={(e) => setProfileTimezone(e.target.value)} /><Button type="submit" loading={busy === 'profile'}>Save profile</Button></form></Card>
      </div>
      <div className="mt-4 max-w-3xl md:mt-6"><NotificationPreferences userId={profileId} userEmail={profileEmail} userEmailVerified={Boolean(user?.email_confirmed_at)} /></div>
    </>
  );
}
