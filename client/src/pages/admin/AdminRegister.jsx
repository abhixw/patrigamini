import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import AuthForm from '../../components/AuthForm';
import { useAuth } from '../../context/AuthContext';
import { getAdminSignupStatus } from '../../api/auth';

// Admin sign-up. Anyone can open this page, but the server only creates the account with
// its invite code (ADMIN_INVITE_CODE), so a visitor can't make themselves an admin.
export default function AdminRegister() {
  const { admin, registerAdmin } = useAuth();
  const navigate = useNavigate();
  // null while checking; the form stays usable if the check fails, the server decides anyway.
  const [enabled, setEnabled] = useState(null);

  useEffect(() => {
    getAdminSignupStatus()
      .then((status) => setEnabled(status.enabled))
      .catch(() => setEnabled(true));
  }, []);

  if (admin) return <Navigate to="/admin" replace />;

  const handleRegister = async (data) => {
    await registerAdmin(data); // the server signs the new admin in straight away
    navigate('/admin', { replace: true });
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
        <h1>Create an admin account</h1>
        <p className="subtitle">
          For railway staff. Got an invite link from an admin? Open that link instead. Otherwise you need
          the admin invite code from the person who runs this server.
        </p>
        {enabled === false && (
          <div className="alert alert-error" role="alert">
            <p className="alert-title">Admin sign-up is turned off on this server. Ask an existing admin for access.</p>
          </div>
        )}
        <AuthForm
          mode="register"
          withInviteCode
          disabled={enabled === false}
          submitLabel="Create admin account"
          onSubmit={handleRegister}
          idPrefix="admin-register"
        />
        <p className="auth-switch">
          Already an admin? <Link to="/admin/login">Sign in</Link>
        </p>
        <p className="auth-switch">
          <Link to="/">← Back to Patrigamini</Link>
        </p>
      </section>
    </div>
  );
}
