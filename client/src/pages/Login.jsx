import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import AuthForm from '../components/AuthForm';
import { useAuth } from '../context/AuthContext';
import { safeNext } from '../utils/redirect';

export default function Login() {
  const { user, loginUser } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'));

  if (user) return <Navigate to={next} replace />;

  const handleLogin = async (credentials) => {
    await loginUser(credentials);
    navigate(next, { replace: true });
  };

  return (
    <section className="auth-card card">
      <h1>Log in</h1>
      <p className="subtitle">Log in to book tickets and manage your bookings.</p>
      <AuthForm submitLabel="Log in" onSubmit={handleLogin} idPrefix="login" />
      <p className="auth-switch">
        New to Patrigamini? <Link to={`/register?next=${encodeURIComponent(next)}`}>Create an account</Link>
      </p>
      {import.meta.env.DEV && (
        <p className="hint auth-demo">Demo account: demo@patrigamini.com / Demo@1234</p>
      )}
    </section>
  );
}
