import { describe, expect, it } from 'vitest';
import { newArrivals } from './join-chime.ts';

describe('newArrivals', () => {
  it('returns only entries that were not seen before, in line order', () => {
    const known = new Set(['a', 'b']);
    expect(newArrivals(known, [{ id: 'a' }, { id: 'c' }, { id: 'b' }, { id: 'd' }])).toEqual([{ id: 'c' }, { id: 'd' }]);
  });

  it('returns nothing when the line only got shorter', () => {
    expect(newArrivals(new Set(['a', 'b']), [{ id: 'b' }])).toEqual([]);
  });
});
