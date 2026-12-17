import client from './client';

// Journey planner: direct trains (including part of a longer route) and journeys with changes,
// ranked by each objective. Resolves to { data, totalMs, serverMs } (see api/client).
export const searchJourneys = (query) => client.post('/journeys/search', query, { timed: true });

// Live re-check of 1-4 train segments: fares, seats left, connection times. Never cached.
export const quoteJourney = ({ classType, passengers, segments }) =>
  client.post('/journeys/quote', { classType, passengers, segments });

// Books every train of a journey (2-4), or none. Segments: [{ trainId, date, from, to }].
export const bookJourney = (data) => client.post('/journeys/book', data);

export const getJourney = (reference) => client.get(`/journeys/${reference}`);

export const cancelJourney = (reference) => client.patch(`/journeys/${reference}/cancel`);
