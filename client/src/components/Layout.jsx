import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const navLinkClass = ({ isActive }) => (isActive ? 'nav-link active' : 'nav-link');

// The passenger (user) portal. On phones the links fold into a menu behind a button.
export default function Layout() {
  const { ready, user, logoutUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // Close the phone menu after navigating, and with the Escape key.
  useEffect(() => setMenuOpen(false), [location.pathname, location.search]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (event) => event.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const handleLogout = async () => {
    await logoutUser();
    navigate('/', { replace: true });
  };

  return (
    <div className="app">
      <header className="navbar">
        <div className="container navbar-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">
              <img src="/train.svg" alt="" width="22" height="22" />
            </span>
            Patrigamini
          </Link>

          <button
            type="button"
            className="menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="main-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="menu-icon" aria-hidden="true" />
          </button>

          <div id="main-menu" className={`nav-menu ${menuOpen ? 'open' : ''}`}>
            <nav aria-label="Main" className="nav-links">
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
                    <span className="avatar" aria-hidden="true">
                      {user.name.charAt(0).toUpperCase()}
                    </span>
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
        </div>
      </header>

      <main className="container main">
        <Outlet />
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <div>
            <div className="footer-brand">Patrigamini</div>
            <div className="footer-note">A low-latency train reservation platform</div>
          </div>
          <nav className="footer-links" aria-label="Footer">
            <Link to="/">Search trains</Link>
            <Link to="/pnr">PNR status</Link>
            <Link to="/admin">Admin portal</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
