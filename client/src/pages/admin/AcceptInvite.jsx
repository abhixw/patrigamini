import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthForm from '../../components/AuthForm';
import ErrorMessage from '../../components/ErrorMessage';
import Loader from '../../components/Loader';
import { useAuth } from '../../context/AuthContext';
import { checkAdminInvite } from '../../api/auth';
import { formatDateTime } from '../../utils/date';

// Opened from an invite link: /admin/invite#<token>. The token is after "#", so the browser
// never sends it to any server in the URL; the page sends it in a request body instead.
export default function AcceptInvite() {
  const { admin, acceptAdminInvite, logoutAdmin } = useAuth();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const token = hash.slice(1);
  const [state, setState] = useState({ loading: true, invite: null, error: null });

  useEffect(() => {
    if (!token) {
      setState({ loading: false, invite: null, error: new Error('This invite link is incomplete. Copy the whole link and open it again.') });
      return;
    }
    checkAdminInvite(token)
      .then((invite) => setState({ loading: false, invite, error: null }))
      .catch((error) => setState({ loading: false, invite: null, error }));
  }, [token]);

  const handleAccept = async ({ name, password }) => {
    await acceptAdminInvite({ token, name, password });
    navigate('/admin', { replace: true });
  };

  let body;
  // Someone already signed in (often the admin who made the link, testing it) must log out
  // first, so the new account isn't confused with theirs.
  if (admin) {
    body = (
      <div className="alert alert-info" role="status">
        <p className="alert-title">You are signed in as {admin.email}.</p>
        <p>Log out to use this invite, or open the link in a private window.</p>
        <button type="button" className="btn btn-small" onClick={logoutAdmin}>
          Log out
        </button>
      </div>
    );
  } else if (state.loading) body = <Loader text="Checking your invite..." />;
  else if (state.error) body = <ErrorMessage error={state.error} />;
  else {
    body = (
      <>
        <p className="subtitle">
          Set your name and password. This link works until {formatDateTime(state.invite.expiresAt)}.
        </p>
        <AuthForm
          mode="register"
          fixedEmail={state.invite.email}
          submitLabel="Create admin account"
          onSubmit={handleAccept}
          idPrefix="accept-invite"
        />
      </>
    );
  }

  return (
    <div className="admin-login-page">
      <section className="auth-card card">
        <div className="admin-login-brand">
          <img src="/train.svg" alt="" width="32" height="32" />
          <span>
            Patrigamini <strong>Admin</strong>
          </span>
        </div>
        <h1>You're invited to the admin portal</h1>
        {body}
        <p className="auth-switch">
          Already an admin? <Link to="/admin/login">Sign in</Link>
        </p>
      </section>
    </div>
  );
}
