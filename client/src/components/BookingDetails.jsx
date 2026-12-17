import StatusBadge from './StatusBadge';
import { CLASS_LABELS, formatFare } from '../utils/format';
import { bookedStretch } from '../utils/route';
import { formatDateTime, formatJourneyDate, isoFromApiDate } from '../utils/date';

export default function BookingDetails({ booking }) {
  const { train } = booking;
  const { from, to, boardingDate } = bookedStretch(booking);
  // The passenger's own times; bookings from before these were stored use the train's.
  const departureTime = booking.departureTime || train?.departureTime;
  const arrivalTime = booking.arrivalTime || train?.arrivalTime;
  const arrivesLater =
    booking.arrivalDate && isoFromApiDate(booking.arrivalDate) !== isoFromApiDate(boardingDate);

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
        {from && (
          <div>
            <dt>Route</dt>
            <dd>
              {from} → {to}
            </dd>
          </div>
        )}
        <div>
          <dt>Journey date</dt>
          <dd>{formatJourneyDate(boardingDate)}</dd>
        </div>
        {departureTime && (
          <div>
            <dt>Departure / arrival</dt>
            <dd>
              {departureTime} / {arrivalTime}
              {arrivesLater && ` (${formatJourneyDate(booking.arrivalDate)})`}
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
