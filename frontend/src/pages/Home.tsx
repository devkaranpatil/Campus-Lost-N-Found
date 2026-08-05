import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import Button from '../components/common/Button';
import { useAuth } from '../hooks/useAuth';

type HealthStatus = 'checking' | 'connected' | 'error';

const Home = () => {
  const { user } = useAuth();
  const [status, setStatus] = useState<HealthStatus>('checking');

  useEffect(() => {
    api
      .get('/health')
      .then(() => setStatus('connected'))
      .catch(() => setStatus('error'));
  }, []);

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50">
      <section className="mx-auto grid max-w-6xl gap-10 px-6 py-16 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
        <div>
          <div
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${
              status === 'connected'
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                : status === 'error'
                  ? 'bg-red-50 text-red-700 ring-1 ring-red-200'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                status === 'connected'
                  ? 'bg-emerald-500'
                  : status === 'error'
                    ? 'bg-red-500'
                    : 'animate-pulse bg-slate-400'
              }`}
            />
            {status === 'connected' && 'Backend connected'}
            {status === 'error' && 'Backend offline'}
            {status === 'checking' && 'Checking backend'}
          </div>

          <h1 className="mt-6 max-w-3xl text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
            A faster way for students to recover lost belongings.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-slate-600">
            Report lost or found items, browse campus posts, contact the
            reporter, and track whether an item has been claimed or returned.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/browse">
              <Button>Browse reports</Button>
            </Link>
            <Link to={user ? '/report/lost' : '/login'}>
              <Button variant="secondary">Report lost item</Button>
            </Link>
            <Link to={user ? '/report/found' : '/login'}>
              <Button variant="secondary">Report found item</Button>
            </Link>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid gap-3">
            {[
              ['Lost', 'Black Boat earbuds', 'Library', 'OPEN'],
              ['Found', 'Student ID card', 'Main Building', 'OPEN'],
              ['Found', 'Blue backpack', 'Canteen', 'CLAIMED'],
            ].map(([type, title, location, itemStatus]) => (
              <div
                key={title}
                className="rounded-lg border border-slate-200 bg-slate-50 p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {type}
                  </span>
                  <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
                    {itemStatus}
                  </span>
                </div>
                <h2 className="mt-3 text-base font-semibold text-slate-950">
                  {title}
                </h2>
                <p className="mt-1 text-sm text-slate-500">{location}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
};

export default Home;
