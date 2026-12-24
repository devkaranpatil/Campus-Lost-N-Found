interface TabsProps<T extends string> {
  label: string;
  tabs: readonly { id: T; label: string; count?: number }[];
  current: T;
  onChange: (tab: T) => void;
}

const Tabs = <T extends string>({ label, tabs, current, onChange }: TabsProps<T>) => (
  <nav className="status-tabs mb-6" aria-label={label}>
    {tabs.map((tab) => (
      <button
        key={tab.id}
        type="button"
        aria-current={tab.id === current ? 'page' : undefined}
        className={`status-tab min-h-11 ${tab.id === current ? 'status-tab--active' : ''}`}
        onClick={() => onChange(tab.id)}
      >
        {tab.label}
        {tab.count ? <span>{tab.count}</span> : null}
      </button>
    ))}
  </nav>
);

export default Tabs;
