import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import ConfirmDialog from '../components/ConfirmDialog';
import ErrorMessage from '../components/ErrorMessage';
import JourneyLegs from '../components/JourneyLegs';
import Loader from '../components/Loader';
import PassengerTable from '../components/PassengerTable';
import StatusBadge from '../components/StatusBadge';
import useAsync from '../hooks/useAsync';
import { cancelJourney, getJourney } from '../api/journeys';
import { CLASS_LABELS, formatFare } from '../utils/format';
import { formatDateTime, isoFromApiDate, todayIso } from '../utils/date';

const minutesOf = (date, time) => {
  const [h, m] = time.split(':').map(Number);
  return new Date(date).getTime() / 60000 + h * 60 + m;
};

// A booked journey: every train with its PNR. Also where the whole journey is cancelled.
export default function JourneyDetails() {
  const { reference } = useParams();
  const location = useLocation();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const { data: journey, error, loading, reload, setData } = useAsync(() => getJourney(reference), [reference]);

  if (loading) return <Loader text="Loading journey..." />;
  if (error) return <ErrorMessage error={error} onRetry={error.status === 404 ? null : reload} />;

  const { bookings } = journey;
  const confirmed = journey.status === 'CONFIRMED';
  const canCancel = confirmed && isoFromApiDate(journey.boardingDate) >= todayIso();

  const handleCancel = async () => {
    setCancelling(true);
    setCancelError(null);
    try {
      setData(await cancelJourney(reference));
    } catch (err) {
      setCancelError(err);
      reload(); // e.g. 409: it was already cancelled elsewhere, so show the latest status
    } finally {
      setCancelling(false);
      setConfirmOpen(false);
    }
  };

  return (
    <>
      {confirmed && location.state?.justBooked && (
        <div className="alert alert-success" role="status">
          <p className="alert-title">Journey confirmed!</p>
          <p>All {bookings.length} trains are booked. You can find this page again in My bookings.</p>
        </div>
      )}
      {journey.status === 'CANCELLED' && (
        <div className="alert alert-info" role="status">
          This journey is cancelled, and the seats on all its trains have been released.
        </div>
      )}
      <ErrorMessage error={cancelError} />
      <h1>Journey details</h1>
      <article className="card">
        <div className="pnr-box">
          <div className="pnr-label">Journey reference</div>
          <div className="pnr-value">{journey.reference}</div>
          <StatusBadge status={journey.status} />
        </div>
        <dl className="details-grid">
          <div>
            <dt>Route</dt>
            <dd>
              {journey.from} → {journey.to}
            </dd>
          </div>
          <div>
            <dt>Class</dt>
            <dd>{CLASS_LABELS[journey.classType] || journey.classType}</dd>
          </div>
          <div>
            <dt>Total fare</dt>
            <dd>{formatFare(journey.totalFare)}</dd>
          </div>
          <div>
            <dt>Contact phone</dt>
            <dd>{journey.contactPhone}</dd>
          </div>
          <div>
            <dt>Booked on</dt>
            <dd>{formatDateTime(journey.createdAt)}</dd>
          </div>
          {journey.cancelledAt && (
            <div>
              <dt>Cancelled on</dt>
              <dd>{formatDateTime(journey.cancelledAt)}</dd>
            </div>
          )}
        </dl>

        <h2>Trains</h2>
        <JourneyLegs
          legs={bookings.map((b, i) => {
            const previous = bookings[i - 1];
            return {
              key: b.pnr,
              pnr: b.pnr,
              trainNumber: b.train?.trainNumber,
              trainName: b.train?.name || 'Train no longer listed',
              from: b.fromStation,
              to: b.toStation,
              departureTime: b.departureTime,
              departureDate: b.boardingDate,
              arrivalTime: b.arrivalTime,
              arrivalDate: b.arrivalDate,
              fare: b.totalFare,
              waitMinutes: previous
                ? minutesOf(b.boardingDate, b.departureTime) - minutesOf(previous.arrivalDate, previous.arrivalTime)
                : null,
            };
          })}
        />

        <h2 className="spaced-title">Passengers</h2>
        <PassengerTable passengers={journey.passengers} />
      </article>

      <div className="form-actions">
        <Link to="/my-bookings" className="btn">
          My bookings
        </Link>
        {canCancel && (
          <button type="button" className="btn btn-danger" onClick={() => setConfirmOpen(true)}>
            Cancel whole journey
          </button>
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Cancel this journey?"
        message={`All ${bookings.length} trains of journey ${reference} will be cancelled for all passengers. This cannot be undone.`}
        confirmLabel="Yes, cancel journey"
        danger
        busy={cancelling}
        onConfirm={handleCancel}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
