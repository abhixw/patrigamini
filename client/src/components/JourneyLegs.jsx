import { formatFare } from '../utils/format';
import { formatDuration } from '../utils/route';
import { formatJourneyDate } from '../utils/date';

// The trains of a journey in travel order, with each change in between. Used before booking
// (from a quote) and after (from the bookings, then each leg also has a pnr).
export default function JourneyLegs({ legs }) {
  return (
    <ol className="journey-legs">
      {legs.map((leg, index) => (
        <li key={leg.key}>
          {index > 0 && (
            <div className="journey-change">
              Change at <strong>{leg.from}</strong>
              {leg.waitMinutes !== null && ` · ${formatDuration(leg.waitMinutes)} wait`}
            </div>
          )}
          <div className="journey-leg">
            <div className="journey-leg-train">
              <span className="train-number">{leg.trainNumber}</span>
              <span className="journey-leg-name">{leg.trainName}</span>
            </div>
            <div className="journey-leg-route">
              <span>
                <strong>{leg.departureTime}</strong> {leg.from}{' '}
                <span className="meta">{formatJourneyDate(leg.departureDate)}</span>
              </span>
              <span aria-hidden="true">→</span>
              <span>
                <strong>{leg.arrivalTime}</strong> {leg.to}{' '}
                <span className="meta">{formatJourneyDate(leg.arrivalDate)}</span>
              </span>
            </div>
            <div className="journey-leg-book">
              {leg.pnr && (
                <span>
                  PNR <strong>{leg.pnr}</strong>
                </span>
              )}
              <span className="journey-leg-fare">{formatFare(leg.fare)}</span>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
