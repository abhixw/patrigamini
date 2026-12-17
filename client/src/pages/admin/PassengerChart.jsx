import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import ErrorMessage from '../../components/ErrorMessage';
import Field from '../../components/Field';
import Loader from '../../components/Loader';
import StatusBadge from '../../components/StatusBadge';
import useAsync from '../../hooks/useAsync';
import { listTrains } from '../../api/trains';
import { getPassengerChart } from '../../api/bookings';
import { formatDateTime, formatJourneyDate, todayIso } from '../../utils/date';

export default function PassengerChart() {
  // trainId and date live in the URL so a chart can be refreshed or shared.
  const [params, setParams] = useSearchParams();
  const trainId = params.get('trainId') || '';
  const date = params.get('date') || '';

  const [form, setForm] = useState({ trainId, date: date || todayIso() });
  const [formError, setFormError] = useState('');

  const trains = useAsync(() => listTrains(), []);
  const chart = useAsync(
    () => (trainId && date ? getPassengerChart({ trainId, date }) : Promise.resolve(null)),
    [trainId, date]
  );

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!form.trainId || !form.date) {
      setFormError('Choose a train and a date');
      return;
    }
    setFormError('');
    setParams({ trainId: form.trainId, date: form.date });
  };

  // One row per passenger (a booking can have up to 6).
  const rows = (chart.data || []).flatMap((booking) =>
    booking.passengers.map((p, i) => ({ booking, passenger: p, key: `${booking.pnr}-${i}` }))
  );
  const confirmedCount = rows.filter((r) => r.booking.status === 'CONFIRMED').length;

  let result = null;
  if (trainId && date) {
    if (chart.loading) result = <Loader text="Loading chart..." />;
    else if (chart.error) result = <ErrorMessage error={chart.error} onRetry={chart.reload} />;
    else if (rows.length === 0) {
      result = <p className="empty-state">No bookings for this train on {formatJourneyDate(date)}.</p>;
    } else {
      result = (
        <>
          <p className="meta">
            {chart.data.length} booking(s), {confirmedCount} confirmed passenger(s) on{' '}
            {formatJourneyDate(date)}
          </p>
          <div className="table-wrap">
            <table className="table-stack">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">PNR</th>
                  <th scope="col">Passenger</th>
                  <th scope="col">Age</th>
                  <th scope="col">Gender</th>
                  <th scope="col">Class</th>
                  <th scope="col">Phone</th>
                  <th scope="col">Booked by</th>
                  <th scope="col">Status</th>
                  <th scope="col">Booked at</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ booking, passenger, key }, i) => (
                  <tr key={key}>
                    <td data-label="#">{i + 1}</td>
                    <td data-label="PNR">{booking.pnr}</td>
                    <td data-label="Passenger">{passenger.name}</td>
                    <td data-label="Age">{passenger.age}</td>
                    <td data-label="Gender">{passenger.gender}</td>
                    <td data-label="Class">{booking.classType}</td>
                    <td data-label="Phone">{booking.contactPhone}</td>
                    <td data-label="Booked by">{booking.user ? booking.user.email : '—'}</td>
                    <td data-label="Status">
                      <StatusBadge status={booking.status} />
                    </td>
                    <td data-label="Booked at">{formatDateTime(booking.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      );
    }
  }

  return (
    <>
      <h1>Passenger chart</h1>
      <form className="card" onSubmit={handleSubmit} noValidate>
        {trains.error && <ErrorMessage error={trains.error} onRetry={trains.reload} />}
        <div className="form-grid">
          <Field id="trainId" label="Train" error={formError && !form.trainId ? formError : ''}>
            <select
              id="trainId"
              value={form.trainId}
              onChange={(e) => setForm((prev) => ({ ...prev, trainId: e.target.value }))}
              disabled={trains.loading}
            >
              <option value="">{trains.loading ? 'Loading trains...' : 'Select a train'}</option>
              {(trains.data || []).map((t) => (
                <option key={t._id} value={t._id}>
                  {t.trainNumber} {t.name} ({t.source} → {t.destination})
                </option>
              ))}
            </select>
          </Field>
          <Field id="chartDate" label="Journey date" error={formError && !form.date ? formError : ''}>
            <input
              id="chartDate"
              type="date"
              value={form.date}
              onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))}
            />
          </Field>
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary">
            Show chart
          </button>
        </div>
      </form>
      {result}
    </>
  );
}
