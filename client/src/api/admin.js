import client from './client';

export const getStats = () => client.get('/admin/stats');

// Admin invites (one-time links for new admins)
export const listInvites = () => client.get('/admin/invites');
export const createInvite = (email) => client.post('/admin/invites', { email });
export const revokeInvite = (id) => client.patch(`/admin/invites/${id}/revoke`);
