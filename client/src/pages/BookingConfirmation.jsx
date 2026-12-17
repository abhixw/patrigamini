import { Link, useLocation, useParams } from 'react-router-dom';
import BookingDetails from '../components/BookingDetails';
import Loader from '../components/Loader';
import ErrorMessage from '../components/ErrorMessage';
import useAsync from '../hooks/useAsync';
import { getBookingByPnr } from '../api/bookings';

export default function BookingConfirmation() {
  const { pnr } = useParams();
  const location = useLocation();
  const justBooked = Boolean(location.state?.justBooked);

  const { data: booking, error, loading, reload } = useAsync(() => getBookingByPnr(pnr), [pnr]);

  if (loading) return <Loader text="Loading booking..." />;
  if (error) return <ErrorMessage error={error} onRetry={error.status === 404 ? null : reload} />;

  return (
    <>
      {justBooked && (
        <div className="alert alert-success" role="status">
          <p className="alert-title">Booking confirmed!</p>
          <p>Save your PNR number to check the status or cancel later.</p>
        </div>
      )}
      <h1>Booking details</h1>
      <BookingDetails booking={booking} />
      <div className="form-actions">
        <Link to={`/pnr?pnr=${booking.pnr}`} className="btn">
          Check status / cancel
        </Link>
        <Link to="/" className="btn btn-primary">
          Book another ticket
        </Link>
      </div>
    </>
  );
}
