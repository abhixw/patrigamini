const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export const formatFare = (amount) => rupees.format(amount);

export const CLASS_LABELS = {
  SL: 'Sleeper (SL)',
  '3A': 'AC 3 Tier (3A)',
  '2A': 'AC 2 Tier (2A)',
};

export const CLASS_TYPES = ['SL', '3A', '2A'];

export const formatRunningDays = (days) => (days.length === 7 ? 'Daily' : days.join(', '));

// Server field paths look like "passengers[0].name"; forms use "passengers.0.name".
// This turns the API's details list into { fieldPath: message } for showing errors next to inputs.
export const fieldErrorsFromApi = (details = []) =>
  details.reduce((errors, { path, message }) => {
    const key = String(path).replace(/\[(\d+)\]/g, '.$1');
    if (key && !errors[key]) errors[key] = message;
    return errors;
  }, {});

// Keeps digits only. A pasted "+91 98765 43210" or "098765 43210" loses its prefix,
// and the result is limited to 10 digits.
export const toPhoneDigits = (value) => {
  const digits = value.replace(/\D/g, '');
  const withoutPrefix = digits.length > 10 ? digits.replace(/^(91|0)/, '') : digits;
  return withoutPrefix.slice(0, 10);
};
