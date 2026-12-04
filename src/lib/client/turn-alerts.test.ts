import { describe, expect, it } from 'vitest';
import { turnChange } from './turn-alerts.ts';

const waiting = (position: number) => ({ status: 'waiting', position });
const called = { status: 'called', position: null };

describe('turnChange', () => {
  it('says "next" when the customer moves up to first in line', () => {
    expect(turnChange(waiting(2), waiting(1))).toBe('next');
  });

  it('says "called" when staff call the customer', () => {
    expect(turnChange(waiting(1), called)).toBe('called');
    expect(turnChange(waiting(3), called)).toBe('called');
  });

  it('stays quiet when nothing new happened', () => {
    expect(turnChange(waiting(1), waiting(1))).toBeNull();
    expect(turnChange(called, called)).toBeNull();
    expect(turnChange(waiting(4), waiting(3))).toBeNull();
  });

  it('stays quiet right after joining or on the first load', () => {
    expect(turnChange(null, waiting(1))).toBeNull();
    expect(turnChange(undefined, called)).toBeNull();
  });
});
