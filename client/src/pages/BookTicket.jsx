import { useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import PassengerForm, { emptyPassenger, validatePassengers } from '../components/PassengerForm';
import Field from '../components/Field';
import Loader from '../components/Loader';
import ErrorMessage from '../components/ErrorMessage';
import useAsync from '../hooks/useAsync';
import { getTrain, searchTrains } from '../api/trains';
import { createBooking } from '../api/bookings';
import { CLASS_LABELS, fieldErrorsFromApi, formatFare, toPhoneDigits } from '../utils/format';
import { formatJourneyDate } from '../utils/date';

const MAX_PASSENGERS = 6;

// Loads the train and the seats left in the chosen class on the chosen date.
const loadJourney = async (trainId, date, classType) => {
  const train = await getTrain(trainId);
  const trainClass = train.classes.find((c) => c.type === classType);
  if (!trainClass) throw new Error(`This train has no ${classType} class.`);

  const results = await searchTrains({ from: train.source, to: train.destination, date });
  const match = results.find((t) => t._id === train._id);
  if (!match) throw new Error('This train does not run on the selected date.');

  const { availableSeats } = match.classes.find((c) => c.type === classType);
  return { train, fare: trainClass.fare, availableSeats };
};

export default function BookTicket() {
  const { trainId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const date = params.get('date') || '';
  const classType = params.get('class') || '';
  // From AI search: start with that many passenger rows (1-6).
  const initialRows = Math.min(Math.max(Number(params.get('passengers')) || 1, 1), MAX_PASSENGERS);

  const { data: journey, error, loading, reload } = useAsync(
    () => loadJourney(trainId, date, classType),
    [trainId, date, classType]
  );

  // Each row gets a stable key, so removing a row doesn't shift the typed values around.
  const nextKey = useRef(1);
  const newRow = () => ({ ...emptyPassenger(), key: nextKey.current++ });
  const [passengers, setPassengers] = useState(() => Array.from({ length: initialRows }, newRow));
  const [contactPhone, setContactPhone] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (!date || !classType) {
    return (
      <ErrorMessage error="Journey details are missing. Please start from the search page." />
    );
  }
  if (loading) return <Loader text="Loading journey details..." />;
  if (error) {
    return (
      <>
        <ErrorMessage error={error} onRetry={reload} />
        <Link to="/">Back to search</Link>
      </>
    );
  }

  const { train, fare, availableSeats } = journey;
  const maxPassengers = Math.min(MAX_PASSENGERS, availableSeats);

  const updatePassenger = (index, field, value) => {
    setPassengers((prev) => prev.map((p, i) => (i === index ? { ...p, [field]: value } : p)));
    setFieldErrors((prev) => ({ ...prev, [`passengers.${index}.${field}`]: undefined }));
  };
  const addPassenger = () => setPassengers((prev) => [...prev, newRow()]);
  const removePassenger = (index) => {
    setPassengers((prev) => prev.filter((_, i) => i !== index));
    setFieldErrors({}); // indexes shift, so old messages would point at the wrong rows
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitError(null);

    const errors = validatePassengers(passengers, contactPhone);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const booking = await createBooking({
        trainId,
        journeyDate: date,
        classType,
        contactPhone: contactPhone.trim(),
        passengers: passengers.map((p) => ({
          name: p.name.trim(),
          age: Number(p.age),
          gender: p.gender,
        })),
      });
      navigate(`/booking/${booking.pnr}`, { state: { justBooked: true } });
    } catch (err) {
      setSubmitting(false);
      if (err.status === 409) {
        setSubmitError('Seats just sold out, please choose another class or date.');
        reload(); // refresh the seat count shown above
      } else {
        setFieldErrors(fieldErrorsFromApi(err.details));
        setSubmitError(err);
      }
    }
  };

  return (
    <>
      <h1>Book ticket</h1>
      <section className="card">
        <h2 className="train-title">
          <span className="train-number">{train.trainNumber}</span>
          {train.name}
        </h2>
        <dl className="details-grid">
          <div>
            <dt>Route</dt>
            <dd>
              {train.source} → {train.destination}
            </dd>
          </div>
          <div>
            <dt>Journey date</dt>
            <dd>{formatJourneyDate(date)}</dd>
          </div>
          <div>
            <dt>Departure / arrival</dt>
            <dd>
              {train.departureTime} / {train.arrivalTime}
            </dd>
          </div>
          <div>
            <dt>Class</dt>
            <dd>{CLASS_LABELS[classType] || classType}</dd>
          </div>
          <div>
            <dt>Fare per passenger</dt>
            <dd>{formatFare(fare)}</dd>
          </div>
          <div>
            <dt>Seats available</dt>
            <dd>{availableSeats}</dd>
          </div>
        </dl>
      </section>

      {availableSeats === 0 ? (
        <div className="alert alert-info" role="status">
          This class is sold out on this date. <Link to="/">Search again</Link>
        </div>
      ) : (
        <form className="card" onSubmit={handleSubmit} noValidate>
          <ErrorMessage error={submitError} />
          <PassengerForm
            passengers={passengers}
            errors={fieldErrors}
            maxPassengers={maxPassengers}
            onChange={updatePassenger}
            onAdd={addPassenger}
            onRemove={removePassenger}
          />
          <div className="form-grid narrow">
            <Field
              id="contactPhone"
              label="Contact mobile number"
              error={fieldErrors.contactPhone}
              hint="10 digits, used for booking updates"
            >
              <input
                id="contactPhone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                value={contactPhone}
                onChange={(e) => {
                  setContactPhone(toPhoneDigits(e.target.value));
                  setFieldErrors((prev) => ({ ...prev, contactPhone: undefined }));
                }}
              />
            </Field>
          </div>
          <div className="form-actions">
            <span className="total">
              Estimated total: <strong>{formatFare(fare * passengers.length)}</strong>
            </span>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Booking...' : 'Confirm booking'}
            </button>
          </div>
          <p className="meta">The final fare is calculated by the server when the booking is made.</p>
        </form>
      )}
    </>
  );
}
