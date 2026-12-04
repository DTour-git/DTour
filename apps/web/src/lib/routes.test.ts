import { describe, expect, test } from 'vitest';
import { parseId } from './routes';

describe('parseId', () => {
  test('accepts positive whole numbers', () => {
    expect(parseId('1')).toBe(1);
    expect(parseId('123456')).toBe(123456);
  });
  test('rejects anything the threads query would fail on', () => {
    for (const raw of ['', '0', '-1', '01', '1.5', '1e3', 'abc', ' 1', '0x10', '99999999999999999999']) expect(parseId(raw)).toBeNull();
  });
});
