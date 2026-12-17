import useAsync from './useAsync';
import { getStations } from '../api/trains';

// Station names for autocomplete suggestions (fetched once per visit, see api/trains).
// If the request fails the form still works; there are just no suggestions.
export default function useStations() {
  const { data } = useAsync(getStations, []);
  return data || [];
}
