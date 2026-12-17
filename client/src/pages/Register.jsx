import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import AuthForm from '../components/AuthForm';
import { useAuth } from '../context/AuthContext';
import { safeNext } from '../utils/redirect';

export default function Register() {
  const { user, register } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'));

  if (user) return <Navigate to={next} replace />;

  const handleRegister = async (data) => {
    await register(data); // the server signs the new account in straight away
    navigate(next, { replace: true });
  };

  return (
    <section className="auth-card card">
      <h1>Create an account</h1>
      <p className="subtitle">You need an account to book tickets.</p>
      <AuthForm mode="register" submitLabel="Create account" onSubmit={handleRegister} idPrefix="register" />
      <p className="auth-switch">
        Already have an account? <Link to={`/login?next=${encodeURIComponent(next)}`}>Log in</Link>
      </p>
    </section>
  );
}
