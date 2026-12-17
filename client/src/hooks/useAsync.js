import { useCallback, useEffect, useState } from 'react';

// Runs an async function (usually an API call) whenever `deps` change, and tracks the
// loading / error / data state, so pages don't repeat this logic.
// If the deps change before the request finishes, the old result is ignored, so a slow
// earlier request can never overwrite a newer one.
export default function useAsync(asyncFn, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let current = true;
    setState((prev) => ({ ...prev, loading: true, error: null }));

    asyncFn()
      .then((data) => {
        if (current) setState({ data, error: null, loading: false });
      })
      .catch((error) => {
        if (current) setState({ data: null, error, loading: false });
      });

    return () => {
      current = false;
    };
    // asyncFn is a new function on every render, so it is not a dependency;
    // the caller passes the values it really depends on in `deps`.
  }, [...deps, reloadCount]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);
  const setData = useCallback((data) => setState((prev) => ({ ...prev, data })), []);

  return { ...state, reload, setData };
}
