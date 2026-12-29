import { useState } from 'react';
import Field from './Field';
import ErrorMessage from './ErrorMessage';
import { fieldErrorsFromApi } from '../utils/format';

const EMAIL_REGEX = /^\S+@\S+\.\S+$/;

// Same rules as the server, checked here first so the visitor gets instant feedback.
const validate = (values, isRegister, withInviteCode) => {
  const errors = {};
  if (isRegister) {
    const name = values.name.trim();
    if (name.length < 2 || name.length > 50) errors.name = 'Name must be 2 to 50 characters';
  }
  if (!EMAIL_REGEX.test(values.email.trim())) errors.email = 'Enter a valid email address';
  if (!values.password) {
    errors.password = 'Password is required';
  } else if (isRegister) {
    if (values.password.length < 8 || values.password.length > 72) {
      errors.password = 'Password must be 8 to 72 characters';
    } else if (!/[A-Za-z]/.test(values.password) || !/\d/.test(values.password)) {
      errors.password = 'Password must contain a letter and a number';
    }
    if (values.confirm !== values.password) errors.confirm = 'Passwords do not match';
  }
  if (withInviteCode && !values.inviteCode.trim()) errors.inviteCode = 'Admin invite code is required';
  return errors;
};

// Login and register form, used by the user portal and the admin portal.
// onSubmit receives { name?, email, password, inviteCode? } and throws the API error on failure.
// withInviteCode adds the admin invite code field (admin sign-up only).
// fixedEmail shows an email that can't be changed (an invite is for one email only).
export default function AuthForm({
  mode = 'login',
  submitLabel,
  onSubmit,
  idPrefix = 'auth',
  withInviteCode = false,
  fixedEmail,
  disabled = false,
}) {
  const isRegister = mode === 'register';
  const [values, setValues] = useState({ name: '', email: fixedEmail || '', password: '', confirm: '', inviteCode: '' });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => {
    setValues((prev) => ({ ...prev, [field]: event.target.value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validate(values, isRegister, withInviteCode);
    setErrors(found);
    setSubmitError(null);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      const { name, email, password, inviteCode } = values;
      const data = isRegister ? { name: name.trim(), email: email.trim(), password } : { email: email.trim(), password };
      if (withInviteCode) data.inviteCode = inviteCode.trim();
      await onSubmit(data);
    } catch (err) {
      setErrors(fieldErrorsFromApi(err.details));
      setSubmitError(err);
      // Never keep a rejected password or invite code in the form.
      setValues((prev) => ({ ...prev, password: '', confirm: '', inviteCode: '' }));
      setSubmitting(false);
    }
  };

  const id = (field) => `${idPrefix}-${field}`;

  return (
    <form onSubmit={handleSubmit} noValidate className="auth-form">
      <ErrorMessage error={submitError && !submitError.details?.length ? submitError : null} />

      {isRegister && (
        <Field id={id('name')} label="Full name" error={errors.name}>
          <input autoComplete="name" value={values.name} onChange={update('name')} />
        </Field>
      )}
      <Field
        id={id('email')}
        label="Email"
        error={errors.email}
        hint={fixedEmail ? 'This invite is for this email only' : undefined}
      >
        <input
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={update('email')}
          readOnly={Boolean(fixedEmail)}
        />
      </Field>
      <Field
        id={id('password')}
        label="Password"
        error={errors.password}
        hint={isRegister ? 'At least 8 characters, with a letter and a number' : undefined}
      >
        <input
          type="password"
          autoComplete={isRegister ? 'new-password' : 'current-password'}
          value={values.password}
          onChange={update('password')}
        />
      </Field>
      {isRegister && (
        <Field id={id('confirm')} label="Confirm password" error={errors.confirm}>
          <input
            type="password"
            autoComplete="new-password"
            value={values.confirm}
            onChange={update('confirm')}
          />
        </Field>
      )}

      {withInviteCode && (
        <Field
          id={id('inviteCode')}
          label="Admin invite code"
          error={errors.inviteCode}
          hint="Given to you by the person who runs this server"
        >
          <input type="password" autoComplete="off" value={values.inviteCode} onChange={update('inviteCode')} />
        </Field>
      )}

      <button type="submit" className="btn btn-primary btn-block" disabled={submitting || disabled}>
        {submitting ? 'Please wait...' : submitLabel}
      </button>
    </form>
  );
}
