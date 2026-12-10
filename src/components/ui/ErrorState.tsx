import { Button } from './Button';
import { EmptyState } from './EmptyState';

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
}

export function ErrorState({ title = 'Something went wrong', message, onRetry }: ErrorStateProps) {
  return (
    <EmptyState
      icon="error"
      title={title}
      description={message}
      action={onRetry ? <Button variant="secondary" icon="refresh" onClick={onRetry}>Try again</Button> : undefined}
    />
  );
}
