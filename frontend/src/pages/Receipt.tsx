import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import ReceiptCheck from '../components/requests/ReceiptCheck';

/** Public: anyone holding a receipt can check the item was logged. */
const Receipt = () => (
  <main className="app-page">
    <section className="page-frame max-w-3xl">
      <PageHeader kicker="Finder's receipt" title="Check a receipt" subtitle="Handed something in at the guard desk? The guard gives you a code. Enter it here to see that the item was logged." />
      <Panel><ReceiptCheck /></Panel>
    </section>
  </main>
);

export default Receipt;
