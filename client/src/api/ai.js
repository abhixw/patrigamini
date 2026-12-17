import client from './client';

export const aiSearch = (query) => client.post('/ai/search', { query });
