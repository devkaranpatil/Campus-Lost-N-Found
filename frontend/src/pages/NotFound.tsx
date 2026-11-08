import { Link } from 'react-router-dom';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import Icon from '../components/common/Icon';
import { useAuth } from '../hooks/useAuth';

const NotFound = () => {
  const { user } = useAuth();
  const home = user ? (user.role === 'ADMIN' ? '/admin' : '/dashboard') : '/';

  return (
    <main className="app-page">
      <section className="page-frame">
        <h1 className="sr-only">Page not found</h1>
        <EmptyState
          icon="location"
          title="This page isn't on the map"
          message="The link may be old, or the report was removed. Browse what's on the desk right now instead."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link to="/browse"><Button icon={<Icon name="search" size={16} />}>Browse reports</Button></Link>
              <Link to={home}><Button variant="secondary">{user ? 'Back to your desk' : 'Go home'}</Button></Link>
            </div>
          }
        />
      </section>
    </main>
  );
};

export default NotFound;
