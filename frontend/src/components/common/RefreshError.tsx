import Button from './Button';

/** Shown above content that could not be refreshed. The content stays usable. */
const RefreshError = ({ message, onRetry }: { message: string; onRetry: () => void }) => message ? (
  <div className="app-error mb-5 flex flex-wrap items-center justify-between gap-3" role="alert">
    <span>This may be out of date. {message}</span>
    <Button type="button" variant="secondary" onClick={onRetry}>Refresh</Button>
  </div>
) : null;

export default RefreshError;
