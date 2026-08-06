import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import Button from '../common/Button';

const Navbar = () => {
  const { user, logout, loading } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className="border-b border-slate-200 bg-white">
      <nav className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
        <Link to="/" className="text-lg font-semibold text-slate-900">
          Campus Lost & Found
        </Link>

        <div className="flex items-center gap-3">
          <Link
            to="/browse"
            className="text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            Browse
          </Link>
          {loading ? null : user ? (
            <>
              <Link
                to="/report/found"
                className="hidden text-sm font-medium text-slate-600 hover:text-slate-900 sm:inline"
              >
                Report
              </Link>
              <Link
                to="/dashboard"
                className="text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                Dashboard
              </Link>
              <Link
                to="/claims"
                className="hidden text-sm font-medium text-slate-600 hover:text-slate-900 sm:inline"
              >
                My Claims
              </Link>
              {user.role === 'ADMIN' && (
                <Link
                  to="/admin"
                  className="text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Guard Desk
                </Link>
              )}
              <span className="text-sm text-slate-400">
                Hi, {user.name.split(' ')[0]}
              </span>
              <Button variant="secondary" onClick={handleLogout}>
                Logout
              </Button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                Login
              </Link>
              <Link to="/register">
                <Button variant="primary">Sign Up</Button>
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
};

export default Navbar;
