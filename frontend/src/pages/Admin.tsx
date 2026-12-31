import { getDeskSettings } from '../api/desk';
import PageHeader from '../components/common/PageHeader';
import HighValueButton from '../components/desk/HighValueButton';
import ItemList from '../components/desk/ItemList';
import CampusOverview from '../components/review/CampusOverview';
import Corrections from '../components/review/Corrections';
import Disposals from '../components/review/Disposals';
import People from '../components/review/People';
import ProposeDisposal from '../components/review/ProposeDisposal';
import Queue from '../components/review/Queue';
import StockCheck from '../components/review/StockCheck';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { useTab } from '../hooks/useTab';

const TABS = [
  { id: 'queue', label: 'Review queue' },
  { id: 'closed', label: 'Closed requests' },
  { id: 'items', label: 'Items' },
  { id: 'corrections', label: 'Corrections' },
  { id: 'count', label: 'Stock count' },
  { id: 'disposals', label: 'Disposals' },
  { id: 'students', label: 'Students' },
  { id: 'campus', label: 'Campus' },
] as const;
type AdminTab = (typeof TABS)[number]['id'];

const Admin = () => {
  const { user } = useAuth();
  const [tab] = useTab<AdminTab>(TABS.map((entry) => entry.id));
  const { data: settings } = useLoad(getDeskSettings);
  return (
    <main className="app-page">
      <section className="page-frame">
        <PageHeader title={TABS.find((entry) => entry.id === tab)!.label} />
        {tab === 'queue' && <Queue key="queue" basePath="/admin" />}
        {tab === 'closed' && <Queue key="closed" basePath="/admin" closed />}
        {tab === 'items' && (
          <ItemList actions={(item, reload) => (
            <>
              <HighValueButton item={item} onDone={reload} />
              <ProposeDisposal item={item} afterDays={settings?.disposal_after_days ?? 60} onDone={reload} />
            </>
          )} />
        )}
        {tab === 'corrections' && <Corrections />}
        {tab === 'count' && <StockCheck />}
        {tab === 'disposals' && <Disposals />}
        {tab === 'students' && <People role="STUDENT" myId={user?.id} />}
        {tab === 'campus' && <CampusOverview />}
      </section>
    </main>
  );
};

export default Admin;
