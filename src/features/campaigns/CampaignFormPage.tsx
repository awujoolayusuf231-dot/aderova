import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { useClients } from '@/features/clients/api';
import { errorMessage } from '@/lib/errors';
import { OBJECTIVE_LABELS, PLATFORM_LABELS, STATUS_LABELS } from '@/lib/format';
import { createCampaign, updateCampaign, useAdAccounts, useCampaign, type CampaignInput } from './api';
import { useCampaignRights } from './permissions';
import { refreshCampaignData } from './refresh';

const schema = z
  .object({
    client_org_id: z.string().min(1, 'Choose a client'),
    name: z.string().trim().min(2, 'Enter a campaign name').max(200, 'That name is too long'),
    platform: z.enum(['meta', 'tiktok', 'google', 'other']),
    objective: z.enum(['awareness', 'traffic', 'engagement', 'leads', 'sales', 'app_installs', 'other']),
    status: z.enum(['draft', 'active', 'paused', 'completed', 'archived']),
    ad_account_id: z.string(),
    budget_amount: z.string().trim().refine((v) => v === '' || (!Number.isNaN(Number(v)) && Number(v) >= 0), 'Enter a number of 0 or more'),
    budget_type: z.enum(['', 'daily', 'lifetime']),
    start_date: z.string(),
    end_date: z.string(),
    notes: z.string().max(4000, 'Keep notes under 4000 characters'),
  })
  .refine((v) => v.budget_amount === '' || v.budget_type !== '', { path: ['budget_type'], message: 'Choose daily or lifetime' })
  .refine((v) => !v.start_date || !v.end_date || v.end_date >= v.start_date, { path: ['end_date'], message: 'End date must not be before the start date' });

type FormValues = z.infer<typeof schema>;

function toInput(v: FormValues): CampaignInput {
  const hasBudget = v.budget_amount !== '';
  return {
    client_org_id: v.client_org_id,
    name: v.name.trim(),
    platform: v.platform,
    objective: v.objective,
    status: v.status,
    ad_account_id: v.ad_account_id || null,
    budget_amount: hasBudget ? Number(v.budget_amount) : null,
    budget_type: hasBudget && v.budget_type !== '' ? v.budget_type : null,
    start_date: v.start_date || null,
    end_date: v.end_date || null,
    notes: v.notes.trim() || null,
  };
}

