import { StatusScreen } from '@/components/layout/StatusScreen';
import { EmptyState } from '@/components/ui/EmptyState';
import { LinkButton } from '@/components/ui/Button';

export function NotFound() {
  return (
    <StatusScreen>
      <EmptyState
        icon="search_off"
        title="Page not found"
        description="The page you're looking for doesn't exist or has moved."
        action={<LinkButton to="/">Back to Aderova Pulse</LinkButton>}
      />
    </StatusScreen>
  );
}
