import { Link } from 'react-router-dom';
import { CLASS_LABELS, formatFare } from '../utils/format';
import { changesText, formatDuration } from '../utils/route';
import { formatJourneyDate } from '../utils/date';
import { bookJourneyUrl } from '../utils/journeyLink';

const LOW_SEATS = 10;

// "07:00" with "+1" when it is a later day than the search date (full date in the tooltip).
function ClockTime({ at }) {
  return (
    <strong title={formatJourneyDate(at.date)}>
      {at.time}
      {at.dayOffset > 0 && <sup className="next-day">+{at.dayOffset}</sup>}
    </strong>
  );
}

function Seats({ segment }) {
  let className = 'seats';
  if (segment.seatsLeft === 0) className += ' none';
  else if (segment.seatsLeft <= LOW_SEATS) className += ' low';
  return (
    <span className={className}>
      {segment.seatsLeft === 0 ? 'Sold out' : `${segment.seatsLeft} seats`}
    </span>
  );
}

const bookTrainUrl = (segment, passengers) => {
  const params = new URLSearchParams({
    date: segment.departureAt.date, // the day this passenger boards
    class: segment.classType,
    from: segment.from.station,
    to: segment.to.station,
  });
  if (passengers > 1) params.set('passengers', passengers);
  return `/book/${segment.trainId}?${params}`;
};

// One journey: a summary line (times, duration, changes, fare) and the trains in order, with
// each change and its wait in between. badges: e.g. ['Cheapest', 'Fastest'].
export default function JourneyCard({ journey, passengers = 1, badges = [] }) {
  const { segments } = journey;
  const first = segments[0];
  const last = segments[segments.length - 1];
  const single = segments.length === 1;

  return (
    <article className={`card train-card journey-card${journey.available ? '' : ' unavailable'}`}>
      <div className="journey-summary">
        <div className="journey">
          <div className="journey-point">
            <ClockTime at={journey.departureAt} />
            <span className="meta">{first.from.station}</span>
          </div>
          <div className="journey-line" aria-label={`Journey time ${formatDuration(journey.durationMinutes)}`}>
            <span className="journey-duration">{formatDuration(journey.durationMinutes)}</span>
          </div>
          <div className="journey-point end">
            <ClockTime at={journey.arrivalAt} />
            <span className="meta">{last.to.station}</span>
          </div>
        </div>
        <div className="journey-price">
          <span className="class-fare">
            {formatFare(journey.fare)} <small>per passenger</small>
          </span>
          {passengers > 1 && <span className="meta">{formatFare(journey.totalFare)} for {passengers}</span>}
          {journey.available ? (
            <Link
              className="btn btn-small btn-primary"
              to={single ? bookTrainUrl(first, passengers) : bookJourneyUrl(journey, passengers)}
            >
              {single ? 'Book' : `Book all ${segments.length} trains`}
            </Link>
          ) : (
            <button type="button" className="btn btn-small" disabled>
              Book
            </button>
          )}
        </div>
      </div>

      <div className="journey-tags">
        <span className={`badge ${journey.changes === 0 ? 'badge-success' : 'badge-muted'}`}>
          {changesText(journey.changes)}
        </span>
        {journey.totalWaitMinutes > 0 && (
          <span className="meta">{formatDuration(journey.totalWaitMinutes)} waiting</span>
        )}
        {badges.map((badge) => (
          <span key={badge} className="badge badge-highlight">
            {badge}
          </span>
        ))}
        {!journey.available && <span className="badge badge-danger">Not enough seats</span>}
      </div>

      <ol className="journey-legs">
        {segments.map((segment, index) => (
          <li key={`${segment.trainId}-${segment.runDate}-${segment.from.stopIndex}`} className="journey-leg-item">
            {index > 0 && (
              <div className="journey-change">
                Change at <strong>{segment.from.station}</strong> · {formatDuration(journey.waits[index - 1].minutes)} wait
              </div>
            )}
            <div className="journey-leg">
              <div className="journey-leg-train">
                <span className="train-number">{segment.trainNumber}</span>
                {segment.trainNumber.startsWith('065') && <span className="badge badge-muted">Simulated</span>}
                <span className="journey-leg-name">{segment.trainName}</span>
                <span className="meta">{CLASS_LABELS[segment.classType] || segment.classType}</span>
              </div>
              <div className="journey-leg-route">
                <span>
                  <ClockTime at={segment.departureAt} /> {segment.from.station}
                </span>
                <span aria-hidden="true">→</span>
                <span>
                  <ClockTime at={segment.arrivalAt} /> {segment.to.station}
                </span>
                <span className="meta">{formatDuration(segment.durationMinutes)}</span>
              </div>
              <div className="journey-leg-book">
                {!single && <span className="journey-leg-fare">{formatFare(segment.fare)}</span>}
                <Seats segment={segment} />
              </div>
            </div>
          </li>
        ))}
      </ol>
    </article>
  );
}
