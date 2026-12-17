// The ?next= value after login comes from the URL, so anyone can craft a link with it.
// Only allow a path inside this app's chosen portal; anything else (an absolute URL,
// "//evil.com", "/\evil.com", or the other portal) falls back to the default page.
export const safeNext = (next, { admin = false } = {}) => {
  const fallback = admin ? '/admin' : '/';
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//')) return fallback;
  if (next.includes('\\')) return fallback;
  const isAdminPath = next === '/admin' || next.startsWith('/admin/');
  return isAdminPath === admin ? next : fallback;
};

// "/login?next=/book/123%3Fdate%3D..." for the page the visitor is on right now.
export const loginPath = (base, location) =>
  `${base}?next=${encodeURIComponent(location.pathname + location.search)}`;
