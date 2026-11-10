import { useCallback, useEffect, useState } from 'react';
import { getCampusStructureRequest } from '../api/campus';
import type { Building } from '../types/campus';
import { getErrorMessage } from '../utils/getErrorMessage';

/** The campus buildings, floors and areas, with loading and error state. */
export const useCampusStructure = () => {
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
    void load(false);
  }, [load]);

  const reload = useCallback(() => load(true), [load]);
  return { buildings, loading, error, reload };
};
