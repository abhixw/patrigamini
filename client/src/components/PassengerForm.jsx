import Field from './Field';

export const emptyPassenger = () => ({ name: '', age: '', gender: '' });

// Client-side checks that mirror the server rules. Error keys look like "passengers.0.name".
export const validatePassengers = (passengers, contactPhone) => {
  const errors = {};
  passengers.forEach((p, i) => {
    const name = p.name.trim();
    if (!name) errors[`passengers.${i}.name`] = 'Name is required';
    else if (name.length > 50) errors[`passengers.${i}.name`] = 'At most 50 characters';

    const age = Number(p.age);
    if (p.age === '') errors[`passengers.${i}.age`] = 'Age is required';
    else if (!Number.isInteger(age) || age < 1 || age > 120) {
      errors[`passengers.${i}.age`] = 'Age must be a whole number from 1 to 120';
    }

    if (!p.gender) errors[`passengers.${i}.gender`] = 'Select a gender';
  });
  if (!/^\d{10}$/.test(contactPhone.trim())) {
    errors.contactPhone = 'Enter a 10-digit mobile number';
  }
  return errors;
};

export default function PassengerForm({ passengers, errors, maxPassengers, onChange, onAdd, onRemove }) {
  return (
    <fieldset>
      <legend>
        Passengers ({passengers.length} of max {maxPassengers})
      </legend>
      {passengers.map((p, i) => (
        <div className="repeat-row" key={p.key}>
          <Field id={`p${i}-name`} label={`Passenger ${i + 1} name`} error={errors[`passengers.${i}.name`]}>
            <input
              id={`p${i}-name`}
              value={p.name}
              maxLength={50}
              autoComplete="off"
              onChange={(e) => onChange(i, 'name', e.target.value)}
              aria-invalid={Boolean(errors[`passengers.${i}.name`])}
            />
          </Field>
          <Field id={`p${i}-age`} label="Age" error={errors[`passengers.${i}.age`]}>
            <input
              id={`p${i}-age`}
              type="number"
              inputMode="numeric"
              min="1"
              max="120"
              value={p.age}
              onChange={(e) => onChange(i, 'age', e.target.value)}
              aria-invalid={Boolean(errors[`passengers.${i}.age`])}
            />
          </Field>
          <Field id={`p${i}-gender`} label="Gender" error={errors[`passengers.${i}.gender`]}>
            <select
              id={`p${i}-gender`}
              value={p.gender}
              onChange={(e) => onChange(i, 'gender', e.target.value)}
              aria-invalid={Boolean(errors[`passengers.${i}.gender`])}
            >
              <option value="">Select</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </Field>
          <button
            type="button"
            className="btn btn-ghost btn-small row-action"
            onClick={() => onRemove(i)}
            disabled={passengers.length === 1}
            aria-label={`Remove passenger ${i + 1}`}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn btn-small"
        onClick={onAdd}
        disabled={passengers.length >= maxPassengers}
      >
        + Add passenger
      </button>
    </fieldset>
  );
}
