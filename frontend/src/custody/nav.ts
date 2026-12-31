import type { IconName } from '../components/common/Icon';
import type { UserRole } from '../types/user';

export interface NavItem { to: string; label: string; icon: IconName; /** Shorter, for the phone bar. */ short?: string }
export interface NavGroup { caption?: string; items: NavItem[] }

const alerts: NavItem = { to: '/notifications', label: 'Alerts', icon: 'bell' };
const earlier: NavItem = { to: '/earlier', label: 'Earlier reports', icon: 'history' };

/** Every page of each role, as the left panel shows it. */
export const NAV: Record<UserRole, NavGroup[]> = {
  STUDENT: [
    { items: [
      { to: '/ask', label: 'Ask about an item', short: 'Ask', icon: 'search' },
      { to: '/requests', label: 'My requests', short: 'Requests', icon: 'clipboard' },
      { to: '/receipts', label: 'My receipts', short: 'Receipts', icon: 'file' },
      alerts,
      earlier,
    ] },
  ],
  GUARD: [
    { items: [
      { to: '/desk', label: 'Log item', icon: 'plus' },
      { to: '/desk?tab=handover', label: 'Hand over', icon: 'key' },
      { to: '/desk?tab=items', label: 'Items held', icon: 'box' },
      { to: '/desk?tab=corrections', label: 'My corrections', icon: 'pencil' },
      alerts,
    ] },
  ],
  ADMIN: [
    { caption: 'Requests', items: [
      { to: '/admin', label: 'Review queue', short: 'Review', icon: 'clipboard' },
      { to: '/admin?tab=closed', label: 'Closed requests', icon: 'x-circle' },
      alerts,
    ] },
    { caption: 'Desk', items: [
      { to: '/admin?tab=items', label: 'Items', icon: 'box' },
      { to: '/admin?tab=corrections', label: 'Corrections', icon: 'pencil' },
      { to: '/admin?tab=count', label: 'Stock count', icon: 'check' },
      { to: '/admin?tab=disposals', label: 'Disposals', icon: 'trash' },
    ] },
    { caption: 'College', items: [
      { to: '/admin?tab=students', label: 'Students', icon: 'users' },
      { to: '/admin?tab=campus', label: 'Campus', icon: 'location' },
      earlier,
    ] },
  ],
  PRINCIPAL: [
    { caption: 'Decide', items: [
      { to: '/principal', label: 'Cases', icon: 'clipboard' },
      { to: '/principal?tab=disposals', label: 'Disposals', icon: 'trash' },
      alerts,
    ] },
    { caption: 'Oversight', items: [
      { to: '/principal?tab=flags', label: 'Red flags', icon: 'flag' },
      { to: '/principal?tab=trace', label: 'Trace an item', icon: 'search' },
      { to: '/principal?tab=log', label: 'Log', icon: 'file' },
    ] },
    { caption: 'Manage', items: [
      { to: '/principal?tab=items', label: 'Items', icon: 'box' },
      { to: '/principal?tab=people', label: 'People', icon: 'users' },
      { to: '/principal?tab=rules', label: 'High-value list', icon: 'tag' },
      { to: '/principal?tab=campus', label: 'Campus', icon: 'location' },
      earlier,
    ] },
  ],
};

/** The pages in the phone's bottom bar; the rest are under More. */
const PHONE: Record<UserRole, string[]> = {
  STUDENT: ['/ask', '/requests', '/receipts', '/notifications'],
  GUARD: ['/desk', '/desk?tab=handover', '/desk?tab=items', '/notifications'],
  ADMIN: ['/admin', '/admin?tab=items', '/notifications'],
  PRINCIPAL: ['/principal', '/principal?tab=log', '/notifications'],
};

const all = (role: UserRole) => NAV[role].flatMap((group) => group.items);
export const phoneItems = (role: UserRole) => PHONE[role].map((to) => all(role).find((item) => item.to === to)!);

const tabOf = (query = '') => new URLSearchParams(query).get('tab');

/** The panel entry for an address. An unknown tab shows the first page, so it counts as that one. */
export const currentItem = (role: UserRole, pathname: string, search: string): NavItem | undefined => {
  const items = all(role);
  const tab = tabOf(search);
  return (tab && items.find((item) => { const [path, query] = item.to.split('?'); return path === pathname && tabOf(query) === tab; }))
    || items.find((item) => !item.to.includes('?') && (pathname === item.to || pathname.startsWith(`${item.to}/`)));
};
