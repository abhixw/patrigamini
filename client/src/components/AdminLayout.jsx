import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const linkClass = ({ isActive }) => (isActive ? 'admin-link active' : 'admin-link');

// The admin portal: a separate shell (dark sidebar) so it's always clear which portal you're in.
export default function AdminLayout() {
  const { admin, logoutAdmin } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const menuRef = useRef(null);

  // On phones the menu is one row that scrolls sideways: keep the current page's link in view.
  useEffect(() => {
    const menu = menuRef.current;
    const active = menu?.querySelector('.admin-link.active');
    if (menu && active && menu.scrollWidth > menu.clientWidth) {
      const offset = active.getBoundingClientRect().left - menu.getBoundingClientRect().left;
      menu.scrollLeft += offset - (menu.clientWidth - active.offsetWidth) / 2;
    }
  }, [pathname]);

  const handleLogout = async () => {
    await logoutAdmin();
    navigate('/admin/login', { replace: true });
  };

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <Link to="/admin" className="admin-brand">
          <img src="/train.svg" alt="" width="26" height="26" />
          <span>
            Patrigamini <strong>Admin</strong>
          </span>
        </Link>

        <nav aria-label="Admin" className="admin-menu" ref={menuRef}>
          <NavLink to="/admin" end className={linkClass}>
            Dashboard
          </NavLink>
          <NavLink to="/admin/trains" className={linkClass}>
            Trains
          </NavLink>
          <NavLink to="/admin/bookings" className={linkClass}>
            Passenger chart
          </NavLink>
          <NavLink to="/admin/team" className={linkClass}>
            Admins
          </NavLink>
        </nav>

        <div className="admin-account">
          <div className="admin-account-name">{admin.name}</div>
          <div className="admin-account-email">{admin.email}</div>
          <button type="button" className="btn btn-small admin-logout" onClick={handleLogout}>
            Log out
          </button>
          <Link to="/" className="admin-site-link">
            View passenger site →
          </Link>
        </div>
      </aside>

      <main className="admin-main">
        <Outlet />
      </main>
    </div>
  );
}
