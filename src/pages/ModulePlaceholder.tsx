import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';

interface ModulePlaceholderProps {
  title: string;
  icon: string;
  phase: string;
  description: string;
}

/** Honest "not built yet" page: no fake data, no inert buttons. */
export function ModulePlaceholder({ title, icon, phase, description }: ModulePlaceholderProps) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <EmptyState icon={icon} title={`${title} is scheduled for ${phase}`} description={description} />
      </Card>
    </>
  );
}
