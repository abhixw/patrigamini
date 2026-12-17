import { Link } from 'react-router-dom';
import ErrorMessage from '../components/ErrorMessage';
import Loader from '../components/Loader';
import StatusBadge from '../components/StatusBadge';
import useAsync from '../hooks/useAsync';
import { getMyBookings } from '../api/bookings';
import { CLASS_LABELS, formatFare } from '../utils/format';
import { formatJourneyDate } from '../utils/date';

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
        <table>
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
            {bookings.map((b) => (
              <tr key={b.pnr}>
                <td>
                  <Link to={`/pnr?pnr=${b.pnr}`}>{b.pnr}</Link>
                </td>
                <td>
                  {b.train ? (
                    <>
                      {b.train.trainNumber} {b.train.name}
                      <div className="meta">
                        {b.train.source} → {b.train.destination}
                      </div>
                    </>
                  ) : (
                    'Train no longer listed'
                  )}
                </td>
                <td className="nowrap">{formatJourneyDate(b.journeyDate)}</td>
                <td>{CLASS_LABELS[b.classType] || b.classType}</td>
                <td>{b.passengers.length}</td>
                <td className="nowrap">{formatFare(b.totalFare)}</td>
                <td>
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
