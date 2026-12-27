import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AssistantChat from './components/assistant/AssistantChat';
import Navbar from './components/layout/Navbar';
import VerifyEmailBanner from './components/layout/VerifyEmailBanner';
import { AuthProvider } from './context/AuthContext';
import { NotificationsProvider } from './context/NotificationsContext';
import { ThemeProvider } from './context/ThemeContext';
import { homeFor } from './custody/roles';
import { useAuth } from './hooks/useAuth';
import Account from './pages/Account';
import Ask from './pages/Ask';
import Earlier from './pages/Earlier';
import ForgotPassword from './pages/ForgotPassword';
import Home from './pages/Home';
import Login from './pages/Login';
import NotFound from './pages/NotFound';
import Notifications from './pages/Notifications';
import Receipt from './pages/Receipt';
import Receipts from './pages/Receipts';
import Register from './pages/Register';
import RequestDetails from './pages/RequestDetails';
import Requests from './pages/Requests';
import ResetPassword from './pages/ResetPassword';
import VerifyEmail from './pages/VerifyEmail';
import ProtectedRoute from './routes/ProtectedRoute';

// Staff screens load only for staff.
const Desk = lazy(() => import('./pages/Desk'));
const Admin = lazy(() => import('./pages/Admin'));
const Principal = lazy(() => import('./pages/Principal'));
const CasePage = lazy(() => import('./pages/CasePage'));

/** Old alerts, bookmarks and installed apps still open /dashboard. */
const ToHome = () => <Navigate to={homeFor(useAuth().user?.role)} replace />;

const AppRoutes = () => {
  const { pathname, key } = useLocation();
  const { user, loading } = useAuth();
  const authPage = pathname === '/login' || pathname === '/register';
  const publicPage = !authPage && !loading && !user;

  return (
    <div className={`app-shell ${authPage || publicPage ? 'app-shell--auth' : ''}`}>
      <Navbar />
      <div className="app-content">
        <VerifyEmailBanner />
        <Suspense fallback={<div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500" role="status">Loading…</div>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/receipt" element={<Receipt />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />

            <Route element={<ProtectedRoute />}>
              <Route path="/dashboard" element={<ToHome />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/account" element={<Account />} />
              <Route path="/earlier" element={<Earlier />} />
            </Route>
            <Route element={<ProtectedRoute roles={['STUDENT']} />}>
              <Route path="/ask" element={<Ask key={key} />} />
              <Route path="/requests" element={<Requests />} />
              <Route path="/requests/:id" element={<RequestDetails />} />
              <Route path="/receipts" element={<Receipts />} />
            </Route>
            <Route element={<ProtectedRoute roles={['GUARD']} />}>
              <Route path="/desk" element={<Desk />} />
            </Route>
            <Route element={<ProtectedRoute roles={['ADMIN']} />}>
              <Route path="/admin" element={<Admin />} />
              <Route path="/admin/cases/:id" element={<CasePage key={pathname} level="ADMIN" />} />
            </Route>
            <Route element={<ProtectedRoute roles={['PRINCIPAL']} />}>
              <Route path="/principal" element={<Principal />} />
              <Route path="/principal/cases/:id" element={<CasePage key={pathname} level="PRINCIPAL" />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
        {/* Inside .app-content so the helper picks up the theme mappings. */}
        {user?.role === 'STUDENT' && !user.suspended && <AssistantChat />}
      </div>
    </div>
  );
};

const App = () => (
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

export default App;
