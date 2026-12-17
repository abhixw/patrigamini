import { useNavigate, useSearchParams } from 'react-router-dom';
import SearchForm from '../components/SearchForm';
import TrainCard from '../components/TrainCard';
import Loader from '../components/Loader';
import ErrorMessage from '../components/ErrorMessage';
import useAsync from '../hooks/useAsync';
import { searchTrains } from '../api/trains';
import ResponseTime from '../components/ResponseTime';
import { formatJourneyDate } from '../utils/date';

export default function SearchResults() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const date = params.get('date') || '';
  const hasQuery = Boolean(from && to && date);
  // Optional extras from AI search
  const aiQuery = params.get('q') || '';
  const passengers = params.get('passengers') || '';
  const preferredClass = params.get('class') || '';

  const {
    data: result,
    error,
    loading,
    reload,
  } = useAsync(
    () => (hasQuery ? searchTrains({ from, to, date }) : Promise.resolve({ data: [] })),
    [from, to, date],
  );
  const trains = result?.data;

  const handleSearch = (values) => navigate(`/search?${new URLSearchParams(values)}`);

  let content;
  if (!hasQuery) {
    content = <p className="empty-state">Enter your journey details to search for trains.</p>;
  } else if (loading) {
    content = <Loader text="Searching trains..." />;
  } else if (error) {
    content = <ErrorMessage error={error} onRetry={reload} />;
  } else if (trains.length === 0) {
    content = (
      <div className="empty-state">
        <h2>No trains found</h2>
        <p>No trains run on this route on this date. Try another date or route.</p>
      </div>
    );
  } else {
    content = (
      <>
        <p className="meta results-meta">
          <span>
            {trains.length} train{trains.length > 1 ? 's' : ''} from {from} to {to} on{' '}
            {formatJourneyDate(date)}
          </span>
          <ResponseTime totalMs={result.totalMs} serverMs={result.serverMs} />
        </p>
        {trains.map((train) => (
          <TrainCard
            key={train._id}
            train={train}
            date={date}
            passengers={passengers}
            preferredClass={preferredClass}
          />
        ))}
      </>
    );
  }

  return (
    <>
      <h1>Search results</h1>
      {aiQuery && (
        <p className="ai-note">
          <span className="ai-tag">AI</span> Showing results for “{aiQuery}”
          {passengers && ` · ${passengers} passenger(s)`}
          {preferredClass && ` · ${preferredClass} preferred`}
        </p>
      )}
      {/* key: re-create the form when the URL changes so it shows the current search */}
      <SearchForm
        key={`${from}|${to}|${date}`}
        initialValues={{ from, to, ...(date && { date }) }}
        onSearch={handleSearch}
        submitLabel="Modify search"
      />
      {content}
    </>
  );
}
