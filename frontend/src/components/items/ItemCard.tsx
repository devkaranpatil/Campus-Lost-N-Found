import { Link } from 'react-router-dom';
import type { Item } from '../../types/item';
import { getReporterName } from '../../utils/itemOwner';
import StatusBadge from './StatusBadge';

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));

const ItemCard = ({ item }: { item: Item }) => {
  return (
    <article className="flex h-full flex-col rounded-lg border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md">
      {item.image?.url && (
        <img
          src={item.image.url}
          alt={item.title}
          className="mb-4 h-40 w-full rounded-lg object-cover"
          loading="lazy"
        />
      )}

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2">
            <StatusBadge type={item.type} />
            <StatusBadge status={item.status} />
          </div>
          <h2 className="mt-3 line-clamp-2 text-lg font-semibold text-slate-950">
            {item.title}
          </h2>
        </div>
      </div>

      <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-600">
        {item.description}
      </p>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
            Category
          </dt>
          <dd className="mt-1 text-slate-700">{item.category}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
            Location
          </dt>
          <dd className="mt-1 text-slate-700">{item.location}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
            Date
          </dt>
          <dd className="mt-1 text-slate-700">{formatDate(item.itemDate)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
            Reporter
          </dt>
          <dd className="mt-1 truncate text-slate-700">
            {getReporterName(item)}
          </dd>
        </div>
      </dl>

      <Link
        to={`/items/${item._id}`}
        className="mt-5 inline-flex text-sm font-semibold text-slate-950 hover:underline"
      >
        View details
      </Link>
    </article>
  );
};

export default ItemCard;
