import { useState } from 'react';
import Field from './Field';
import useStations from '../hooks/useStations';
import { maxBookingDateIso, todayIso, BOOKING_WINDOW_DAYS } from '../utils/date';

const validate = ({ from, to, date }) => {
  const errors = {};
  if (!from.trim()) errors.from = 'Enter the station you are leaving from';
  if (!to.trim()) errors.to = 'Enter your destination';
  if (from.trim() && to.trim() && from.trim().toLowerCase() === to.trim().toLowerCase()) {
    errors.to = 'From and To must be different';
  }
  // YYYY-MM-DD strings sort the same way as the dates they represent.
  if (!date) errors.date = 'Choose a travel date';
  else if (date < todayIso()) errors.date = 'The date cannot be in the past';
  else if (date > maxBookingDateIso()) {
    errors.date = `You can book at most ${BOOKING_WINDOW_DAYS} days ahead`;
  }
  return errors;
};

export default function SearchForm({ initialValues, onSearch, submitLabel = 'Search trains' }) {
  const [values, setValues] = useState({
    from: '',
    to: '',
    date: todayIso(),
    ...initialValues,
  });
  const [errors, setErrors] = useState({});
  const stations = useStations();

  const handleChange = (event) => {
    const { name, value } = event.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const swap = () => setValues((prev) => ({ ...prev, from: prev.to, to: prev.from }));

  const handleSubmit = (event) => {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length === 0) {
      onSearch({ from: values.from.trim(), to: values.to.trim(), date: values.date });
    }
  };

  return (
    <form className="card" onSubmit={handleSubmit} noValidate>
      <div className="form-grid">
        <Field id="from" label="From" error={errors.from}>
          <input
            id="from"
            name="from"
            list="stations"
            placeholder="e.g. Delhi"
            autoComplete="off"
            value={values.from}
            onChange={handleChange}
            aria-invalid={Boolean(errors.from)}
          />
        </Field>
        <Field id="to" label="To" error={errors.to}>
          <input
            id="to"
            name="to"
            list="stations"
            placeholder="e.g. Mumbai"
            autoComplete="off"
            value={values.to}
            onChange={handleChange}
            aria-invalid={Boolean(errors.to)}
          />
        </Field>
        <Field id="date" label="Date of journey" error={errors.date}>
          <input
            id="date"
            name="date"
            type="date"
            min={todayIso()}
            max={maxBookingDateIso()}
            value={values.date}
            onChange={handleChange}
            aria-invalid={Boolean(errors.date)}
          />
        </Field>
      </div>
      <datalist id="stations">
        {stations.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className="form-actions">
        <button type="submit" className="btn btn-primary">
          {submitLabel}
        </button>
        <button type="button" className="btn btn-ghost" onClick={swap}>
          Swap stations
        </button>
      </div>
    </form>
  );
}
