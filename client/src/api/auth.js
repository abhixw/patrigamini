import client from './client';

// User portal
export const register = (data) => client.post('/auth/register', data);
export const loginUser = (data) => client.post('/auth/login', data);
export const logoutUser = () => client.post('/auth/logout');
export const getCurrentUser = () => client.get('/auth/me');

// Admin portal (separate login and session cookie)
export const loginAdmin = (data) => client.post('/admin/auth/login', data);
export const registerAdmin = (data) => client.post('/admin/auth/register', data);
export const getAdminSignupStatus = () => client.get('/admin/auth/register');
export const logoutAdmin = () => client.post('/admin/auth/logout');
export const getCurrentAdmin = () => client.get('/admin/auth/me');
