import ClassAvailability from './ClassAvailability';
import { formatRunningDays } from '../utils/format';

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

// Trains store only clock times, so an arrival earlier than the departure means the next day.
// (Assumes journeys shorter than 24 hours, which holds for every train in this app.)
const journeyInfo = (departure, arrival) => {
  let minutes = toMinutes(arrival) - toMinutes(departure);
  const nextDay = minutes <= 0;
  if (nextDay) minutes += 24 * 60;
  return { duration: `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`, nextDay };
};

export default function TrainCard({ train, date, passengers, preferredClass }) {
  const { duration, nextDay } = journeyInfo(train.departureTime, train.arrivalTime);

  return (
    <article className="card train-card">
      <div className="train-card-header">
        <div>
          <h2 className="train-title">
            <span className="train-number">{train.trainNumber}</span>
            {train.name}
          </h2>
          <div className="meta">Runs: {formatRunningDays(train.runningDays)}</div>
        </div>
        <div className="journey">
          <div className="journey-point">
            <strong>{train.departureTime}</strong>
            <span className="meta">{train.source}</span>
          </div>
          <div className="journey-line" aria-label={`Journey time ${duration}`}>
            <span className="journey-duration">{duration}</span>
          </div>
          <div className="journey-point end">
            <strong>
              {train.arrivalTime}
              {nextDay && <sup className="next-day">+1</sup>}
            </strong>
            <span className="meta">{train.destination}</span>
          </div>
        </div>
      </div>
      <div className="class-list">
        {train.classes.map((cls) => (
          <ClassAvailability
            key={cls.type}
            trainId={train._id}
            date={date}
            cls={cls}
            passengers={passengers}
            preferred={cls.type === preferredClass}
          />
        ))}
      </div>
    </article>
  );
}
