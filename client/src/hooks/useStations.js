import { useMemo } from 'react';
import useAsync from './useAsync';
import { listTrains } from '../api/trains';

// All station names that appear in the train list, for autocomplete suggestions.
// If this request fails the form still works; there are just no suggestions.
export default function useStations() {
  const { data: trains } = useAsync(() => listTrains(), []);

  return useMemo(() => {
    const names = (trains || []).flatMap((t) => [t.source, t.destination]);
    return [...new Set(names)].sort();
  }, [trains]);
}
