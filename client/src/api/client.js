import axios from 'axios';

const client = axios.create({
  baseURL: '/api',
  timeout: 10000,
});

// Every API response is { success, data } or { success: false, error: { message, details } }.
// This interceptor returns just `data` on success, and on failure throws an Error whose
// message is readable, with the HTTP status and field details attached for the pages to use.
client.interceptors.response.use(
  (response) => response.data.data,
  (error) => {
    const apiError = error.response?.data?.error;

    let message;
    if (apiError?.message) {
      message = apiError.message;
    } else if (error.code === 'ECONNABORTED') {
      message = 'The server took too long to respond. Please try again.';
    } else {
      // No JSON error from our API: the server is down or unreachable.
      message = 'Cannot reach the server. Please check that it is running and try again.';
    }

    const err = new Error(message);
    err.status = error.response?.status;
    err.details = apiError?.details || [];
    return Promise.reject(err);
  }
);

export default client;
