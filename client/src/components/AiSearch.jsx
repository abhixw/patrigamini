import { useState } from 'react';
import { aiSearch } from '../api/ai';
import { CLASS_LABELS } from '../utils/format';
import { formatJourneyDate } from '../utils/date';

const EXAMPLES = [
  'Delhi to Mumbai this Saturday for 2 people in 3AC',
  'Cheapest way from Bangalore to Udaipur next Monday, at most 2 changes',
  'Calcutta to Ahmedabad next Monday, sleeper',
];

const FIELD_NAMES = { from: 'where you are leaving from', to: 'your destination', date: 'the date' };

// Natural-language search: the server asks Claude to turn the sentence into search fields.
// A complete answer goes straight to the results; a partial one fills in the form below.
export default function AiSearch({ onComplete, onPartial }) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [partial, setPartial] = useState(null);

  const run = async (text) => {
    const trimmed = text.trim();
    if (trimmed.length < 3) {
      setError('Describe your journey, for example "Delhi to Mumbai this Saturday".');
      return;
    }
    setLoading(true);
    setError('');
    setPartial(null);
    try {
      const result = await aiSearch(trimmed);
      if (result.complete) {
        onComplete(result, trimmed);
      } else {
        setPartial(result);
        onPartial(result);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    run(query);
  };

  return (
    <form className="card ai-search" onSubmit={handleSubmit} noValidate>
      <label htmlFor="ai-query" className="ai-label">
        <span className="ai-tag">AI</span> Describe your trip in plain English
      </label>
      <div className="ai-row">
        <input
          id="ai-query"
          value={query}
          maxLength={200}
          placeholder="e.g. Bombay to Delhi this Saturday for 2 people in 3AC"
          onChange={(e) => setQuery(e.target.value)}
          aria-describedby="ai-help"
          disabled={loading}
        />
        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? 'Thinking...' : 'Find trains'}
        </button>
      </div>
      <div id="ai-help" className="ai-examples">
        Try:{' '}
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            className="chip"
            disabled={loading}
            onClick={() => {
              setQuery(example);
              run(example);
            }}
          >
            {example}
          </button>
        ))}
      </div>

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {partial && (
        <div className="alert alert-info" role="status">
          <p className="alert-title">
            Almost there. Please add {partial.missing.map((f) => FIELD_NAMES[f]).join(' and ')} in
            the form below.
          </p>
          <p>
            Understood so far:{' '}
            {[
              partial.from && `from ${partial.from}`,
              partial.to && `to ${partial.to}`,
              partial.date && formatJourneyDate(partial.date),
              partial.passengers && `${partial.passengers} passenger(s)`,
              partial.classType && CLASS_LABELS[partial.classType],
            ]
              .filter(Boolean)
              .join(', ') || 'nothing yet'}
          </p>
        </div>
      )}
    </form>
  );
}
