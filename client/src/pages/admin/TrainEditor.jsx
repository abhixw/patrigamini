import { Link, useNavigate, useParams } from 'react-router-dom';
import AdminNav from '../../components/AdminNav';
import ErrorMessage from '../../components/ErrorMessage';
import Loader from '../../components/Loader';
import TrainForm from '../../components/TrainForm';
import useAsync from '../../hooks/useAsync';
import { createTrain, getTrain, updateTrain } from '../../api/trains';

// One page for both "new train" (/admin/trains/new) and "edit train" (/admin/trains/:id/edit).
export default function TrainEditor() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const { data: train, error, loading, reload } = useAsync(
    () => (isEdit ? getTrain(id) : Promise.resolve(null)),
    [id]
  );

  const handleSubmit = async (values) => {
    const saved = isEdit ? await updateTrain(id, values) : await createTrain(values);
    navigate('/admin/trains', {
      state: { notice: `Train ${saved.trainNumber} was ${isEdit ? 'updated' : 'created'}.` },
    });
  };

  let content;
  if (loading) content = <Loader text="Loading train..." />;
  else if (error) content = <ErrorMessage error={error} onRetry={error.status === 404 ? null : reload} />;
  else {
    content = (
      <TrainForm
        key={id || 'new'}
        train={train}
        onSubmit={handleSubmit}
        submitLabel={isEdit ? 'Save changes' : 'Create train'}
      />
    );
  }

  return (
    <>
      <div className="page-header">
        <h1>{isEdit ? 'Edit train' : 'Add train'}</h1>
        <Link to="/admin/trains" className="btn btn-ghost">
          Back to trains
        </Link>
      </div>
      <AdminNav />
      {content}
    </>
  );
}
