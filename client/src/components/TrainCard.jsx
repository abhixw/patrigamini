import ClassAvailability from './ClassAvailability';
import { formatRunningDays } from '../utils/format';

export default function TrainCard({ train, date, passengers, preferredClass }) {
  return (
    <article className="card">
      <div className="train-card-header">
        <div>
          <h2 className="train-title">
            <span className="train-number">{train.trainNumber}</span>
            {train.name}
          </h2>
          <div className="meta">Runs: {formatRunningDays(train.runningDays)}</div>
        </div>
        <div className="journey">
          <div>
            <strong>{train.departureTime}</strong>
            <div className="meta">{train.source}</div>
          </div>
          <span className="journey-line" aria-hidden="true">
            ───▶
          </span>
          <div>
            <strong>{train.arrivalTime}</strong>
            <div className="meta">{train.destination}</div>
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
