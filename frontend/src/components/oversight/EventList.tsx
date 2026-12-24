import { formatDateTime } from '../../custody/format';
import { actionLabel } from '../../custody/states';
import type { LogEntry } from '../../types/custody';

const show = (value: unknown) => (typeof value === 'object' ? JSON.stringify(value) : String(value));

const EventList = ({ events }: { events: LogEntry[] }) => (
  <ol className="divide-y divide-slate-100">
    {events.map((event) => (
      <li key={event.id} className="py-3 text-sm">
        <strong className="text-slate-950">{actionLabel(event.action)}</strong>
        <span className="text-slate-600"> by {event.actor_name} ({event.actor_role.toLowerCase()}), {formatDateTime(event.created_at)} · entry {event.id}</span>
        {event.reason && <p className="mt-1 break-words text-slate-700">{event.reason}</p>}
        {(event.old_values !== null || event.new_values !== null) && (
          <details className="mt-1 text-slate-600">
            <summary className="cursor-pointer">Values</summary>
            {event.old_values !== null && <p className="mt-1 break-all font-mono text-xs">Before: {show(event.old_values)}</p>}
            {event.new_values !== null && <p className="mt-1 break-all font-mono text-xs">After: {show(event.new_values)}</p>}
          </details>
        )}
      </li>
    ))}
  </ol>
);

export default EventList;
