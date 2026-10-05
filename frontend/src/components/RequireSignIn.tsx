import { Navigate, Outlet, useLocation } from 'react-router';
import { useAccount } from './account-context';

/**
 * Around every page that holds a person's work: once the site knows no one
 * is signed in, it sends the writer to Sign In, remembering where they were
 * going. Until it knows, the page renders as usual (its own requests are
 * what find out), and with no backend at all the page says so itself.
 */
export function RequireSignIn() {
  const { status } = useAccount();
  const location = useLocation();
  if (status === 'signed-out') {
    const next = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/sign-in?next=${encodeURIComponent(next)}`} replace />;
  }
  return <Outlet />;
}
