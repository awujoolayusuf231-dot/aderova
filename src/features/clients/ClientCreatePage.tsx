import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LinkButton } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { useAuth } from '@/features/auth/useAuth';
import { browserTimeZone } from '@/lib/locale';
import { createClientOrg, type ClientFields } from './api';
import { ClientForm } from './ClientForm';

export function ClientCreatePage() {
  const { agency } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  if (agency?.membership.role !== 'agency_owner') {
    return (
      <Card>
        <EmptyState
          icon="lock"
          title="Only the agency owner can add clients"
          description="Ask the agency owner to create the workspace, then they can assign you to it."
          action={<LinkButton to="/agency/clients" variant="secondary">Back to clients</LinkButton>}
        />
      </Card>
    );
  }

  const defaults: ClientFields = {
    name: '', industry: '', website_url: '', country_code: '', base_currency: 'USD', timezone: browserTimeZone(), status: 'active',
  };

  return (
    <>
      <PageHeader title="New client" description="Creates a private workspace. You can invite their team right after." />
      <Card className="max-w-3xl p-4 md:p-6">
        <ClientForm
          defaults={defaults}
          agencyFields
          submitLabel="Create client"
          onCancel={() => navigate('/agency/clients')}
          onSubmit={async (values) => {
            const id = await createClientOrg(values);
            await queryClient.invalidateQueries({ queryKey: ['clients'] });
            await queryClient.invalidateQueries({ queryKey: ['count'] });
            navigate(`/agency/clients/${id}`);
          }}
        />
      </Card>
    </>
  );
}
