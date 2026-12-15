import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ErrorState } from './ui';

const Loading = () => <div className="container page"><p className="muted" role="status">Loading…</p></div>;

/** Requires a session and a completed onboarding. */
export function ProtectedRoute({ allowUnonboarded = false }: { allowUnonboarded?: boolean }) {
  const { session, loading, profile, profileLoading } = useAuth();
  const loc = useLocation();
  if (loading || profileLoading) return <Loading />;
  if (!session) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (!allowUnonboarded && profile && !profile.onboarded) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

/** The server decides who is an admin (profile.is_admin comes from the API). The API re-checks on every request. */
export function AdminRoute() {
  const { session, loading, profile, profileLoading } = useAuth();
  if (loading || profileLoading) return <Loading />;
  if (!session) return <Navigate to="/login" replace />;
  if (!profile?.is_admin) return <div className="container page"><ErrorState error={new Error('You need administrator access to view this page.')} /></div>;
  return <Outlet />;
}
