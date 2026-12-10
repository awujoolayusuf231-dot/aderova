import { Navigate } from 'react-router';
import { StatusScreen } from '@/components/layout/StatusScreen';
import { EmptyState } from '@/components/ui/EmptyState';
import { Button } from '@/components/ui/Button';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { useAuth } from '@/features/auth/useAuth';

export function NoAccess() {
  const { status, area, user, signOut } = useAuth();
  if (status === 'loading') return <FullPageSpinner />;
  if (status === 'signed-out') return <Navigate to="/sign-in" replace />;
  if (area !== 'none') return <Navigate to="/" replace />;
  return (
    <StatusScreen>
      <EmptyState
        icon="person_off"
        title="No workspace linked to your account"
        description={`${user?.email ?? 'This account'} isn't connected to an Aderova Pulse workspace yet. Ask your Aderova Digital contact to send you an invitation.`}
        action={<Button variant="secondary" icon="logout" onClick={() => void signOut()}>Sign out</Button>}
      />
    </StatusScreen>
  );
}
