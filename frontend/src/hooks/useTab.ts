import { useSearchParams } from 'react-router-dom';

/** The open tab, kept in the address so links and the back button work. */
export const useTab = <T extends string>(tabs: readonly T[]) => {
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab') as T | null;
  const tab = asked && tabs.includes(asked) ? asked : tabs[0];
  return [tab, (next: T) => setParams(next === tabs[0] ? {} : { tab: next })] as const;
};
