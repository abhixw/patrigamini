import ClassAvailability from './ClassAvailability';
import { formatRunningDays } from '../utils/format';
import { formatDuration, tripTimes } from '../utils/route';

export default function TrainCard({ train, date, passengers, preferredClass }) {
  const { minutes, arrivalDay } = tripTimes(train);
  const duration = formatDuration(minutes);
  const stopsBetween = Math.max((train.stops?.length || 2) - 2, 0);

  return (
    <article className="card train-card">
      <div className="train-card-header">
        <div>
          <h2 className="train-title">
            <span className="train-number">{train.trainNumber}</span>
            {train.name}
          </h2>
          <div className="meta">
            Runs: {formatRunningDays(train.runningDays)}
            {stopsBetween > 0 && ` · ${stopsBetween} stop${stopsBetween > 1 ? 's' : ''} on the way`}
          </div>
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
              {arrivalDay > 0 && <sup className="next-day">+{arrivalDay}</sup>}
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
