// A small API client on top of the browser's built-in fetch (it replaced axios, which added
// about 13 KB gzipped to every first page load).
//
// Every API response is { success, data } or { success: false, error: { message, details } }.
// On success a call resolves to just `data`. On failure it rejects with an Error whose message
// is readable, with the HTTP status and field details attached for the pages to use.
//
// Options: { params } adds a query string (undefined/null/'' values are skipped);
// { timed: true } resolves to { data, totalMs, serverMs } instead of data, where totalMs is the
// round trip measured in the browser and serverMs the server's own time (Server-Timing header).

const BASE_URL = '/api';
const TIMEOUT_MS = 10000;

const buildUrl = (path, params) => {
  const query = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.append(key, value);
  });
  const qs = query.toString();
  return `${BASE_URL}${path}${qs ? `?${qs}` : ''}`;
};

const apiError = (message, status, details = []) => {
  const err = new Error(message);
  err.status = status;
  err.details = details;
  return err;
};

const request = async (method, path, { params, body, timed } = {}) => {
  const startedAt = performance.now();
  let response;
  try {
    response = await fetch(buildUrl(path, params), {
      method,
      // Sends the httpOnly session cookies (same origin through the Vite proxy / Express).
      credentials: 'include',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    if (err.name === 'TimeoutError') {
      throw apiError('The server took too long to respond. Please try again.');
    }
    // No response at all: the server is down or unreachable.
    throw apiError('Cannot reach the server. Please check that it is running and try again.');
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok || !payload?.success) {
    // 401 = the session is missing or has expired. Tell the auth state to re-check, so the
    // route guards send the visitor to the right login page.
    if (response.status === 401) window.dispatchEvent(new Event('patrigamini:unauthorized'));
    const error = payload?.error;
    throw apiError(
      error?.message ||
        'Cannot reach the server. Please check that it is running and try again.',
      response.status,
      error?.details || []
    );
  }

  if (!timed) return payload.data;
  const serverTiming = /dur=([\d.]+)/.exec(response.headers.get('server-timing') || '');
  return {
    data: payload.data,
    totalMs: performance.now() - startedAt,
    serverMs: serverTiming ? Number(serverTiming[1]) : null,
  };
};

const client = {
  get: (path, options) => request('GET', path, options),
  delete: (path, options) => request('DELETE', path, options),
  post: (path, body, options) => request('POST', path, { ...options, body }),
  put: (path, body, options) => request('PUT', path, { ...options, body }),
  patch: (path, body, options) => request('PATCH', path, { ...options, body }),
};

export default client;
