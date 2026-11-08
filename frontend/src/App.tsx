import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { NotificationsProvider } from './context/NotificationsContext';
import VerifyEmailBanner from './components/layout/VerifyEmailBanner';
import AssistantChat from './components/assistant/AssistantChat';
import { useAuth } from './hooks/useAuth';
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
import Notifications from './pages/Notifications';
import Account from './pages/Account';
import VerifyEmail from './pages/VerifyEmail';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import NotFound from './pages/NotFound';

const AppRoutes = () => {
  const { pathname } = useLocation();
  const { user, loading } = useAuth();
  const authPage = pathname === '/login' || pathname === '/register';
  const publicPage = !authPage && !loading && !user;

  return (
    <div className={`app-shell ${authPage || publicPage ? 'app-shell--auth' : ''}`}>
      <Navbar />
      <div className="app-content">
          <VerifyEmailBanner />
          <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/browse" element={<Browse />} />
          <Route path="/items/:id" element={<ItemDetails />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/claims" element={<MyClaims />} />
            <Route path="/report/:type" element={<ReportItem />} />
            <Route path="/items/:id/edit" element={<EditItem />} />
            <Route path="/items/:id/manage" element={<ManageReport />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/account" element={<Account />} />
          </Route>

          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<GuardDashboard />} />
          </Route>

          <Route path="*" element={<NotFound />} />
          </Routes>
          {/* Inside .app-content so the helper picks up the theme mappings. */}
          {!authPage && <AssistantChat />}
      </div>
    </div>
  );
};

function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <NotificationsProvider>
            <AppRoutes />
          </NotificationsProvider>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}

export default App;
