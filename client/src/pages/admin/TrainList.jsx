import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import ConfirmDialog from '../../components/ConfirmDialog';
import ErrorMessage from '../../components/ErrorMessage';
import Loader from '../../components/Loader';
import StatusBadge from '../../components/StatusBadge';
import useAsync from '../../hooks/useAsync';
import { deleteTrain, listTrains } from '../../api/trains';
import { formatFare, formatRunningDays } from '../../utils/format';

export default function TrainList() {
  const location = useLocation();
  const navigate = useNavigate();
  const { data: trains, error, loading, reload, setData } = useAsync(() => listTrains(), []);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [notice, setNotice] = useState(location.state?.notice || '');

  // The "Train saved" notice comes in router state. Clear it from history straight away,
  // so refreshing the page doesn't show the same notice again.
  useEffect(() => {
    if (location.state?.notice) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteTrain(toDelete._id);
      setData(trains.filter((t) => t._id !== toDelete._id));
      setNotice(`Train ${toDelete.trainNumber} was deleted.`);
    } catch (err) {
      setNotice('');
      setDeleteError(err); // e.g. 409: the train has upcoming bookings
    } finally {
      setDeleting(false);
      setToDelete(null);
    }
  };

  let content;
  if (loading) content = <Loader text="Loading trains..." />;
  else if (error) content = <ErrorMessage error={error} onRetry={reload} />;
  else if (trains.length === 0) {
    content = (
      <div className="empty-state">
        <p>No trains yet.</p>
        <Link to="/admin/trains/new" className="btn btn-primary">
          Add the first train
        </Link>
      </div>
    );
  } else {
    content = (
      <div className="table-wrap">
        <table className="table-stack">
          <thead>
            <tr>
              <th scope="col">Number</th>
              <th scope="col">Name</th>
              <th scope="col">Route</th>
              <th scope="col">Timing</th>
              <th scope="col">Runs</th>
              <th scope="col">Classes</th>
              <th scope="col">Status</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {trains.map((t) => (
              <tr key={t._id}>
                <td data-label="Number">{t.trainNumber}</td>
                <td data-label="Name">{t.name}</td>
                <td data-label="Route">
                  {t.source} → {t.destination}
                </td>
                <td data-label="Timing">
                  {t.departureTime} – {t.arrivalTime}
                </td>
                <td data-label="Runs">{formatRunningDays(t.runningDays)}</td>
                <td data-label="Classes">
                  <div>
                    {t.classes.map((c) => (
                      <div key={c.type} className="nowrap">
                        {c.type}: {c.totalSeats} seats · {formatFare(c.fare)}
                      </div>
                    ))}
                  </div>
                </td>
                <td data-label="Status">
                  <StatusBadge status={t.isActive ? 'ACTIVE' : 'INACTIVE'} />
                </td>
                <td data-label="Actions">
                  <div className="actions-cell">
                    <Link to={`/admin/trains/${t._id}/edit`} className="btn btn-small">
                      Edit
                    </Link>
                    <button
                      type="button"
                      className="btn btn-small btn-danger"
                      onClick={() => setToDelete(t)}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <>
      <div className="page-header">
        <h1>Trains</h1>
        <Link to="/admin/trains/new" className="btn btn-primary">
          + Add train
        </Link>
      </div>
      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}
      <ErrorMessage error={deleteError} />
      {content}

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete this train?"
        message={
          toDelete
            ? `${toDelete.trainNumber} ${toDelete.name} will be removed permanently.`
            : ''
        }
        confirmLabel="Delete train"
        danger
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
