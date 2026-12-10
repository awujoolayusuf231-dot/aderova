import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { countryOptions, currencyOptions, timeZoneOptions } from '@/lib/locale';
import { errorMessage } from '@/lib/errors';
import type { ClientFields } from './api';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter the business name').max(160, 'That name is too long'),
  industry: z.string().trim().max(120, 'That is too long'),
  website_url: z.string().trim().url('Enter a full address, e.g. https://example.com').or(z.literal('')),
  country_code: z.string().max(2),
  base_currency: z.string().regex(/^[A-Z]{3}$/, 'Choose a currency'),
  timezone: z.string().min(1, 'Choose a time zone'),
  status: z.enum(['active', 'suspended', 'archived']),
});

interface ClientFormProps {
  defaults: ClientFields;
  submitLabel: string;
  onSubmit: (values: ClientFields) => Promise<void>;
  /** Show currency and status as agency-controlled fields. */
  agencyFields?: boolean;
  onCancel?: () => void;
}

export function ClientForm({ defaults, submitLabel, onSubmit, agencyFields = false, onCancel }: ClientFormProps) {
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const countries = useMemo(() => countryOptions(), []);
  const currencies = useMemo(() => currencyOptions(), []);
  const zones = useMemo(() => timeZoneOptions(), []);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<ClientFields>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
  });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    setSaved(false);
    try {
      await onSubmit(values);
      setSaved(true);
    } catch (e) {
      setFormError(errorMessage(e));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Input label="Business name" autoComplete="off" error={errors.name?.message} {...register('name')} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Input label="Industry (optional)" autoComplete="off" error={errors.industry?.message} {...register('industry')} />
        <Input label="Website (optional)" type="url" inputMode="url" placeholder="https://" error={errors.website_url?.message} {...register('website_url')} />
        <Select label="Country (optional)" error={errors.country_code?.message} {...register('country_code')}>
          <option value="">Not specified</option>
          {countries.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </Select>
        <Select label="Time zone" error={errors.timezone?.message} {...register('timezone')}>
          {zones.map((z) => <option key={z} value={z}>{z}</option>)}
        </Select>
        {agencyFields ? (
          <>
            <Select label="Reporting currency" error={errors.base_currency?.message} hint="All figures for this client are reported in this currency." {...register('base_currency')}>
              {currencies.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
            <Select label="Workspace status" hint="Suspended or archived workspaces cannot be opened by the client." {...register('status')}>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="archived">Archived</option>
            </Select>
          </>
        ) : null}
      </div>
      {formError ? <p role="alert" className="text-sm text-danger">{formError}</p> : null}
      {saved ? <p role="status" className="text-sm text-success">Saved.</p> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel ? <Button variant="secondary" onClick={onCancel}>Cancel</Button> : null}
        <Button type="submit" loading={isSubmitting}>{submitLabel}</Button>
      </div>
    </form>
  );
}
