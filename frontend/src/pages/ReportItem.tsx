/**
 * Frontend page component rendered by the application router.
 *
 * File: frontend/src/pages/ReportItem.tsx
 */

import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { createItemRequest } from '../api/items';
import ItemForm from '../components/items/ItemForm';
import type { ItemPayload, ItemType } from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';

const ReportItem = () => {
  const navigate = useNavigate();
  const { type } = useParams();
  const reportType: ItemType = type === 'found' ? 'FOUND' : 'LOST';
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submitLocked = useRef(false);

  const handleSubmit = async (payload: ItemPayload) => {
    if (submitting || submitLocked.current) return;

    submitLocked.current = true;
    setError('');
    setSubmitting(true);
    try {
      const item = await createItemRequest(payload);
      navigate(`/items/${item._id}`);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not create report'));
    } finally {
      setSubmitting(false);
      submitLocked.current = false;
    }
  };

  return (
    <main className="app-page">
      <section className="report-surface mx-auto">
        {error && (
          <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}
        <ItemForm
          type={reportType}
          submitting={submitting}
          onSubmit={handleSubmit}
        />
      </section>
    </main>
  );
};

export default ReportItem;
