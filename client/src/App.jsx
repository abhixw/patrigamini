import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import AdminLayout from './components/AdminLayout';
import { RequireAdmin, RequireUser } from './components/RequireAuth';
import Home from './pages/Home';
import SearchResults from './pages/SearchResults';
import BookTicket from './pages/BookTicket';
import BookingConfirmation from './pages/BookingConfirmation';
import PnrStatus from './pages/PnrStatus';
import MyBookings from './pages/MyBookings';
import Login from './pages/Login';
import Register from './pages/Register';
import NotFound from './pages/NotFound';
import AdminLogin from './pages/admin/AdminLogin';
import Dashboard from './pages/admin/Dashboard';
import TrainList from './pages/admin/TrainList';
import TrainEditor from './pages/admin/TrainEditor';
import PassengerChart from './pages/admin/PassengerChart';

export default function App() {
  return (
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
  );
}
