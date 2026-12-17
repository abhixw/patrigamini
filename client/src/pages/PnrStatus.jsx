import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import BookingDetails from '../components/BookingDetails';
import ConfirmDialog from '../components/ConfirmDialog';
import ErrorMessage from '../components/ErrorMessage';
import Field from '../components/Field';
import Loader from '../components/Loader';
import useAsync from '../hooks/useAsync';
import { cancelBooking, getBookingByPnr } from '../api/bookings';
import { isoFromApiDate, todayIso } from '../utils/date';
import { bookedStretch } from '../utils/route';

const PNR_REGEX = /^\d{10}$/;

export default function PnrStatus() {
  // The PNR lives in the URL (?pnr=...), so the page can be bookmarked and refreshed.
  const [params, setParams] = useSearchParams();
  const pnr = params.get('pnr') || '';
  const validPnr = PNR_REGEX.test(pnr);

  const [input, setInput] = useState(pnr);
  const [inputError, setInputError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const [notice, setNotice] = useState('');

  const { data: booking, error, loading, reload, setData } = useAsync(
    () => (validPnr ? getBookingByPnr(pnr) : Promise.resolve(null)),
    [pnr]
  );

  const handleLookup = (event) => {
    event.preventDefault();
    const value = input.trim();
    if (!PNR_REGEX.test(value)) {
      setInputError('PNR must be exactly 10 digits');
      return;
    }
    setInputError('');
    setCancelError(null);
    setNotice('');
    if (value === pnr) reload();
    else setParams({ pnr: value });
  };

  const handleCancel = async () => {
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await cancelBooking(pnr);
      setData(updated);
      setNotice('Your booking has been cancelled and the seats have been released.');
    } catch (err) {
      setCancelError(err);
      reload(); // e.g. 409: it was already cancelled elsewhere, so show the latest status
    } finally {
      setCancelling(false);
      setConfirmOpen(false);
    }
  };

  const canCancel =
    booking?.status === 'CONFIRMED' &&
    !booking.journey && // one train of a journey is only cancelled with the whole journey
    isoFromApiDate(bookedStretch(booking).boardingDate) >= todayIso();

  let result = null;
  if (validPnr && loading) {
    result = <Loader text="Looking up PNR..." />;
  } else if (error) {
    result =
      error.status === 404 ? (
        <div className="alert alert-info" role="alert">
          PNR not found in your bookings. Please check the number and try again.
        </div>
      ) : (
        <ErrorMessage error={error} onRetry={reload} />
      );
  } else if (booking) {
    result = (
      <>
        {notice && (
          <div className="alert alert-success" role="status">
            {notice}
          </div>
        )}
        <ErrorMessage error={cancelError} />
        <BookingDetails booking={booking} />
        {booking.journey && (
          <p>
            This train is part of journey{' '}
            <Link to={`/journey/${booking.journey.reference}`}>{booking.journey.reference}</Link>. See
            all its trains, or cancel the whole journey, there.
          </p>
        )}
        {canCancel && (
          <button type="button" className="btn btn-danger" onClick={() => setConfirmOpen(true)}>
            Cancel booking
          </button>
        )}
      </>
    );
  }

  return (
    <>
      <h1>PNR status</h1>
      <form className="card" onSubmit={handleLookup} noValidate>
        <div className="form-grid narrow">
          <Field id="pnr" label="PNR number" error={inputError} hint="The 10-digit number from your booking">
            <input
              id="pnr"
              inputMode="numeric"
              placeholder="e.g. 4829301756"
              value={input}
              onChange={(e) => {
                setInput(e.target.value.replace(/\D/g, '').slice(0, 10));
                setInputError('');
              }}
            />
          </Field>
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary">
            Check status
          </button>
        </div>
      </form>

      {result}

      <ConfirmDialog
        open={confirmOpen}
        title="Cancel this booking?"
        message={`PNR ${pnr} will be cancelled for all passengers. This cannot be undone.`}
        confirmLabel="Yes, cancel booking"
        danger
        busy={cancelling}
        onConfirm={handleCancel}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
