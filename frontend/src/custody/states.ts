/** What the student sees. The two staff review states arrive as BEING_CHECKED. */
export const REQUEST_STATES = ['NOT_AT_DESK', 'QUESTIONS', 'BEING_CHECKED', 'APPROVED', 'COLLECTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'] as const;
export type RequestState = (typeof REQUEST_STATES)[number];
/** What staff see. */
export type CaseState = Exclude<RequestState, 'BEING_CHECKED'> | 'ADMIN_REVIEW' | 'PRINCIPAL_REVIEW';
export const ITEM_STATES = ['HELD', 'RESERVED', 'RETURNED', 'DISPOSAL_PROPOSED', 'DISPOSED', 'MISSING'] as const;
export type ItemState = (typeof ITEM_STATES)[number];

type Tone = 'open' | 'claimed' | 'returned' | 'rejected' | 'found';
interface Shown { label: string; tone: Tone }

const REQUESTS: Record<RequestState, Shown & { message: string }> = {
  NOT_AT_DESK: { label: 'Not at the desk', tone: 'returned', message: "Not at the desk. We'll tell you if that changes." },
  QUESTIONS: { label: 'Answer questions', tone: 'claimed', message: 'Verification started. Answer a few questions about your item.' },
  BEING_CHECKED: { label: 'Being checked', tone: 'found', message: 'The college is checking your answers. An admin may ask more here.' },
  APPROVED: { label: 'Ready to collect', tone: 'open', message: 'Approved. Bring your college ID and pickup code to the guard desk.' },
  COLLECTED: { label: 'Collected', tone: 'returned', message: "This item was handed over. If that wasn't you, tell the college at once." },
  REJECTED: { label: 'Not approved', tone: 'rejected', message: 'The college did not approve this request. The reason is below.' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'returned', message: 'This request is closed. You can send a new one at any time.' },
  EXPIRED: { label: 'Closed', tone: 'returned', message: 'This request closed because its time ran out. You can send a new one.' },
};
const CASES: Record<CaseState, Shown> = {
  ...REQUESTS,
  ADMIN_REVIEW: { label: 'With an admin', tone: 'claimed' },
  PRINCIPAL_REVIEW: { label: 'With the principal', tone: 'found' },
};
const ITEMS: Record<ItemState, Shown> = {
  HELD: { label: 'At the desk', tone: 'open' },
  RESERVED: { label: 'Approved for a student', tone: 'claimed' },
  RETURNED: { label: 'Handed over', tone: 'returned' },
  DISPOSAL_PROPOSED: { label: 'Disposal proposed', tone: 'claimed' },
  DISPOSED: { label: 'Disposed of', tone: 'returned' },
  MISSING: { label: 'Missing', tone: 'rejected' },
};

export const requestState = (state: RequestState) => REQUESTS[state];
export const caseState = (state: CaseState) => CASES[state];
export const itemState = (state: ItemState) => ITEMS[state];

const URGENCY: RequestState[] = ['APPROVED', 'QUESTIONS', 'BEING_CHECKED', 'NOT_AT_DESK'];
const rank = (state: RequestState) => (URGENCY.includes(state) ? URGENCY.indexOf(state) : URGENCY.length);

/** Requests that need the student first, then the newest. */
export const sortRequests = <T extends { state: RequestState; created_at: string }>(requests: T[]) =>
  [...requests].sort((a, b) => rank(a.state) - rank(b.state) || b.created_at.localeCompare(a.created_at));

/** "ITEM_LOGGED" -> "Item logged" */
export const actionLabel = (action: string) => {
  const words = action.toLowerCase().replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};
