import { Link } from 'react-router-dom';
import { CLASS_LABELS, formatFare } from '../utils/format';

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
      <strong>
        {CLASS_LABELS[cls.type] || cls.type}
        {preferred && <span className="ai-tag">Your pick</span>}
      </strong>
      <span>{formatFare(cls.fare)} per passenger</span>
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
        >
          Book
        </Link>
      )}
    </div>
  );
}
