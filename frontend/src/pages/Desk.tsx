import { useState } from 'react';
import Button from '../components/common/Button';
import PageHeader from '../components/common/PageHeader';
import Tabs from '../components/common/Tabs';
import CorrectionForm from '../components/desk/CorrectionForm';
import HandOver from '../components/desk/HandOver';
import HighValueButton from '../components/desk/HighValueButton';
import ItemList from '../components/desk/ItemList';
import LogItem from '../components/desk/LogItem';
import MyCorrections from '../components/desk/MyCorrections';
import { useTab } from '../hooks/useTab';
import type { DeskItemWithDetails } from '../types/custody';

const TABS = [
  { id: 'log', label: 'Log item' },
  { id: 'handover', label: 'Hand over' },
  { id: 'items', label: 'Items held' },
  { id: 'corrections', label: 'My corrections' },
] as const;
type DeskTab = (typeof TABS)[number]['id'];

/** The guard desk, designed for a phone first. */
const Desk = () => {
  const [tab, setTab] = useTab<DeskTab>(TABS.map((entry) => entry.id));
  const [correcting, setCorrecting] = useState<{ item: DeskItemWithDetails; reload: () => void } | null>(null);
  return (
    <main className="app-page">
      <section className="page-frame max-w-5xl">
        <PageHeader kicker="Guard desk" title={TABS.find((entry) => entry.id === tab)!.label} />
        <Tabs label="Guard desk" tabs={TABS} current={tab} onChange={setTab} />
        {tab === 'log' && <LogItem />}
        {tab === 'handover' && <HandOver />}
        {tab === 'items' && (
          <ItemList actions={(item, reload) => (
            <>
              {item.state === 'HELD' && <Button type="button" variant="secondary" onClick={() => setCorrecting({ item, reload })}>Ask for a correction</Button>}
              <HighValueButton item={item} onDone={reload} />
            </>
          )} />
        )}
        {tab === 'corrections' && <MyCorrections />}
        {correcting && <CorrectionForm item={correcting.item} onClose={() => setCorrecting(null)} onSent={correcting.reload} />}
      </section>
    </main>
  );
};

export default Desk;
