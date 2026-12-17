import { NavLink } from 'react-router-dom';

const linkClass = ({ isActive }) => (isActive ? 'btn btn-small btn-primary' : 'btn btn-small');

export default function AdminNav() {
  return (
    <nav className="admin-nav" aria-label="Admin">
      <NavLink to="/admin" end className={linkClass}>
        Dashboard
      </NavLink>
      <NavLink to="/admin/trains" className={linkClass}>
        Trains
      </NavLink>
      <NavLink to="/admin/bookings" className={linkClass}>
        Passenger chart
      </NavLink>
    </nav>
  );
}
