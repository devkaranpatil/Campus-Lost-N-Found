import type { ReactNode } from 'react';
import Button from './Button';

interface LoadStateProps { loading: boolean; error: string; onRetry: () => void; children: ReactNode }

/** The loading placeholder, the error with a retry, or the content. */
const LoadState = ({ loading, error, onRetry, children }: LoadStateProps) => {
  if (error) {
    return (
      <div className="app-error flex flex-wrap items-center justify-between gap-3" role="alert">
        <span>{error}</span>
        <Button type="button" variant="secondary" onClick={onRetry}>Try again</Button>
      </div>
    );
  }
  if (loading) return <div className="h-40 animate-pulse rounded-lg border border-slate-200 bg-white" role="status" aria-label="Loading" />;
  return children;
};

export default LoadState;
