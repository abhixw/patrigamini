import { useState } from 'react';
import ConfirmDialog from '../../components/ConfirmDialog';
import ErrorMessage from '../../components/ErrorMessage';
import Field from '../../components/Field';
import Loader from '../../components/Loader';
import StatusBadge from '../../components/StatusBadge';
import useAsync from '../../hooks/useAsync';
import { createInvite, listInvites, revokeInvite } from '../../api/admin';
import { formatDateTime } from '../../utils/date';
import { fieldErrorsFromApi } from '../../utils/format';

const EMAIL_REGEX = /^\S+@\S+\.\S+$/;

// Admins invite new admins here. The server returns the link's token once; the page builds
// the link from this site's own address, and the admin sends it (WhatsApp, email...).
// The token is after "#", so it is never sent to any server when the link is opened.
export default function AdminTeam() {
  const { data: invites, error, loading, reload, setData } = useAsync(() => listInvites(), []);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(null); // { email, link, expiresAt }
  const [copied, setCopied] = useState(false);
  const [toRevoke, setToRevoke] = useState(null);
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState(null);

  const handleInvite = async (event) => {
    event.preventDefault();
    setSubmitError(null);
    setCopied(false);
    if (!EMAIL_REGEX.test(email.trim())) {
      setEmailError('Enter a valid email address');
      return;
    }
    setSubmitting(true);
    try {
      const { invite, token } = await createInvite(email.trim());
      setCreated({ email: invite.email, expiresAt: invite.expiresAt, link: `${window.location.origin}/admin/invite#${token}` });
      setEmail('');
      reload(); // an older pending invite for this email is now revoked too
    } catch (err) {
      setEmailError(fieldErrorsFromApi(err.details).email || '');
      if (!err.details?.length) setSubmitError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(created.link);
      setCopied(true);
    } catch {
      setCopied(false); // the link is still selectable in the box
    }
  };

  const handleRevoke = async () => {
    setRevoking(true);
    setRevokeError(null);
    try {
      const updated = await revokeInvite(toRevoke._id);
      setData(invites.map((i) => (i._id === updated._id ? { ...i, ...updated } : i)));
      if (created && created.email === updated.email) setCreated(null);
    } catch (err) {
      setRevokeError(err);
    } finally {
      setRevoking(false);
      setToRevoke(null);
    }
  };

  let list;
  if (loading && !invites) list = <Loader text="Loading invites..." />;
  else if (error) list = <ErrorMessage error={error} onRetry={reload} />;
  else if (!invites || invites.length === 0) list = <p className="hint">No invites yet.</p>;
  else {
    list = (
      <div className="table-wrap">
        <table className="table-stack">
          <thead>
            <tr>
              <th scope="col">Email</th>
              <th scope="col">Status</th>
              <th scope="col">Invited by</th>
              <th scope="col">Sent</th>
              <th scope="col">Expires / used</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {invites.map((i) => (
              <tr key={i._id}>
                <td data-label="Email">{i.email}</td>
                <td data-label="Status">
                  <StatusBadge status={i.status} />
                </td>
                <td data-label="Invited by">{i.invitedBy?.name || '—'}</td>
                <td data-label="Sent">{formatDateTime(i.createdAt)}</td>
                <td data-label="Expires / used">
                  {i.status === 'USED'
                    ? `Used ${formatDateTime(i.usedAt)}${i.usedBy ? ` by ${i.usedBy.name}` : ''}`
                    : i.status === 'REVOKED'
                      ? `Revoked ${formatDateTime(i.revokedAt)}`
                      : formatDateTime(i.expiresAt)}
                </td>
                <td data-label="Actions">
                  {i.status === 'PENDING' ? (
                    <button type="button" className="btn btn-small btn-danger" onClick={() => setToRevoke(i)}>
                      Revoke
                    </button>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <>
      <div className="page-header">
        <h1>Admins</h1>
      </div>

      <section className="card">
        <h2>Invite a new admin</h2>
        <p className="hint">
          You get a one-time link to send them. It works once, only for that email, and expires after 48 hours.
        </p>
        <form onSubmit={handleInvite} noValidate className="invite-form">
          <Field id="invite-email" label="Their email" error={emailError}>
            <input
              type="email"
              autoComplete="off"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError('');
              }}
            />
          </Field>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Creating...' : 'Create invite link'}
          </button>
        </form>
        <ErrorMessage error={submitError} />

        {created && (
          <div className="alert alert-success" role="status">
            <p className="alert-title">Invite link for {created.email}</p>
            <div className="invite-link-row">
              <input
                readOnly
                value={created.link}
                aria-label="Invite link"
                onFocus={(e) => e.target.select()}
              />
              <button type="button" className="btn btn-small" onClick={handleCopy}>
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p>
              Send it to them yourself. It is shown only now, and works until {formatDateTime(created.expiresAt)}.
            </p>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Invites</h2>
        <ErrorMessage error={revokeError} />
        {list}
      </section>

      <ConfirmDialog
        open={Boolean(toRevoke)}
        title="Revoke this invite?"
        message={toRevoke ? `The link for ${toRevoke.email} will stop working.` : ''}
        confirmLabel="Revoke invite"
        danger
        busy={revoking}
        onConfirm={handleRevoke}
        onCancel={() => setToRevoke(null)}
      />
    </>
  );
}
