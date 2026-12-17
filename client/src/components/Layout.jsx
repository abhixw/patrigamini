import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const navLinkClass = ({ isActive }) => (isActive ? 'nav-link active' : 'nav-link');

// The passenger (user) portal.
export default function Layout() {
  const { ready, user, logoutUser } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logoutUser();
    navigate('/', { replace: true });
  };

  return (
    <div className="app">
      <header className="navbar">
        <div className="container navbar-inner">
          <Link to="/" className="brand">
            <img src="/train.svg" alt="" width="28" height="28" />
            RailBook
          </Link>
          <nav aria-label="Main">
            <NavLink to="/" end className={navLinkClass}>
              Search
            </NavLink>
            <NavLink to="/pnr" className={navLinkClass}>
              PNR Status
            </NavLink>
            {user && (
              <NavLink to="/my-bookings" className={navLinkClass}>
                My bookings
              </NavLink>
            )}
          </nav>
          {/* Nothing until the session check finishes, so "Log in" doesn't flash for signed-in users. */}
          <div className="nav-account">
            {ready && user && (
              <>
                <span className="nav-user" title={user.email}>
                  Hi, {user.name.split(' ')[0]}
                </span>
                <button type="button" className="nav-link nav-button" onClick={handleLogout}>
                  Log out
                </button>
              </>
            )}
            {ready && !user && (
              <>
                <NavLink to="/login" className={navLinkClass}>
                  Log in
                </NavLink>
                <Link to="/register" className="btn btn-small nav-register">
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="container main">
        <Outlet />
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <span>RailBook: a MERN train reservation demo</span>
          <Link to="/admin">Admin portal</Link>
        </div>
      </footer>
    </div>
  );
}
