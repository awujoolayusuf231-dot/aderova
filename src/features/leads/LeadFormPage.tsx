import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { useCampaigns } from '@/features/campaigns/api';
import { useClients } from '@/features/clients/api';
import { countryOptions } from '@/lib/locale';
import { errorMessage } from '@/lib/errors';
import { LEAD_SOURCE_LABELS } from '@/lib/format';
import type { LeadSource } from '@/types/database';
import { createLead, refreshLeadData, useAssignees } from './api';

interface LeadFormPageProps {
  base: string;
  clientId?: string;
  agencyMode: boolean;
}

const blankTracking = { utm_source: '', utm_medium: '', utm_campaign: '', utm_content: '', utm_term: '', click_id: '', landing_page: '' };

export function LeadFormPage({ base, clientId, agencyMode }: LeadFormPageProps) {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const clients = useClients();
  const countries = useMemo(() => countryOptions(), []);

  const [client, setClient] = useState(clientId ?? search.get('client') ?? '');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [countryCode, setCountryCode] = useState('');
  const [source, setSource] = useState<LeadSource>('other');
  const [campaignId, setCampaignId] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [followUpAt, setFollowUpAt] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [note, setNote] = useState('');
  const [tracking, setTracking] = useState(blankTracking);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const campaigns = useCampaigns(client || undefined);
  const assignees = useAssignees(client || undefined);
  const currency = (clients.data ?? []).find((c) => c.id === client)?.base_currency;
  const setT = (k: keyof typeof blankTracking) => (e: ChangeEvent<HTMLInputElement>) => setTracking((t) => ({ ...t, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!client) return setError('Choose a client.');
    if (fullName.trim().length < 2) return setError("Enter the lead's name.");
    if (!email.trim() && !phone.trim()) return setError('Enter an email address or a phone number.');
    setSaving(true);
    try {
      const id = await createLead({ clientId: client, fullName: fullName.trim(), email, phone, company, countryCode, source, campaignId, assignedTo, followUpAt, estimatedValue, note, tracking });
      await refreshLeadData(queryClient);
      navigate(`${base}/${id}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Link to={base} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-cobalt hover:underline">
        <Icon name="arrow_back" className="text-[18px]" /> Leads
      </Link>
      <PageHeader title="New lead" description="If this person is already a customer (same email or phone), their record is reused." />
      <Card className="max-w-3xl p-4 md:p-6">
        <form onSubmit={(e) => void submit(e)} noValidate className="space-y-5">
          {agencyMode ? (
            <Select label="Client" value={client} onChange={(e) => { setClient(e.target.value); setCampaignId(''); setAssignedTo(''); }}>
              <option value="">Choose a client</option>
              {(clients.data ?? []).filter((c) => c.status === 'active').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          ) : null}

          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-navy">Contact</legend>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Input label="Full name" autoComplete="off" value={fullName} onChange={(e) => setFullName(e.target.value)} />
              <Input label="Company (optional)" autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} />
              <Input label="Email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Input label="Phone / WhatsApp" type="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} hint="Include the country code, e.g. +234…" />
              <Select label="Country (optional)" value={countryCode} onChange={(e) => setCountryCode(e.target.value)}>
                <option value="">Not specified</option>
                {countries.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </Select>
            </div>
            <p className="text-xs text-muted">An email address or a phone number is required.</p>
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-navy">Lead</legend>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Select label="Source" value={source} onChange={(e) => setSource(e.target.value as LeadSource)}>
                {Object.entries(LEAD_SOURCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
              <Select label="Campaign (optional)" value={campaignId} onChange={(e) => setCampaignId(e.target.value)} disabled={!client}>
                <option value="">None</option>
                {(campaigns.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              <Select label="Assigned to (optional)" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} disabled={!client}>
                <option value="">Unassigned</option>
                {(assignees.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}
              </Select>
              <Input label="Follow-up (optional)" type="datetime-local" value={followUpAt} onChange={(e) => setFollowUpAt(e.target.value)} />
              <Input label={`Estimated value${currency ? ` (${currency})` : ''} (optional)`} inputMode="decimal" value={estimatedValue} onChange={(e) => setEstimatedValue(e.target.value)} />
            </div>
            <div>
              <label htmlFor="lead-note" className="mb-1.5 block text-sm font-medium text-ink">First note (optional)</label>
              <textarea id="lead-note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className="block w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-base text-ink focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt-ring md:text-sm" />
            </div>
          </fieldset>

          <details className="rounded-lg border border-line p-3">
            <summary className="cursor-pointer text-sm font-semibold text-navy">Tracking details (optional)</summary>
            <p className="mt-2 text-xs text-muted">UTM values from the ad or link that brought this lead in. Leave blank if unknown.</p>
            <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
              {(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'click_id'] as const).map((k) => (
                <Input key={k} label={k === 'click_id' ? 'Platform click ID' : k} className="font-mono text-sm" autoComplete="off" value={tracking[k]} onChange={setT(k)} />
              ))}
              <div className="md:col-span-2"><Input label="Landing page" type="url" inputMode="url" value={tracking.landing_page} onChange={setT('landing_page')} /></div>
            </div>
          </details>

          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <LinkButton to={base} variant="secondary">Cancel</LinkButton>
            <Button type="submit" loading={saving}>Create lead</Button>
          </div>
        </form>
      </Card>
    </>
  );
}
