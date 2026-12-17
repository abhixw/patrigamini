import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Loader from './Loader';
import { useAuth } from '../context/AuthContext';
import { loginPath } from '../utils/redirect';

// Route guards. They only improve the experience (send the visitor to the right login page);
// the real protection is on the server, which checks the session on every API request.

export function RequireUser() {
  const { ready, user } = useAuth();
  const location = useLocation();
  if (!ready) return <Loader text="Checking your session..." />;
  if (!user) return <Navigate to={loginPath('/login', location)} replace />;
  return <Outlet />;
}

export function RequireAdmin({ children }) {
  const { ready, admin } = useAuth();
  const location = useLocation();
  if (!ready) return <Loader text="Checking your session..." />;
  if (!admin) return <Navigate to={loginPath('/admin/login', location)} replace />;
  return children;
}
