import { lazy } from 'react';

// Every deploy gives the page files new names and removes the old ones. A tab opened before
// a deploy still asks for the old names when it first opens a lazily loaded page (the admin
// portal), and that download fails. Reloading gets the current index.html, which names the
// current files, so we reload once. The timestamp stops a reload loop if the server itself
// is broken: then the error reaches the ErrorBoundary, which shows a message instead.
const RELOAD_KEY = 'patrigamini:reloaded-for-new-version';
const LOOP_GUARD_MS = 10000;

const reloadOnce = () => {
  const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
  if (Date.now() - last < LOOP_GUARD_MS) return false;
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  window.location.reload();
  return true;
};

const lazyPage = (load) =>
  lazy(() =>
    load().catch((err) => {
      // While the page reloads, stay on the loading spinner instead of showing an error.
      if (reloadOnce()) return new Promise(() => {});
      throw err;
    })
  );

export default lazyPage;
