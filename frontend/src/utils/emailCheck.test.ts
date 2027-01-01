import { describe, expect, it, vi } from 'vitest';
import { canReceiveMail, suggestEmail } from './emailCheck';

const answers = (byType: Record<string, unknown>) =>
  vi.fn(async (url: string) => new Response(JSON.stringify(byType[new URL(url).searchParams.get('type')!]))) as unknown as typeof fetch;

describe('suggestEmail', () => {
  it('corrects a mistyped common domain', () => {
    expect(suggestEmail('asha@gmial.com')).toBe('asha@gmail.com');
    expect(suggestEmail('asha@gmail.co')).toBe('asha@gmail.com');
    expect(suggestEmail('asha@pict.edi')).toBe('asha@pict.edu');
    expect(suggestEmail(' asha@OUTLOK.com ')).toBe('asha@outlook.com');
  });
  it('leaves real domains alone', () => {
    for (const email of ['a@gmail.com', 'a@ymail.com', 'a@mail.com', 'a@pict.edu', 'a@student.mes.ac.in', 'a@yahoo.co.in', 'nonsense']) expect(suggestEmail(email)).toBeNull();
  });
});

describe('canReceiveMail', () => {
  it('accepts a domain with a mail server, and sends only the domain', async () => {
    const get = answers({ MX: { Status: 0, Answer: [{ type: 15, data: '10 mx.pict.edu.' }] } });
    expect(await canReceiveMail('asha@pict.edu', get)).toBe(true);
    expect(vi.mocked(get).mock.calls.flat().join(' ')).not.toContain('asha');
  });
  it('refuses a domain that does not exist', async () => {
    expect(await canReceiveMail('a@no-such.example', answers({ MX: { Status: 3 } }))).toBe(false);
  });
  it('refuses a domain that says it takes no mail', async () => {
    expect(await canReceiveMail('a@example.com', answers({ MX: { Status: 0, Answer: [{ type: 15, data: '0 .' }] } }))).toBe(false);
  });
  it('without a mail server listed, accepts only a domain with an address', async () => {
    expect(await canReceiveMail('a@old.example', answers({ MX: { Status: 0 }, A: { Status: 0, Answer: [{ type: 1, data: '192.0.2.1' }] } }))).toBe(true);
    expect(await canReceiveMail('a@empty.example', answers({ MX: { Status: 0 }, A: { Status: 0 } }))).toBe(false);
  });
  it('never blocks anyone when the lookup itself fails', async () => {
    expect(await canReceiveMail('a@pict.edu', vi.fn(async () => { throw new Error('offline'); }))).toBe(true);
    expect(await canReceiveMail('a@pict.edu', answers({ MX: { Status: 2 } }))).toBe(true);
  });
});
