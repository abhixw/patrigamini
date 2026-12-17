import { cloneElement, isValidElement } from 'react';

// A labelled form field with a hint or error message underneath.
// It adds the accessibility attributes to the input itself, so every form gets them:
// - id links the <label> to the input
// - aria-invalid marks the input as wrong when there is an error
// - aria-describedby makes screen readers read the error (or hint) with the input
export default function Field({ id, label, error, hint, children, className = '' }) {
  const messageId = error || hint ? `${id}-message` : undefined;

  const control = isValidElement(children)
    ? cloneElement(children, {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': messageId,
      })
    : children;

  return (
    <div className={`field ${error ? 'has-error' : ''} ${className}`}>
      <label htmlFor={id}>{label}</label>
      {control}
      {error && (
        <small className="field-error" id={messageId}>
          {error}
        </small>
      )}
      {hint && !error && (
        <small className="hint" id={messageId}>
          {hint}
        </small>
      )}
    </div>
  );
}
