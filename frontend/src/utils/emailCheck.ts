import { distance } from './distance';

const COMMON = ['gmail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com', 'pict.edu'];
/** Real mail services whose names are close to a common one. */
const REAL = ['ymail.com', 'mail.com', 'email.com', 'gmx.com', 'yahoo.co.in', 'yahoo.in', 'outlook.in'];

const domainOf = (email: string) => email.trim().toLowerCase().split('@')[1] ?? '';

/** The address with a mistyped common domain corrected ("asha@gmial.com"), or null when it looks fine. */
export const suggestEmail = (email: string): string | null => {
  const domain = domainOf(email);
  if (!domain || COMMON.includes(domain) || REAL.includes(domain)) return null;
  const close = COMMON.find((known) => distance(domain, known) <= (known.length > 8 ? 2 : 1));
  return close ? `${email.trim().split('@')[0]}@${close}` : null;
};

interface DnsAnswer { Status: number; Answer?: { type: number; data: string }[] }
const MX = 15;
const A = 1;

/**
 * Whether the part after the @ can receive mail. Asks a public DNS service, and
 * sends it only the domain. It can't tell whether the person's own mailbox
 * exists: the confirmation link does that. If the lookup fails, nobody is blocked.
 */
export const canReceiveMail = async (email: string, get: typeof fetch = fetch): Promise<boolean> => {
  const look = async (type: 'MX' | 'A') => {
    const response = await get(`https://dns.google/resolve?name=${encodeURIComponent(domainOf(email))}&type=${type}`, { signal: AbortSignal.timeout(4000) });
    return (await response.json()) as DnsAnswer;
  };
  try {
    const mx = await look('MX');
    if (mx.Status === 3) return false; // No such domain.
    if (mx.Status !== 0) return true;
    const servers = (mx.Answer ?? []).filter((answer) => answer.type === MX);
    if (servers.length) return servers.some((server) => !/^\d+ \.$/.test(server.data)); // "0 ." means no mail here.
    const address = await look('A');
    return address.Status !== 0 || (address.Answer ?? []).some((answer) => answer.type === A);
  } catch {
    return true;
  }
};
