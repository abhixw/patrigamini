import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import BookingForm from '../components/BookingForm';
import Loader from '../components/Loader';
import ErrorMessage from '../components/ErrorMessage';
import useAsync from '../hooks/useAsync';
import usePassengerForm, { MAX_PASSENGERS } from '../hooks/usePassengerForm';
import { forgetAvailability, getAvailability } from '../api/trains';
import { createBooking } from '../api/bookings';
import { quoteJourney } from '../api/journeys';
import { CLASS_LABELS, formatFare } from '../utils/format';
import { formatJourneyDate } from '../utils/date';

// Loads the train and the seats left in the chosen class on the chosen date: one request,
// usually already prefetched when the "Book" button was pointed at (see api/trains).
// For part of a train's route (from and to given, from the journey planner) the live quote
// gives the fare, seats and times of just that stretch; date is then the day of boarding.
const loadJourney = async (trainId, date, classType, stretch) => {
  if (stretch) {
    const quote = await quoteJourney({ classType, passengers: 1, segments: [{ trainId, date, ...stretch }] });
    const [segment] = quote.segments;
    return {
      train: {
        trainNumber: segment.trainNumber,
        name: segment.trainName,
        source: segment.from.station,
        destination: segment.to.station,
        departureTime: segment.departureAt.time,
        arrivalTime: segment.arrivalAt.time,
      },
      arrivalDate: segment.arrivalAt.date,
      fare: segment.fare,
      availableSeats: segment.seatsLeft,
    };
  }
  const train = await getAvailability(trainId, date);
  const trainClass = train.classes.find((c) => c.type === classType);
  if (!trainClass) throw new Error(`This train has no ${classType} class.`);
  return { train, fare: trainClass.fare, availableSeats: trainClass.availableSeats };
};

export default function BookTicket() {
  const { trainId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const date = params.get('date') || '';
  const classType = params.get('class') || '';
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const stretch = from && to ? { from, to } : null;
  const {
    data: journey,
    error,
    loading,
    reload,
  } = useAsync(() => loadJourney(trainId, date, classType, stretch), [trainId, date, classType, from, to]);

  const form = usePassengerForm(params.get('passengers'));
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (!date || !classType) {
    return <ErrorMessage error="Journey details are missing. Please start from the search page." />;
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

  const { train, fare, availableSeats, arrivalDate } = journey;
  const maxPassengers = Math.min(MAX_PASSENGERS, availableSeats);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitError(null);

    const travellers = form.validate();
    if (!travellers) return;

    setSubmitting(true);
    try {
      const booking = await createBooking({
        trainId,
        journeyDate: date,
        ...stretch,
        classType,
        ...travellers,
      });
      forgetAvailability(trainId, date); // seat counts changed
      navigate(`/booking/${booking.pnr}`, { state: { justBooked: true } });
    } catch (err) {
      setSubmitting(false);
      if (err.status === 409) {
        setSubmitError('Seats just sold out, please choose another class or date.');
        forgetAvailability(trainId, date);
        reload(); // refresh the seat count shown above
      } else {
        form.showApiErrors(err.details);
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
              {arrivalDate && arrivalDate !== date && ` (${formatJourneyDate(arrivalDate)})`}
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
        <BookingForm
          form={form}
          maxPassengers={maxPassengers}
          fare={fare}
          error={submitError}
          submitting={submitting}
          submitLabel="Confirm booking"
          onSubmit={handleSubmit}
        />
      )}
    </>
  );
}
