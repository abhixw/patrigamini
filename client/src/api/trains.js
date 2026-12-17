import client from './client';

// Resolves to { data: trains, totalMs, serverMs } so the results page can show the response time.
export const searchTrains = ({ from, to, date }) =>
  client.get('/trains/search', { params: { from, to, date }, timed: true });

export const listTrains = (params) => client.get('/trains', { params });

export const getTrain = (id) => client.get(`/trains/${id}`);

// Saving a train may add or remove stations, so the suggestions below are fetched again.
const thenForgetStations = (request) =>
  request.then((train) => {
    stationsRequest = null;
    return train;
  });

export const createTrain = (data) => thenForgetStations(client.post('/trains', data));

export const updateTrain = (id, data) => thenForgetStations(client.put(`/trains/${id}`, data));

export const deleteTrain = (id) => client.delete(`/trains/${id}`);

// Stations that trains call at, with their city (for the admin's stops editor).
export const listStations = () => client.get('/stations');

// Station names for the search form's suggestions. Fetched once per visit and shared by every
// form (they change only when an admin saves a train). A failed request is not kept, so the
// next form tries again.
let stationsRequest = null;
export const getStations = () => {
  if (!stationsRequest) {
    stationsRequest = client.get('/trains/stations').catch((err) => {
      stationsRequest = null;
      throw err;
    });
  }
  return stationsRequest;
};

// ---- Booking page data, with prefetch ----------------------------------------------------
// The train and its seats left on one date, in a single request.
// When the pointer moves onto a "Book" button (or it gets focus or a touch), the request starts
// right away, so by the time the click navigates, the answer is usually already here.
// A prefetched answer is reused for at most 10 seconds, and dropped as soon as the seats are
// known to have changed (forgetAvailability). The server re-checks seats on every booking anyway.
const PREFETCH_MAX_AGE_MS = 10_000;
const prefetched = new Map();

const fetchAvailability = (trainId, date) =>
  client.get(`/trains/${trainId}/availability`, { params: { date } });

export const prefetchAvailability = (trainId, date) => {
  const key = `${trainId}|${date}`;
  const entry = prefetched.get(key);
  if (entry && Date.now() - entry.at < PREFETCH_MAX_AGE_MS) return;
  const request = fetchAvailability(trainId, date);
  request.catch(() => prefetched.delete(key)); // a failed prefetch is simply dropped
  prefetched.set(key, { request, at: Date.now() });
};

export const getAvailability = (trainId, date) => {
  const entry = prefetched.get(`${trainId}|${date}`);
  if (entry && Date.now() - entry.at < PREFETCH_MAX_AGE_MS) return entry.request;
  return fetchAvailability(trainId, date);
};

// Call when the seats for this train/date have changed (booked, or found sold out).
export const forgetAvailability = (trainId, date) => prefetched.delete(`${trainId}|${date}`);
