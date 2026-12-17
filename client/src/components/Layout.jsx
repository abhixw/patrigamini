import { Link, NavLink, Outlet } from 'react-router-dom';

const navLinkClass = ({ isActive }) => (isActive ? 'nav-link active' : 'nav-link');

export default function Layout() {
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
            <NavLink to="/admin" className={navLinkClass}>
              Admin
            </NavLink>
          </nav>
        </div>
      </header>

      <main className="container main">
        <Outlet />
      </main>

      <footer className="footer">
        <div className="container">RailBook: a MERN train reservation demo</div>
      </footer>
    </div>
  );
}
