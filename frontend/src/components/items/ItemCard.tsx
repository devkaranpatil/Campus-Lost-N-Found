/**
 * Reusable React UI component used by the frontend pages.
 *
 * File: frontend/src/components/items/ItemCard.tsx
 */

import { Link } from 'react-router-dom';
import Icon, { type IconName } from '../common/Icon';
import type { Item } from '../../types/item';
import { getReporterName } from '../../utils/itemOwner';
import StatusBadge from './StatusBadge';

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(value));

const categoryVisual: Record<string, { icon: IconName; color: string }> = {
  Electronics: { icon: 'sparkle', color: 'linear-gradient(135deg, #305ed4, #182b75)' },
  'ID Cards': { icon: 'user', color: 'linear-gradient(135deg, #4b90d9, #235687)' },
  Wallets: { icon: 'bookmark', color: 'linear-gradient(135deg, #a56bd1, #5c327e)' },
  Keys: { icon: 'key', color: 'linear-gradient(135deg, #df8758, #974125)' },
  Books: { icon: 'file', color: 'linear-gradient(135deg, #1e9b86, #0e564d)' },
  'Study Material': { icon: 'file', color: 'linear-gradient(135deg, #4f83ca, #254b80)' },
  Stationery: { icon: 'tag', color: 'linear-gradient(135deg, #bd70d9, #774088)' },
  Bags: { icon: 'box', color: 'linear-gradient(135deg, #d87252, #863829)' },
  Clothing: { icon: 'tag', color: 'linear-gradient(135deg, #596ee3, #2d3f99)' },
  Accessories: { icon: 'sparkle', color: 'linear-gradient(135deg, #30a99a, #11665d)' },
  Other: { icon: 'box', color: 'linear-gradient(135deg, #718078, #405048)' },
};

const ItemCard = ({ item }: { item: Item }) => {
  const visual = categoryVisual[item.category] || categoryVisual.Other;

  return (
    <article className="item-card">
      <div className="item-visual" style={{ background: visual.color }}>
        {item.image?.url ? (
          <img src={item.image.url} alt={item.title} loading="lazy" />
        ) : (
          <span className="item-visual-symbol" aria-hidden="true">
            <Icon name={visual.icon} size={54} />
          </span>
        )}
        <span className={`item-type-tag item-type-tag--${item.type.toLowerCase()}`}>
          {item.type === 'FOUND' ? 'Found' : 'Lost'}
        </span>
      </div>

      <div className="item-copy">
        <div className="item-card-head">
          <div className="min-w-0">
            <p className="item-category">{item.category}</p>
            <h2 className="item-card-title">{item.title}</h2>
          </div>
          <StatusBadge status={item.status} />
        </div>

        <p className="item-card-description">{item.description}</p>
        <p className="item-location"><Icon name="location" size={13} /> {item.location}</p>

        <Link to={`/items/${item._id}`} className="item-card-footer" aria-label={`View ${item.title}`}>
          <span>{formatDate(item.itemDate)} · {getReporterName(item)}</span>
          <strong>View <Icon name="arrow-right" size={13} /></strong>
        </Link>
      </div>
    </article>
  );
};

export default ItemCard;