export function CampaignFormPage() {
  const { campaignId } = useParams();
  const [search] = useSearchParams();
  const editing = Boolean(campaignId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { canWrite } = useCampaignRights();
  const clients = useClients();
  const existing = useCampaign(campaignId);
  const [error, setError] = useState<string | null>(null);

  const activeClients = useMemo(() => (clients.data ?? []).filter((c) => c.status === 'active'), [clients.data]);

  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    values: existing.data
      ? {
          client_org_id: existing.data.client_org_id, name: existing.data.name, platform: existing.data.platform,
          objective: existing.data.objective, status: existing.data.status, ad_account_id: existing.data.ad_account_id ?? '',
          budget_amount: existing.data.budget_amount === null ? '' : String(existing.data.budget_amount),
          budget_type: existing.data.budget_type ?? '', start_date: existing.data.start_date ?? '', end_date: existing.data.end_date ?? '',
          notes: existing.data.notes ?? '',
        }
      : undefined,
    defaultValues: {
      client_org_id: search.get('client') ?? '', name: '', platform: 'meta', objective: 'other', status: 'draft', ad_account_id: '',
      budget_amount: '', budget_type: '', start_date: '', end_date: '', notes: '',
    },
  });
  const selectedClient = watch('client_org_id');
  const accounts = useAdAccounts(selectedClient || undefined);
  const clientCurrency = editing && existing.data ? existing.data.currency : (clients.data ?? []).find((c) => c.id === selectedClient)?.base_currency;

  if (!canWrite) {
    return <Card><EmptyState icon="lock" title="You can't edit campaigns" description="Ask the agency owner for access to the Campaigns module." action={<LinkButton to="/agency/campaigns" variant="secondary">Back to campaigns</LinkButton>} /></Card>;
  }
  if (editing && existing.isPending) return <Skeleton className="h-64" />;
  if (editing && !existing.data) return <Card><EmptyState icon="search_off" title="Campaign not found" action={<LinkButton to="/agency/campaigns" variant="secondary">Back to campaigns</LinkButton>} /></Card>;

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      const input = toInput(values);
      if (editing && campaignId) {
        const { client_org_id: _ignored, ...rest } = input;
        void _ignored;
        await updateCampaign(campaignId, rest);
        await refreshCampaignData(queryClient);
        navigate(`/agency/campaigns/${campaignId}`);
      } else {
        const id = await createCampaign(input);
        await refreshCampaignData(queryClient);
        navigate(`/agency/campaigns/${id}`);
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  });

  return (
    <>
      <Link to={editing && campaignId ? `/agency/campaigns/${campaignId}` : '/agency/campaigns'} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-cobalt hover:underline">
        <Icon name="arrow_back" className="text-[18px]" /> {editing ? 'Campaign' : 'Campaigns'}
      </Link>
      <PageHeader title={editing ? 'Edit campaign' : 'New campaign'} description="Campaign records are managed by the agency. Metrics are entered manually or imported from CSV. Private agency notes belong in the campaign timeline." />
      <Card className="max-w-3xl p-4 md:p-6">
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {editing ? (
            <p className="text-sm text-muted">Client: <span className="font-medium text-ink">{(clients.data ?? []).find((c) => c.id === selectedClient)?.name ?? '…'}</span></p>
          ) : (
            <Select label="Client" error={errors.client_org_id?.message} {...register('client_org_id')}>
              <option value="">Choose a client</option>
              {activeClients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          )}
          <Input label="Campaign name" autoComplete="off" error={errors.name?.message} {...register('name')} />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Select label="Platform" error={errors.platform?.message} {...register('platform')}>
              {Object.entries(PLATFORM_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            <Select label="Objective" {...register('objective')}>
              {Object.entries(OBJECTIVE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            <Select label="Status" hint="Drafts are visible to the agency only." {...register('status')}>
              {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            <Select label="Ad account (optional)" hint="Recorded accounts for this client." {...register('ad_account_id')}>
              <option value="">None</option>
              {(accounts.data ?? []).filter((a) => a.platform !== undefined).map((a) => <option key={a.id} value={a.id}>{a.name} ({PLATFORM_LABELS[a.platform]})</option>)}
            </Select>
            <Input label={`Budget${clientCurrency ? ` (${clientCurrency})` : ''} (optional)`} inputMode="decimal" error={errors.budget_amount?.message} {...register('budget_amount')} />
            <Select label="Budget type" error={errors.budget_type?.message} {...register('budget_type')}>
              <option value="">No budget</option>
              <option value="daily">Daily</option>
              <option value="lifetime">Lifetime</option>
            </Select>
            <Input label="Start date (optional)" type="date" {...register('start_date')} />
            <Input label="End date (optional)" type="date" error={errors.end_date?.message} {...register('end_date')} />
          </div>
          <div>
            <label htmlFor="campaign-notes" className="mb-1.5 block text-sm font-medium text-ink">Description, visible to the client (optional)</label>
            <textarea id="campaign-notes" rows={4} className="block w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-base text-ink focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt-ring md:text-sm" {...register('notes')} />
            {errors.notes ? <p className="mt-1.5 text-sm text-danger">{errors.notes.message}</p> : null}
          </div>
          <p className="text-xs text-muted">Budget and manually entered spend use this campaign's currency{clientCurrency ? ` (${clientCurrency})` : ''}. Synced campaigns use the connected ad account's currency.</p>
          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <LinkButton to={editing && campaignId ? `/agency/campaigns/${campaignId}` : '/agency/campaigns'} variant="secondary">Cancel</LinkButton>
            <Button type="submit" loading={isSubmitting}>{editing ? 'Save changes' : 'Create campaign'}</Button>
          </div>
        </form>
      </Card>
    </>
  );
}
