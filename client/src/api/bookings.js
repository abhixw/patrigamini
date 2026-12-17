import client from './client';

export const createBooking = (data) => client.post('/bookings', data);

export const getBookingByPnr = (pnr) => client.get(`/bookings/pnr/${pnr}`);

export const cancelBooking = (pnr) => client.patch(`/bookings/pnr/${pnr}/cancel`);

export const getPassengerChart = ({ trainId, date }) =>
  client.get('/bookings', { params: { trainId, date } });

export const getMyBookings = () => client.get('/bookings/mine');
