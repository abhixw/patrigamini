import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import AuthForm from '../../components/AuthForm';
import { useAuth } from '../../context/AuthContext';
import { safeNext } from '../../utils/redirect';

// The admin portal has its own login page, outside the passenger site's layout.
// New admins sign up at /admin/register with the server's invite code.
export default function AdminLogin() {
  const { admin, loginAdmin } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'), { admin: true });

  if (admin) return <Navigate to={next} replace />;

  const handleLogin = async (credentials) => {
    await loginAdmin(credentials);
    navigate(next, { replace: true });
  };

  return (
    <div className="admin-login-page">
      <section className="auth-card card">
        <div className="admin-login-brand">
          <img src="/train.svg" alt="" width="32" height="32" />
          <span>
            Patrigamini <strong>Admin</strong>
          </span>
        </div>
        <h1>Staff sign in</h1>
        <p className="subtitle">For railway staff only. Passengers can log in on the main site.</p>
        <AuthForm submitLabel="Sign in to admin portal" onSubmit={handleLogin} idPrefix="admin-login" />
        {import.meta.env.DEV && (
          <p className="hint auth-demo">Demo admin: admin@patrigamini.com / Admin@1234</p>
        )}
        <p className="auth-switch">
          Got an invite link from an admin? Just open it.
          <br />
          Have the shared invite code? <Link to="/admin/register">Sign up</Link>
        </p>
        <p className="auth-switch">
          <Link to="/">← Back to Patrigamini</Link>
        </p>
      </section>
    </div>
  );
}
