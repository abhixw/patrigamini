import { useRef, useState } from 'react';
import Field from './Field';
import ErrorMessage from './ErrorMessage';
import StopsEditor from './StopsEditor';
import useAsync from '../hooks/useAsync';
import { listStations } from '../api/trains';
import { CLASS_LABELS, CLASS_TYPES, fieldErrorsFromApi } from '../utils/format';
import { WEEKDAYS } from '../utils/date';
import { TIME_REGEX } from '../utils/route';
import { stopsFromSimple, toApiStops, toEditableStop, validateStops } from '../utils/stops';

// Mirrors the server rules so most mistakes are shown before the request is sent.
const validateTrain = (v) => {
  const errors = {};
  if (!/^\d{5}$/.test(v.trainNumber.trim())) errors.trainNumber = 'Must be exactly 5 digits';
  if (!v.name.trim()) errors.name = 'Name is required';
  else if (v.name.trim().length > 100) errors.name = 'At most 100 characters';
  if (v.stops) {
    Object.assign(errors, validateStops(v.stops, v.classes.map((c) => c.type)));
  } else {
    if (!v.source.trim()) errors.source = 'Source is required';
    if (!v.destination.trim()) errors.destination = 'Destination is required';
    else if (v.source.trim().toLowerCase() === v.destination.trim().toLowerCase()) {
      errors.destination = 'Source and destination must be different';
    }
    if (!TIME_REGEX.test(v.departureTime)) errors.departureTime = 'Enter a time (HH:mm)';
    if (!TIME_REGEX.test(v.arrivalTime)) errors.arrivalTime = 'Enter a time (HH:mm)';
  }
  if (v.runningDays.length === 0) errors.runningDays = 'Select at least one day';

  v.classes.forEach((c, i) => {
    const seats = Number(c.totalSeats);
    if (c.totalSeats === '' || !Number.isInteger(seats) || seats < 1 || seats > 500) {
      errors[`classes.${i}.totalSeats`] = 'Whole number from 1 to 500';
    }
    if (v.stops) return; // fares are set per stop
    const fare = Number(c.fare);
    if (c.fare === '' || Number.isNaN(fare) || fare < 1) errors[`classes.${i}.fare`] = 'At least 1';
  });
  return errors;
};

const toFormValues = (train) => ({
  trainNumber: train?.trainNumber || '',
  name: train?.name || '',
  source: train?.source || '',
  destination: train?.destination || '',
  departureTime: train?.departureTime || '',
  arrivalTime: train?.arrivalTime || '',
  runningDays: train?.runningDays || [...WEEKDAYS],
  classes: (train?.classes || [{ type: 'SL', totalSeats: '', fare: '' }]).map((c, i) => ({
    ...c,
    key: i,
  })),
  isActive: train ? train.isActive : true,
  // null: a train without stops in between, edited with the simple fields above. Otherwise the
  // stops are edited, and the simple fields and class fares follow from the first and last one.
  stops: train?.stops?.length > 2 ? train.stops.map(toEditableStop) : null,
});

// The part of the request that describes the route.
const routePayload = (v) => {
  if (!v.stops) {
    return {
      source: v.source.trim(),
      destination: v.destination.trim(),
      departureTime: v.departureTime,
      arrivalTime: v.arrivalTime,
      classes: v.classes.map(({ type, totalSeats, fare }) => ({
        type,
        totalSeats: Number(totalSeats),
        fare: Number(fare),
      })),
    };
  }
  return {
    stops: toApiStops(v.stops, v.classes.map((c) => c.type)),
    classes: v.classes.map(({ type, totalSeats }) => ({ type, totalSeats: Number(totalSeats) })),
  };
};

