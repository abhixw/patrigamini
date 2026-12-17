import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import BookingForm from '../components/BookingForm';
import ErrorMessage from '../components/ErrorMessage';
import JourneyLegs from '../components/JourneyLegs';
import Loader from '../components/Loader';
import useAsync from '../hooks/useAsync';
import usePassengerForm, { MAX_PASSENGERS } from '../hooks/usePassengerForm';
import { bookJourney, quoteJourney } from '../api/journeys';
import { CLASS_LABELS, formatFare } from '../utils/format';
import { formatDuration } from '../utils/route';
import { segmentsFromParams } from '../utils/journeyLink';

// Books a journey of several trains in one step. The trains come from the URL; their fares,
// times and seats come from a live quote.
export default function BookJourney() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const segments = segmentsFromParams(params);
  const classType = params.get('class') || '';
  const form = usePassengerForm(params.get('passengers'));
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    data: quote,
    error,
    loading,
    reload,
  } = useAsync(
    // One passenger: the seats left on each train then limit the number of rows below.
    () => (segments && classType ? quoteJourney({ classType, passengers: 1, segments }) : Promise.resolve(null)),
    [params.toString()]
  );

  if (!segments || !classType) {
    return <ErrorMessage error="Journey details are missing. Please start from the search page." />;
  }
  if (loading) return <Loader text="Checking every train..." />;
  if (error) {
    return (
      <>
        <ErrorMessage error={error} onRetry={reload} />
        <Link to="/">Back to search</Link>
      </>
    );
  }

  const seatsOnEveryTrain = Math.min(...quote.segments.map((s) => s.seatsLeft));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitError(null);
    const travellers = form.validate();
    if (!travellers) return;

    setSubmitting(true);
    try {
      const journey = await bookJourney({ classType, segments, ...travellers });
      navigate(`/journey/${journey.reference}`, { state: { justBooked: true } });
    } catch (err) {
      setSubmitting(false);
      setSubmitError(err);
      if (err.status === 409) reload(); // refresh the seats shown above
      else form.showApiErrors(err.details);
    }
  };

  return (
    <>
      <h1>Book journey</h1>
      <section className="card">
        <h2>
          {quote.segments[0].from.station} → {quote.segments[quote.segments.length - 1].to.station}
        </h2>
        <dl className="details-grid">
          <div>
            <dt>Class</dt>
            <dd>{CLASS_LABELS[classType] || classType}</dd>
          </div>
          <div>
            <dt>Journey time</dt>
            <dd>{formatDuration(quote.durationMinutes)}</dd>
          </div>
          <div>
            <dt>Fare per passenger</dt>
            <dd>{formatFare(quote.fare)}</dd>
          </div>
          <div>
            <dt>Seats on every train</dt>
            <dd>{seatsOnEveryTrain}</dd>
          </div>
        </dl>
        <JourneyLegs
          legs={quote.segments.map((s, i) => ({
            key: `${s.trainId}-${s.runDate}-${s.from.stopIndex}`,
            trainNumber: s.trainNumber,
            trainName: s.trainName,
            from: s.from.station,
            to: s.to.station,
            departureTime: s.departureAt.time,
            departureDate: s.departureAt.date,
            arrivalTime: s.arrivalAt.time,
            arrivalDate: s.arrivalAt.date,
            fare: s.fare,
            waitMinutes: i > 0 ? quote.connections[i - 1].waitMinutes : null,
          }))}
        />
        <p className="meta">
          All the trains are booked together: if one has no seats left, nothing is booked. Each
          train gets its own PNR.
        </p>
      </section>

      {quote.bookable ? (
        <BookingForm
          form={form}
          maxPassengers={Math.min(MAX_PASSENGERS, seatsOnEveryTrain)}
          fare={quote.fare}
          error={submitError}
          submitting={submitting}
          submitLabel="Confirm journey"
          onSubmit={handleSubmit}
        />
      ) : (
        <div className="alert alert-info" role="status">
          <p className="alert-title">This journey can no longer be booked</p>
          <ul>
            {quote.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
          <Link to="/">Search again</Link>
        </div>
      )}
    </>
  );
}
