import ErrorMessage from './ErrorMessage';
import Field from './Field';
import PassengerForm from './PassengerForm';
import { formatFare } from '../utils/format';

// Passengers, contact number, total and the confirm button. form: see hooks/usePassengerForm.
export default function BookingForm({ form, maxPassengers, fare, error, submitting, submitLabel, onSubmit }) {
  return (
    <form className="card" onSubmit={onSubmit} noValidate>
      <ErrorMessage error={error} />
      <PassengerForm
        passengers={form.passengers}
        errors={form.errors}
        maxPassengers={maxPassengers}
        onChange={form.changePassenger}
        onAdd={form.addPassenger}
        onRemove={form.removePassenger}
      />
      <div className="form-grid narrow">
        <Field
          id="contactPhone"
          label="Contact mobile number"
          error={form.errors.contactPhone}
          hint="10 digits, used for booking updates"
        >
          <input
            id="contactPhone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            value={form.contactPhone}
            onChange={(e) => form.changePhone(e.target.value)}
          />
        </Field>
      </div>
      <div className="form-actions">
        <span className="total">
          Estimated total: <strong>{formatFare(fare * form.passengers.length)}</strong>
        </span>
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Booking...' : submitLabel}
        </button>
      </div>
      <p className="meta">The final fare is calculated by the server when the booking is made.</p>
    </form>
  );
}
