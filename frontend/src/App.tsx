import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import Navbar from './components/layout/Navbar';
import ProtectedRoute from './routes/ProtectedRoute';
import AdminRoute from './routes/AdminRoute';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Browse from './pages/Browse';
import ReportItem from './pages/ReportItem';
import ItemDetails from './pages/ItemDetails';
import EditItem from './pages/EditItem';
import GuardDashboard from './pages/GuardDashboard';
import MyClaims from './pages/MyClaims';
import ManageReport from './pages/ManageReport';

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Navbar />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/browse" element={<Browse />} />
          <Route path="/items/:id" element={<ItemDetails />} />

          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/claims" element={<MyClaims />} />
            <Route path="/report/:type" element={<ReportItem />} />
            <Route path="/items/:id/edit" element={<EditItem />} />
            <Route path="/items/:id/manage" element={<ManageReport />} />
          </Route>

          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<GuardDashboard />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
