import { useCallback, useEffect, useState } from 'react';
import { getCampusStructureRequest } from '../api/campus';
import type { Building } from '../types/campus';
import { getErrorMessage } from '../utils/getErrorMessage';

/**
 * The campus buildings, floors and areas, with loading and error state.
 * `fresh` skips the page-wide cache on first load: the report form uses it so
 * a long-open tab never offers an area a guard has since retired.
 */
export const useCampusStructure = ({ fresh = false }: { fresh?: boolean } = {}) => {
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (fresh: boolean) => {
    setLoading(true);
    setError('');
    try {
      setBuildings(await getCampusStructureRequest(fresh));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load the campus layout'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(fresh);
  }, [load, fresh]);

  const reload = useCallback(() => load(true), [load]);
  return { buildings, loading, error, reload };
};
