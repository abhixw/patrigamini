import AdminNav from '../../components/AdminNav';
import ErrorMessage from '../../components/ErrorMessage';
import Loader from '../../components/Loader';
import useAsync from '../../hooks/useAsync';
import { getStats } from '../../api/admin';
import { formatFare } from '../../utils/format';

export default function Dashboard() {
  const { data: stats, error, loading, reload } = useAsync(() => getStats(), []);

  let content;
  if (loading) content = <Loader text="Loading statistics..." />;
  else if (error) content = <ErrorMessage error={error} onRetry={reload} />;
  else {
    const cards = [
      { label: 'Trains (active / total)', value: `${stats.activeTrains} / ${stats.totalTrains}` },
      { label: 'Total bookings', value: stats.totalBookings },
      { label: 'Confirmed bookings', value: stats.confirmedBookings },
      { label: 'Cancelled bookings', value: stats.cancelledBookings },
      { label: 'Confirmed passengers', value: stats.confirmedPassengers },
      { label: 'Revenue (confirmed)', value: formatFare(stats.totalRevenue) },
    ];

    content = (
      <>
        <div className="stats-grid">
          {cards.map((card) => (
            <div className="stat-card" key={card.label}>
              <div className="stat-label">{card.label}</div>
              <div className="stat-value">{card.value}</div>
            </div>
          ))}
        </div>

        <h2>Top 5 trains by confirmed bookings</h2>
        {stats.topTrains.length === 0 ? (
          <p className="meta">No confirmed bookings yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Train</th>
                  <th scope="col">Bookings</th>
                  <th scope="col">Passengers</th>
                  <th scope="col">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {stats.topTrains.map((t, i) => (
                  <tr key={t.trainId}>
                    <td>{i + 1}</td>
                    <td>{t.trainNumber ? `${t.trainNumber} ${t.name}` : 'Deleted train'}</td>
                    <td>{t.bookings}</td>
                    <td>{t.passengers}</td>
                    <td>{formatFare(t.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <h1>Admin dashboard</h1>
      <AdminNav />
      {content}
    </>
  );
}
