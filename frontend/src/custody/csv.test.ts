import { expect, it } from 'vitest';
import { toCsv } from './csv';

it('quotes commas, quotes, new lines and objects', () => {
  expect(toCsv(['id', 'note'], [{ id: 1, note: 'a, "b"\nc' }, { id: 2, note: null }, { id: 3, note: { x: 1 } }]))
    .toBe('id,note\r\n1,"a, ""b""\nc"\r\n2,\r\n3,"{""x"":1}"');
});

it('stops a spreadsheet from running a cell as a formula', () => {
  expect(toCsv(['name'], [{ name: '=1+1' }, { name: '@x' }, { name: '-2' }])).toBe("name\r\n'=1+1\r\n'@x\r\n'-2");
});
