import { useRef, useState } from 'react';
import { emptyPassenger, validatePassengers } from '../components/PassengerForm';
import { fieldErrorsFromApi, toPhoneDigits } from '../utils/format';

export const MAX_PASSENGERS = 6;

// Passenger rows, contact number and their errors, shared by the train and journey booking
// pages. The state lives in the page (not in the form), so it survives a refresh of the seats.
export default function usePassengerForm(initialRows) {
  // Each row gets a stable key, so removing a row doesn't shift the typed values around.
  const nextKey = useRef(1);
  const newRow = () => ({ ...emptyPassenger(), key: nextKey.current++ });
  const [passengers, setPassengers] = useState(() =>
    Array.from({ length: Math.min(Math.max(Number(initialRows) || 1, 1), MAX_PASSENGERS) }, newRow)
  );
  const [contactPhone, setContactPhone] = useState('');
  const [errors, setErrors] = useState({});

  return {
    passengers,
    contactPhone,
    errors,
    changePassenger: (index, field, value) => {
      setPassengers((prev) => prev.map((p, i) => (i === index ? { ...p, [field]: value } : p)));
      setErrors((prev) => ({ ...prev, [`passengers.${index}.${field}`]: undefined }));
    },
    addPassenger: () => setPassengers((prev) => [...prev, newRow()]),
    removePassenger: (index) => {
      setPassengers((prev) => prev.filter((_, i) => i !== index));
      setErrors({}); // indexes shift, so old messages would point at the wrong rows
    },
    changePhone: (value) => {
      setContactPhone(toPhoneDigits(value));
      setErrors((prev) => ({ ...prev, contactPhone: undefined }));
    },
    showApiErrors: (details) => setErrors(fieldErrorsFromApi(details)),
    // Checks the form and shows any errors. Returns the API fields, or null if something is wrong.
    validate: () => {
      const found = validatePassengers(passengers, contactPhone);
      setErrors(found);
      if (Object.keys(found).length > 0) return null;
      return {
        contactPhone: contactPhone.trim(),
        passengers: passengers.map((p) => ({ name: p.name.trim(), age: Number(p.age), gender: p.gender })),
      };
    },
  };
}
