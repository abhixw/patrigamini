import StatusBadge from './StatusBadge';
import { CLASS_LABELS, formatFare } from '../utils/format';
import { formatDateTime, formatJourneyDate } from '../utils/date';

export default function BookingDetails({ booking }) {
  const { train } = booking;

  return (
    <article className="card">
      <div className="pnr-box">
        <div className="pnr-label">PNR number</div>
        <div className="pnr-value">{booking.pnr}</div>
        <StatusBadge status={booking.status} />
      </div>

      <dl className="details-grid">
        <div>
          <dt>Train</dt>
          <dd>{train ? `${train.trainNumber} ${train.name}` : 'Train no longer listed'}</dd>
        </div>
        {train && (
          <div>
            <dt>Route</dt>
            <dd>
              {train.source} → {train.destination}
            </dd>
          </div>
        )}
        <div>
          <dt>Journey date</dt>
          <dd>{formatJourneyDate(booking.journeyDate)}</dd>
        </div>
        {train && (
          <div>
            <dt>Departure / arrival</dt>
            <dd>
              {train.departureTime} / {train.arrivalTime}
            </dd>
          </div>
        )}
        <div>
          <dt>Class</dt>
          <dd>{CLASS_LABELS[booking.classType] || booking.classType}</dd>
        </div>
        <div>
          <dt>Total fare</dt>
          <dd>{formatFare(booking.totalFare)}</dd>
        </div>
        <div>
          <dt>Contact phone</dt>
          <dd>{booking.contactPhone}</dd>
        </div>
        <div>
          <dt>Booked on</dt>
          <dd>{formatDateTime(booking.createdAt)}</dd>
        </div>
        {booking.cancelledAt && (
          <div>
            <dt>Cancelled on</dt>
            <dd>{formatDateTime(booking.cancelledAt)}</dd>
          </div>
        )}
      </dl>

      <h2>Passengers</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Name</th>
              <th scope="col">Age</th>
              <th scope="col">Gender</th>
            </tr>
          </thead>
          <tbody>
            {booking.passengers.map((p, i) => (
              // Passengers have no id of their own; the list never changes order once booked.
              <tr key={i}>
                <td>{i + 1}</td>
                <td>{p.name}</td>
                <td>{p.age}</td>
                <td>{p.gender}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
