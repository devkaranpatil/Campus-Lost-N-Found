import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import Footer from './components/layout/Footer';
import Navbar from './components/layout/Navbar';
import SignInCover from './components/layout/SignInCover';
import TopNav from './components/layout/TopNav';
import VerifyEmailBanner from './components/layout/VerifyEmailBanner';
import { AuthProvider } from './context/AuthContext';
import { NotificationsProvider } from './context/NotificationsContext';
import { ThemeProvider } from './context/ThemeContext';
import { homeFor } from './custody/roles';
import { useAuth } from './hooks/useAuth';
import Account from './pages/Account';
import Ask from './pages/Ask';
import AuthCallback from './pages/AuthCallback';
import Earlier from './pages/Earlier';
import Home from './pages/Home';
import Login from './pages/Login';
import NotFound from './pages/NotFound';
import Notifications from './pages/Notifications';
import Privacy from './pages/Privacy';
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
  const { pathname, search, hash, key } = useLocation();
  const navigation = useNavigationType();
  const { user, loading } = useAuth();
  const authPage = pathname === '/login' || pathname === '/register';
  // The site's own pages keep the site header and footer, signed in or not.
  const sitePage = !loading && !authPage && (!user || pathname === '/' || pathname === '/receipt' || pathname === '/privacy');
  // A new page or tab starts at the top and settles in; going back keeps the browser's place.
  const page = `${pathname}?${new URLSearchParams(search).get('tab') ?? ''}`;
  useEffect(() => {
    if (navigation !== 'POP' && !hash) window.scrollTo({ top: 0 });
  }, [page, navigation, hash]);

  return (
    <div className={`app-shell ${authPage || sitePage || !user ? 'app-shell--public' : ''}`}>
      {sitePage ? <TopNav /> : !authPage && user && <Navbar role={user.role} />}
      <div className="app-content">
        <VerifyEmailBanner />
        <Suspense fallback={<div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500" role="status">Loading…</div>}>
          <div key={page} className="page-in">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/receipt" element={<Receipt />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/forgot-password" element={<Navigate to="/login?reset" replace />} />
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
          </div>
        </Suspense>
        {sitePage && <Footer />}
      </div>
      <SignInCover />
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
