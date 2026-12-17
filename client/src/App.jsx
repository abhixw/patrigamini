import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Home from './pages/Home';
import SearchResults from './pages/SearchResults';
import BookTicket from './pages/BookTicket';
import BookingConfirmation from './pages/BookingConfirmation';
import PnrStatus from './pages/PnrStatus';
import NotFound from './pages/NotFound';
import Dashboard from './pages/admin/Dashboard';
import TrainList from './pages/admin/TrainList';
import TrainEditor from './pages/admin/TrainEditor';
import PassengerChart from './pages/admin/PassengerChart';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/search" element={<SearchResults />} />
        <Route path="/book/:trainId" element={<BookTicket />} />
        <Route path="/booking/:pnr" element={<BookingConfirmation />} />
        <Route path="/pnr" element={<PnrStatus />} />
        <Route path="/admin" element={<Dashboard />} />
        <Route path="/admin/trains" element={<TrainList />} />
        <Route path="/admin/trains/new" element={<TrainEditor />} />
        <Route path="/admin/trains/:id/edit" element={<TrainEditor />} />
        <Route path="/admin/bookings" element={<PassengerChart />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
