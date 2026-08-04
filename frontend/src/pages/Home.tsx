import { useEffect, useState } from 'react';
import api from '../api/axios';

type HealthStatus = 'checking' | 'connected' | 'error';

const Home = () => {
  const [status, setStatus] = useState<HealthStatus>('checking');
  const [message, setMessage] = useState('');

  useEffect(() => {
    api
      .get('/health')
      .then((res) => {
        setStatus('connected');
        setMessage(res.data.message);
      })
      .catch(() => {
        setStatus('error');
        setMessage('Could not reach the backend. Is it running?');
      });
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="text-center space-y-4 p-8">
        <h1 className="text-3xl font-semibold text-slate-900">
          Campus Lost & Found
        </h1>
        <p className="text-slate-500">Phase 1 — Architecture & Setup</p>

        <div
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium ${
            status === 'connected'
              ? 'bg-green-100 text-green-700'
              : status === 'error'
                ? 'bg-red-100 text-red-700'
                : 'bg-slate-100 text-slate-600'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              status === 'connected'
                ? 'bg-green-500'
                : status === 'error'
                  ? 'bg-red-500'
                  : 'bg-slate-400 animate-pulse'
            }`}
          />
          {status === 'checking' && 'Checking backend connection...'}
          {status === 'connected' && message}
          {status === 'error' && message}
        </div>
      </div>
    </div>
  );
};

export default Home;
