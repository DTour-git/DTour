import { describe, expect, it } from 'vitest';
import { mergeLatestLounge, type LoungeMessage } from './api';

const at = (n: number) => new Date(Date.UTC(2026, 11, 8, 12, 0, n)).toISOString();
const msg = (id: number, extra: Partial<LoungeMessage> = {}): LoungeMessage => ({
  id,
  room_slug: 'general',
  body: `m${id}`,
  created_at: at(id),
  promoted_thread_id: null,
  author: { id: 'a', handle: 'a' } as LoungeMessage['author'],
  society: null,
  ...extra,
});
const ids = (r: LoungeMessage[]) => r.map((m) => m.id);

describe('mergeLatestLounge', () => {
  it('adds messages sent while the connection was down', () => {
    const r = mergeLatestLounge([msg(1), msg(2)], [msg(1), msg(2), msg(3), msg(4)]);
    expect(ids(r)).toEqual([1, 2, 3, 4]);
  });

  it('drops messages deleted meanwhile and takes edits from the fresh copy', () => {
    const r = mergeLatestLounge([msg(1), msg(2), msg(3)], [msg(1), msg(3, { body: 'edited' })]);
    expect(ids(r)).toEqual([1, 3]);
    expect(r[1].body).toBe('edited');
  });

  it('keeps older pages loaded by scrolling up', () => {
    const r = mergeLatestLounge([msg(1), msg(2), msg(3), msg(4)], [msg(3), msg(4), msg(5)], 3);
    expect(ids(r)).toEqual([1, 2, 3, 4, 5]);
  });

  it('restarts from the fresh page when more than a page was missed', () => {
    const r = mergeLatestLounge([msg(1), msg(2)], [msg(10), msg(11), msg(12)], 3);
    expect(ids(r)).toEqual([10, 11, 12]);
  });

  it('keeps a short fresh page even with no overlap: nothing can be missing between', () => {
    expect(ids(mergeLatestLounge([msg(1)], [msg(5)], 3))).toEqual([1, 5]);
  });

  it('keeps an unsent message at the end until it arrives', () => {
    const pending = msg(-1, { body: 'hello', created_at: at(99), pending: true });
    expect(ids(mergeLatestLounge([msg(1), pending], [msg(1), msg(2)]))).toEqual([1, 2, -1]);
    expect(ids(mergeLatestLounge([msg(1), pending], [msg(1), msg(2, { body: 'hello' })]))).toEqual([1, 2]);
  });

  it("doesn't count an old message with the same text as the unsent one arriving", () => {
    const pending = msg(-1, { body: 'm1', pending: true });
    expect(ids(mergeLatestLounge([msg(1), pending], [msg(1)]))).toEqual([1, -1]);
  });

  it('empties when the room has been cleared, keeping unsent messages', () => {
    const pending = msg(-1, { body: 'x', pending: true });
    expect(ids(mergeLatestLounge([msg(1), pending], []))).toEqual([-1]);
  });
});
