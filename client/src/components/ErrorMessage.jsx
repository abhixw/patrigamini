// Shows an error from the API (or any Error). Field details are listed when present,
// and a retry button is shown if onRetry is given.
export default function ErrorMessage({ error, onRetry }) {
  if (!error) return null;
  const message = typeof error === 'string' ? error : error.message;
  const details = typeof error === 'string' ? [] : error.details || [];

  return (
    <div className="alert alert-error" role="alert">
      <p className="alert-title">{message}</p>
      {details.length > 0 && (
        <ul>
          {details.map((d, i) => (
            <li key={`${d.path}-${i}`}>{d.message}</li>
          ))}
        </ul>
      )}
      {onRetry && (
        <button type="button" className="btn btn-small" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
