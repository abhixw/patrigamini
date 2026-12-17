import { Link } from 'react-router-dom';
import { CLASS_LABELS, formatFare } from '../utils/format';

const LOW_SEATS = 10;

export default function ClassAvailability({ trainId, date, cls }) {
  const soldOut = cls.availableSeats === 0;
  let seatsClass = 'seats';
  if (soldOut) seatsClass += ' none';
  else if (cls.availableSeats <= LOW_SEATS) seatsClass += ' low';

  return (
    <div className="class-option">
      <strong>{CLASS_LABELS[cls.type] || cls.type}</strong>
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
          to={`/book/${trainId}?date=${date}&class=${encodeURIComponent(cls.type)}`}
        >
          Book
        </Link>
      )}
    </div>
  );
}
