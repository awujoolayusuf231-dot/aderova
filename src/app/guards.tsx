import { Navigate, Outlet } from 'react-router';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { StatusScreen } from '@/components/layout/StatusScreen';
import { ErrorState } from '@/components/ui/ErrorState';
import { useAuth } from '@/features/auth/useAuth';

function AuthErrorScreen() {
  const { error, refresh } = useAuth();
  return (
    <StatusScreen>
      <ErrorState title="We couldn't load your account" message={error ?? undefined} onRetry={() => void refresh()} />
    </StatusScreen>
  );
}

/**
 * Route guard for UX only. Real isolation is enforced by Row Level Security in the database;
 * a user who bypasses this component still cannot read another organization's data.
 */
export function RequireArea({ area }: { area: 'agency' | 'client' }) {
  const auth = useAuth();
  if (auth.status === 'loading') return <FullPageSpinner />;
  if (auth.status === 'signed-out') return <Navigate to="/sign-in" replace />;
  if (auth.status === 'error') return <AuthErrorScreen />;
  if (auth.area !== area) return <Navigate to="/" replace />;
  return <Outlet />;
}

export function RootRedirect() {
  const auth = useAuth();
  if (auth.status === 'loading') return <FullPageSpinner />;
  if (auth.status === 'signed-out') return <Navigate to="/sign-in" replace />;
  if (auth.status === 'error') return <AuthErrorScreen />;
  if (auth.area === 'agency') return <Navigate to="/agency" replace />;
  if (auth.area === 'client') return <Navigate to={`/portal/${auth.clientAccess[0].organization.slug}`} replace />;
  return <Navigate to="/no-access" replace />;
}
