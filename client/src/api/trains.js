import client from './client';

export const searchTrains = ({ from, to, date }) =>
  client.get('/trains/search', { params: { from, to, date } });

export const listTrains = (params) => client.get('/trains', { params });

export const getTrain = (id) => client.get(`/trains/${id}`);

export const createTrain = (data) => client.post('/trains', data);

export const updateTrain = (id, data) => client.put(`/trains/${id}`, data);

export const deleteTrain = (id) => client.delete(`/trains/${id}`);
