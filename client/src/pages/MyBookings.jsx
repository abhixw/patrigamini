import { Link } from 'react-router-dom';
import ErrorMessage from '../components/ErrorMessage';
import Loader from '../components/Loader';
import StatusBadge from '../components/StatusBadge';
import useAsync from '../hooks/useAsync';
import { getMyBookings } from '../api/bookings';
import { CLASS_LABELS, formatFare } from '../utils/format';
import { formatJourneyDate } from '../utils/date';
import { bookedStretch } from '../utils/route';

export default function MyBookings() {
  const { data: bookings, error, loading, reload } = useAsync(getMyBookings, []);

  let content;
  if (loading) {
    content = <Loader text="Loading your bookings..." />;
  } else if (error) {
    content = <ErrorMessage error={error} onRetry={reload} />;
  } else if (bookings.length === 0) {
    content = (
      <div className="card empty-state">
        <h2>No bookings yet</h2>
        <p>Your tickets will appear here after you book.</p>
        <Link to="/" className="btn btn-primary">
          Search trains
        </Link>
      </div>
    );
  } else {
    content = (
      <div className="table-wrap card">
        <table className="table-stack">
          <thead>
            <tr>
              <th>PNR</th>
              <th>Train</th>
              <th>Journey date</th>
              <th>Class</th>
              <th>Passengers</th>
              <th>Fare</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => ({ ...b, ...bookedStretch(b) })).map((b) => (
              <tr key={b.pnr}>
                <td data-label="PNR">
                  <div>
                    <Link to={`/pnr?pnr=${b.pnr}`}>{b.pnr}</Link>
                    {b.journey && (
                      <div className="meta">
                        Journey{' '}
                        <Link to={`/journey/${b.journey.reference}`}>{b.journey.reference}</Link>
                      </div>
                    )}
                  </div>
                </td>
                <td data-label="Train">
                  {/* One wrapper, so the cell stays one block when the table stacks on phones */}
                  {b.train ? (
                    <div>
                      {b.train.trainNumber} {b.train.name}
                      <div className="meta">
                        {b.from} → {b.to}
                      </div>
                    </div>
                  ) : (
                    'Train no longer listed'
                  )}
                </td>
                <td data-label="Journey date" className="nowrap">{formatJourneyDate(b.boardingDate)}</td>
                <td data-label="Class">{CLASS_LABELS[b.classType] || b.classType}</td>
                <td data-label="Passengers">{b.passengers.length}</td>
                <td data-label="Fare" className="nowrap">{formatFare(b.totalFare)}</td>
                <td data-label="Status">
                  <StatusBadge status={b.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <>
      <h1>My bookings</h1>
      {content}
    </>
  );
}
