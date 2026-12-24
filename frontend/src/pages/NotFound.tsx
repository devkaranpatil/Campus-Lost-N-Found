import { Link } from 'react-router-dom';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import { homeFor } from '../custody/roles';
import { useAuth } from '../hooks/useAuth';

const NotFound = () => {
  const { user } = useAuth();

  return (
    <main className="app-page">
      <section className="page-frame">
        <h1 className="sr-only">Page not found</h1>
        <EmptyState
          icon="location"
          title="This page isn't on the map"
          message="The link may be old, or the page has moved."
          action={
            <Link to={homeFor(user?.role)}><Button>{user ? 'Back to my page' : 'Go home'}</Button></Link>
          }
        />
      </section>
    </main>
  );
};

export default NotFound;
