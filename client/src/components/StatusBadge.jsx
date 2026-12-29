const STYLES = {
  CONFIRMED: 'badge-success',
  CANCELLED: 'badge-danger',
  ACTIVE: 'badge-success',
  INACTIVE: 'badge-muted',
};

export default function StatusBadge({ status }) {
  return <span className={`badge ${STYLES[status] || 'badge-muted'}`}>{status}</span>;
}