export default function TrainForm({ train, onSubmit, submitLabel }) {
  const [values, setValues] = useState(() => toFormValues(train));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const nextKey = useRef(values.classes.length);
  const { data: stations } = useAsync(listStations, []); // suggestions only: the form works without

  const clearError = (key) => setErrors((prev) => ({ ...prev, [key]: undefined }));

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target;
    setValues((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    clearError(name);
  };

  const toggleDay = (day) => {
    setValues((prev) => ({
      ...prev,
      runningDays: prev.runningDays.includes(day)
        ? prev.runningDays.filter((d) => d !== day)
        : WEEKDAYS.filter((d) => d === day || prev.runningDays.includes(d)), // keep Mon..Sun order
    }));
    clearError('runningDays');
  };

  const changeStops = (stops, errorKey) => {
    setValues((prev) => ({ ...prev, stops }));
    if (errorKey) clearError(errorKey);
    else setErrors({});
  };

  // Keep the saved arrival day while the times are the saved ones (a run can take days).
  const addFirstStop = () => {
    const timesKept = train?.departureTime === values.departureTime && train?.arrivalTime === values.arrivalTime;
    changeStops(stopsFromSimple(values, timesKept ? train.stops?.[1]?.dayOffset : undefined));
  };

  const updateClass = (index, field, value) => {
    setValues((prev) => {
      const before = prev.classes[index].type;
      return {
        ...prev,
        classes: prev.classes.map((c, i) => (i === index ? { ...c, [field]: value } : c)),
        // Choosing another class keeps the fares typed in that column.
        stops:
          field === 'type' && prev.stops
            ? prev.stops.map(({ fares: { [before]: fare, ...others }, ...stop }) => ({
                ...stop,
                fares: { ...others, [value]: fare },
              }))
            : prev.stops,
      };
    });
    clearError(`classes.${index}.${field}`);
  };

  const usedTypes = values.classes.map((c) => c.type);

  const addClass = () => {
    const freeType = CLASS_TYPES.find((t) => !usedTypes.includes(t));
    setValues((prev) => ({
      ...prev,
      classes: [...prev.classes, { type: freeType, totalSeats: '', fare: '', key: nextKey.current++ }],
    }));
  };

  const removeClass = (index) => {
    setValues((prev) => ({
      ...prev,
      classes: prev.classes.filter((_, i) => i !== index),
      // Its fares go too, so adding the class again starts empty.
      stops: prev.stops?.map((stop) => ({
        ...stop,
        fares: { ...stop.fares, [prev.classes[index].type]: undefined },
      })) ?? null,
    }));
    setErrors({});
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const found = validateTrain(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      await onSubmit({
        trainNumber: values.trainNumber.trim(),
        name: values.name.trim(),
        runningDays: values.runningDays,
        ...routePayload(values),
        isActive: values.isActive,
      });
    } catch (err) {
      // Server-side errors (e.g. duplicate train number) are shown next to the fields too.
      setErrors(fieldErrorsFromApi(err.details));
      setFormError(err);
      setSubmitting(false);
    }
  };

  return (
    <form className="card" onSubmit={handleSubmit} noValidate>
      <ErrorMessage error={formError} />

      <div className="form-grid">
        <Field id="trainNumber" label="Train number" error={errors.trainNumber}>
          <input
            id="trainNumber"
            name="trainNumber"
            inputMode="numeric"
            maxLength={5}
            value={values.trainNumber}
            onChange={handleChange}
          />
        </Field>
        <Field id="name" label="Train name" error={errors.name}>
          <input
            id="name"
            name="name"
            maxLength={100}
            value={values.name}
            onChange={handleChange}
          />
        </Field>
        {!values.stops && (
          <>
            <Field id="source" label="Source" error={errors.source}>
              <input
                id="source"
                name="source"
                value={values.source}
                onChange={handleChange}
              />
            </Field>
            <Field id="destination" label="Destination" error={errors.destination}>
              <input
                id="destination"
                name="destination"
                value={values.destination}
                onChange={handleChange}
              />
            </Field>
            <Field id="departureTime" label="Departure time" error={errors.departureTime}>
              <input
                id="departureTime"
                name="departureTime"
                type="time"
                value={values.departureTime}
                onChange={handleChange}
              />
            </Field>
            <Field id="arrivalTime" label="Arrival time" error={errors.arrivalTime}>
              <input
                id="arrivalTime"
                name="arrivalTime"
                type="time"
                value={values.arrivalTime}
                onChange={handleChange}
              />
            </Field>
          </>
        )}
      </div>

      {values.stops ? (
        <StopsEditor
          stops={values.stops}
          classTypes={values.classes.map((c) => c.type)}
          errors={errors}
          onChange={changeStops}
          stationNames={(stations || []).map((station) => station.name)}
        />
      ) : (
        <button type="button" className="btn btn-small spaced-top" onClick={addFirstStop}>
          + Add stops in between
        </button>
      )}

      <fieldset className="spaced">
        <legend>Running days</legend>
        <div className="checkbox-row">
          {WEEKDAYS.map((day) => (
            <label key={day}>
              <input
                type="checkbox"
                checked={values.runningDays.includes(day)}
                onChange={() => toggleDay(day)}
              />
              {day}
            </label>
          ))}
        </div>
        {errors.runningDays && <small className="field-error">{errors.runningDays}</small>}
      </fieldset>

      <fieldset>
        <legend>Classes</legend>
        {errors.classes && <p className="field-error">{errors.classes}</p>}
        {values.classes.map((c, i) => (
          <div className="repeat-row" key={c.key}>
            <Field id={`class${i}-type`} label="Class">
              <select
                id={`class${i}-type`}
                value={c.type}
                onChange={(e) => updateClass(i, 'type', e.target.value)}
              >
                {CLASS_TYPES.map((type) => (
                  // A type already used by another row can't be picked again.
                  <option key={type} value={type} disabled={type !== c.type && usedTypes.includes(type)}>
                    {CLASS_LABELS[type]}
                  </option>
                ))}
              </select>
            </Field>
            <Field id={`class${i}-seats`} label="Total seats" error={errors[`classes.${i}.totalSeats`]}>
              <input
                id={`class${i}-seats`}
                type="number"
                min="1"
                max="500"
                value={c.totalSeats}
                onChange={(e) => updateClass(i, 'totalSeats', e.target.value)}
              />
            </Field>
            {!values.stops && (
              <Field id={`class${i}-fare`} label="Fare (₹)" error={errors[`classes.${i}.fare`]}>
                <input
                  id={`class${i}-fare`}
                  type="number"
                  min="1"
                  value={c.fare}
                  onChange={(e) => updateClass(i, 'fare', e.target.value)}
                />
              </Field>
            )}
            {values.classes.length > 1 && (
              <button
                type="button"
                className="btn btn-ghost btn-small row-action"
                onClick={() => removeClass(i)}
                aria-label={`Remove class ${c.type}`}
              >
                Remove
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          className="btn btn-small"
          onClick={addClass}
          disabled={values.classes.length >= CLASS_TYPES.length}
        >
          + Add class
        </button>
      </fieldset>

      <label className="checkbox-row">
        <input type="checkbox" name="isActive" checked={values.isActive} onChange={handleChange} />
        Active (shown in search and open for booking)
      </label>

      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
