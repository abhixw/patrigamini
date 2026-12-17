import Field from './Field';
import { MAX_DAY_OFFSET, MAX_STOPS, insertStopAfter } from '../utils/stops';

const DAYS = Array.from({ length: MAX_DAY_OFFSET + 1 }, (_, n) => n);

const stopTitle = (index, last) => {
  if (index === 0) return 'First stop';
  return index === last ? 'Last stop' : `Stop ${index + 1}`;
};

// The ordered stops of one train. Controlled by TrainForm: onChange(stops, errorKey) gets the
// new list and the error that the change may have fixed. There is no errorKey when a row was
// added or removed, because every later row then has a new number.
export default function StopsEditor({ stops, classTypes, errors, onChange, stationNames }) {
  const last = stops.length - 1;

  const update = (index, changes, errorKey) =>
    onChange(stops.map((stop, i) => (i === index ? { ...stop, ...changes } : stop)), `stops.${index}.${errorKey}`);

  return (
    <fieldset className="spaced">
      <legend>Route</legend>
      <p className="hint">
        Fares are counted from the first stop, so they grow along the route. A passenger pays the
        difference between the stops where they get on and off. Day 1 is the day the train leaves
        its first stop.
      </p>
      {errors.stops && <p className="field-error">{errors.stops}</p>}
      <datalist id="route-stations">
        {stationNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <ol className="stops-editor">
        {stops.map((stop, i) => {
          const title = stopTitle(i, last);
          const id = (name) => `stop${i}-${name}`;
          const error = (name) => errors[`stops.${i}.${name}`];
          return (
            <li key={stop.key}>
              <div className="stop-heading">
                <strong>{title}</strong>
                {i > 0 && i < last && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={() => onChange(stops.filter((_, other) => other !== i))}
                    aria-label={`Remove ${stop.station || title}`}
                  >
                    Remove
                  </button>
                )}
              </div>
              <div className="stop-fields">
                <Field id={id('station')} label="Station" error={error('station')} className="stop-station">
                  <input
                    list="route-stations"
                    maxLength={50}
                    value={stop.station}
                    onChange={(e) => update(i, { station: e.target.value }, 'station')}
                  />
                </Field>
                {i > 0 && (
                  <>
                    <Field id={id('day')} label="Arrival day" error={error('dayOffset')}>
                      <select
                        value={stop.dayOffset}
                        onChange={(e) => update(i, { dayOffset: Number(e.target.value) }, 'arrivalTime')}
                      >
                        {DAYS.map((n) => (
                          <option key={n} value={n}>
                            Day {n + 1}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field id={id('arrival')} label="Arrives" error={error('arrivalTime')}>
                      <input
                        type="time"
                        value={stop.arrivalTime}
                        onChange={(e) => update(i, { arrivalTime: e.target.value }, 'arrivalTime')}
                      />
                    </Field>
                  </>
                )}
                {i < last && (
                  <Field id={id('departure')} label="Leaves" error={error('departureTime')}>
                    <input
                      type="time"
                      value={stop.departureTime}
                      onChange={(e) => update(i, { departureTime: e.target.value }, 'departureTime')}
                    />
                  </Field>
                )}
              </div>
              {i > 0 && (
                <div className="stop-fields stop-fares">
                  {classTypes.map((type) => (
                    <Field
                      key={type}
                      id={id(`fare-${type}`)}
                      label={`${type} fare (₹)`}
                      error={error(`fares.${type}`)}
                    >
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={stop.fares[type] ?? ''}
                        onChange={(e) =>
                          update(i, { fares: { ...stop.fares, [type]: e.target.value } }, `fares.${type}`)
                        }
                      />
                    </Field>
                  ))}
                </div>
              )}
              {i < last && (
                <button
                  type="button"
                  className="btn btn-ghost btn-small stop-insert"
                  onClick={() => onChange(insertStopAfter(stops, i))}
                  disabled={stops.length >= MAX_STOPS}
                  aria-label={`Add a stop after ${stop.station || title}`}
                >
                  + Add a stop here
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </fieldset>
  );
}
