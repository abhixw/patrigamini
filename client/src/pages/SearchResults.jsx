import { useNavigate, useSearchParams } from 'react-router-dom';
import SearchForm from '../components/SearchForm';
import TrainCard from '../components/TrainCard';
import JourneyPlanner from '../components/JourneyPlanner';
import Loader from '../components/Loader';
import ErrorMessage from '../components/ErrorMessage';
import useAsync from '../hooks/useAsync';
import { searchTrains } from '../api/trains';
import { searchJourneys } from '../api/journeys';
import ResponseTime from '../components/ResponseTime';
import { formatJourneyDate } from '../utils/date';
import { optionsFromParams, withOptions } from '../utils/journeyOptions';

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
  const trains = result?.data || [];

  // The journey planner's settings live in the URL. The sort tab is not part of the request:
  // one answer holds every ranking, so switching tabs is instant.
  const options = optionsFromParams(params);
  const { classType, changes, wait, budget, soldOut } = options;
  const journeySearch = useAsync(
    () =>
      hasQuery
        ? searchJourneys({
            from,
            to,
            date,
            classType,
            passengers: options.passengers,
            maxChanges: changes,
            maxWaitMinutes: wait * 60,
            maxBudget: budget,
            onlyAvailable: !soldOut,
          })
        : Promise.resolve(null),
    [from, to, date, classType, options.passengers, changes, wait, budget, soldOut],
  );

  // A new place or date keeps the planner's settings, but not the sentence given to the AI.
  const handleSearch = (values) => {
    const next = new URLSearchParams(params);
    Object.entries(values).forEach(([key, value]) => next.set(key, value));
    next.delete('q');
    navigate(`/search?${next}`);
  };
  // Starts from the address bar, not `params`: leaving the budget field by choosing another
  // setting makes two changes before the next render, and the second must not undo the first.
  const handleOptions = (patch) => {
    const current = new URLSearchParams(window.location.search);
    navigate(`/search?${withOptions(current, patch)}`, { replace: true });
  };

  let trainList = null;
  if (loading) {
    trainList = <Loader text="Searching trains..." />;
  } else if (error) {
    trainList = <ErrorMessage error={error} onRetry={reload} />;
  } else if (trains.length > 0) {
    trainList = (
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
      {hasQuery ? (
        <>
          {trainList}
          <JourneyPlanner
            key={`planner|${from}|${to}|${date}`}
            search={journeySearch}
            options={options}
            onChange={handleOptions}
            listedTrainIds={new Set(trains.map((train) => train._id))}
          />
        </>
      ) : (
        <p className="empty-state">Enter your journey details to search for trains.</p>
      )}
    </>
  );
}
