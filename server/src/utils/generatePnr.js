const crypto = require('crypto');

// Returns a random 10-digit PNR as a string. The first digit is 1-9 so the PNR never
// starts with 0 (it always has exactly 10 digits even if someone treats it as a number).
// Uniqueness is guaranteed by the unique index; the booking service retries on a collision.
const generatePnr = () => {
  const first = crypto.randomInt(1, 10);
  const rest = crypto.randomInt(0, 1e9).toString().padStart(9, '0');
  return `${first}${rest}`;
};

// A journey's reference: J and 9 random digits, so it can't be mistaken for a PNR.
const generateJourneyReference = () => `J${crypto.randomInt(0, 1e9).toString().padStart(9, '0')}`;

module.exports = generatePnr;
module.exports.generateJourneyReference = generateJourneyReference;
