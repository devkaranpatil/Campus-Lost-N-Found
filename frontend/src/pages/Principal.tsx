import PageHeader from '../components/common/PageHeader';
import Tabs from '../components/common/Tabs';
import HighValueButton from '../components/desk/HighValueButton';
import ItemList from '../components/desk/ItemList';
import HighValueList from '../components/oversight/HighValueList';
import LogView from '../components/oversight/LogView';
import RedFlags from '../components/oversight/RedFlags';
import RestoreButton from '../components/oversight/RestoreButton';
import StaffActions from '../components/oversight/StaffActions';
import TraceItem from '../components/oversight/TraceItem';
import CampusOverview from '../components/review/CampusOverview';
import Disposals from '../components/review/Disposals';
import People from '../components/review/People';
import Queue from '../components/review/Queue';
import { useAuth } from '../hooks/useAuth';
import { useTab } from '../hooks/useTab';

const TABS = [
  { id: 'cases', label: 'Cases' },
  { id: 'disposals', label: 'Disposals' },
  { id: 'flags', label: 'Red flags' },
  { id: 'items', label: 'Items' },
  { id: 'trace', label: 'Trace an item' },
  { id: 'log', label: 'Log' },
  { id: 'people', label: 'People' },
  { id: 'rules', label: 'High-value list' },
  { id: 'campus', label: 'Campus' },
] as const;
type PrincipalTab = (typeof TABS)[number]['id'];

const Principal = () => {
  const { user } = useAuth();
  const [tab, setTab] = useTab<PrincipalTab>(TABS.map((entry) => entry.id));
  return (
    <main className="app-page">
      <section className="page-frame">
        <PageHeader kicker="Principal" title={TABS.find((entry) => entry.id === tab)!.label} />
        <Tabs label="Principal" tabs={TABS} current={tab} onChange={setTab} />
        {tab === 'cases' && <Queue basePath="/principal" order={['PRINCIPAL_REVIEW', 'APPROVED', 'ADMIN_REVIEW']} />}
        {tab === 'disposals' && <Disposals canDecide />}
        {tab === 'flags' && <RedFlags />}
        {tab === 'items' && <ItemList actions={(item, reload) => <><HighValueButton item={item} canRemove onDone={reload} />{item.state === 'MISSING' && <RestoreButton item={item} onDone={reload} />}</>} />}
        {tab === 'trace' && <TraceItem />}
        {tab === 'log' && <LogView />}
        {tab === 'people' && <People canSuspendStaff myId={user?.id} actions={(person, reload) => person.id !== user?.id && <StaffActions person={person} onDone={reload} />} />}
        {tab === 'rules' && <HighValueList />}
        {tab === 'campus' && <CampusOverview />}
      </section>
    </main>
  );
};

export default Principal;
