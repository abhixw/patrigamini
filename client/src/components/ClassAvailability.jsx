import { Link } from 'react-router-dom';
import { CLASS_LABELS, formatFare } from '../utils/format';
import { prefetchAvailability } from '../api/trains';

const LOW_SEATS = 10;

export default function ClassAvailability({ trainId, date, cls, passengers, preferred }) {
  const soldOut = cls.availableSeats === 0;
  let seatsClass = 'seats';
  if (soldOut) seatsClass += ' none';
  else if (cls.availableSeats <= LOW_SEATS) seatsClass += ' low';

  const bookParams = new URLSearchParams({ date, class: cls.type });
  if (passengers) bookParams.set('passengers', passengers);

  return (
    <div className={`class-option ${preferred ? 'preferred' : ''}`}>
      <div className="class-head">
        <strong>{CLASS_LABELS[cls.type] || cls.type}</strong>
        {preferred && <span className="ai-tag">Your pick</span>}
      </div>
      <span className="class-fare">
        {formatFare(cls.fare)} <small>per passenger</small>
      </span>
      <span className={seatsClass}>
        {soldOut ? 'Sold out' : `${cls.availableSeats} seats available`}
      </span>
      {soldOut ? (
        <button type="button" className="btn btn-small" disabled>
          Book
        </button>
      ) : (
        <Link
          className="btn btn-primary btn-small"
          to={`/book/${trainId}?${bookParams}`}
          // Start loading the booking page's data before the click lands.
          onPointerEnter={() => prefetchAvailability(trainId, date)}
          onFocus={() => prefetchAvailability(trainId, date)}
          onTouchStart={() => prefetchAvailability(trainId, date)}
        >
          Book
        </Link>
      )}
    </div>
  );
}
