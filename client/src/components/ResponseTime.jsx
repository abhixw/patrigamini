// "Found in 6 ms": the real round trip measured in this browser for this search, with the
// server's share (from its Server-Timing header) in the tooltip. Nothing is shown if unknown.
const format = (ms) => (ms < 10 ? ms.toFixed(1) : Math.round(ms).toString());

export default function ResponseTime({ totalMs, serverMs }) {
  if (typeof totalMs !== 'number') return null;
  const title =
    serverMs === null
      ? 'Time from sending the search to receiving the results, measured in your browser'
      : `Round trip ${format(totalMs)} ms, of which the server took ${format(serverMs)} ms`;
  return (
    <span className="response-time" title={title}>
      <span className="response-dot" aria-hidden="true" />
      Found in {format(totalMs)} ms
    </span>
  );
}
