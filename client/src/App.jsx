import { Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import Layout from './components/Layout';
import Loader from './components/Loader';
import { RequireAdmin, RequireUser } from './components/RequireAuth';
import Home from './pages/Home';
import SearchResults from './pages/SearchResults';
import BookTicket from './pages/BookTicket';
import BookJourney from './pages/BookJourney';
import BookingConfirmation from './pages/BookingConfirmation';
import JourneyDetails from './pages/JourneyDetails';
import PnrStatus from './pages/PnrStatus';
import MyBookings from './pages/MyBookings';
import Login from './pages/Login';
import Register from './pages/Register';
import NotFound from './pages/NotFound';
import lazyPage from './utils/lazyPage';

// The admin portal is a separate download, fetched only when someone opens /admin.
// Passengers (almost every visitor) never download it, so their first page loads faster.
// lazyPage reloads once if a file from an older deploy is gone (see utils/lazyPage.js).
const AdminLayout = lazyPage(() => import('./components/AdminLayout'));
const AdminLogin = lazyPage(() => import('./pages/admin/AdminLogin'));
const Dashboard = lazyPage(() => import('./pages/admin/Dashboard'));
const TrainList = lazyPage(() => import('./pages/admin/TrainList'));
const TrainEditor = lazyPage(() => import('./pages/admin/TrainEditor'));
const PassengerChart = lazyPage(() => import('./pages/admin/PassengerChart'));

export default function App() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<Loader text="Loading..." />}>
        <Routes>
          {/* Passenger portal */}
          <Route element={<Layout />}>
            {/* Public: anyone can search */}
            <Route path="/" element={<Home />} />
            <Route path="/search" element={<SearchResults />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />

            {/* Signed-in passengers only */}
            <Route element={<RequireUser />}>
              <Route path="/book/:trainId" element={<BookTicket />} />
              <Route path="/book-journey" element={<BookJourney />} />
              <Route path="/journey/:reference" element={<JourneyDetails />} />
              <Route path="/booking/:pnr" element={<BookingConfirmation />} />
              <Route path="/pnr" element={<PnrStatus />} />
              <Route path="/my-bookings" element={<MyBookings />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Route>

          {/* Admin portal: its own login page and its own layout */}
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route
            path="/admin"
            element={
              <RequireAdmin>
                <AdminLayout />
              </RequireAdmin>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="trains" element={<TrainList />} />
            <Route path="trains/new" element={<TrainEditor />} />
            <Route path="trains/:id/edit" element={<TrainEditor />} />
            <Route path="bookings" element={<PassengerChart />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
