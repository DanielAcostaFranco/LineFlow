import { describe, expect, it } from 'vitest';
import { businessDate, closingTimestamp, freezeCutoff, roundMinutes, serviceAverage } from './service-timing';
import { applyHostAction, refreshTiming, type HostTiming } from './mock-host-timing';

const morning = Date.parse('2026-12-02T17:00:00Z'); // 10am Boise
const state = (): HostTiming => ({ waiting: [{ number: 'A1', name: 'Alex' }, { number: 'A2', name: 'Sam' }], active: [], samples: [], status: 'closed', initialMinutes: 20, timeZone: 'America/Boise', closingTime: '17:00', slots: 2, capacity: 25, day: null, closedForDay: null });
const sample = (minutes: number, i = 0) => ({ ticket: String(i), startedAt: i * 3600000, endedAt: i * 3600000 + minutes * 60000 });
describe('automatic service average', () => {
  it('uses initial estimate until three valid samples exist', () => {
    expect(serviceAverage([sample(2), sample(3)], 20)).toEqual({ minutes: 20, count: 2, measured: false });
    expect(serviceAverage([10, 15, 20].map(sample), 20)).toEqual({ minutes: 15, count: 3, measured: true });
  });
  it('uses only the latest 20 valid completed samples', () => {
    expect(serviceAverage([sample(100), ...Array.from({length:20}, (_, i) => sample(10, i + 1))], 20).minutes).toBe(10);
    expect(serviceAverage([sample(-10), sample(0), {ticket:'bad', startedAt: NaN, endedAt: 100}], 20).count).toBe(0);
  });
});
describe('simple cutoff', () => {
  it('freezes 4:40pm for a 5pm closing and 20 minute estimate in business timezone', () => {
    const day = freezeCutoff(morning, 'America/Boise', '17:00', 20);
    expect(day.closesAt).toBe(Date.parse('2026-12-03T00:00:00Z'));
    expect(day.cutoffAt).toBe(Date.parse('2026-12-02T23:40:00Z'));
  });
  it('handles summer DST and a business date different from UTC', () => {
    expect(closingTimestamp(Date.parse('2026-07-02T17:00:00Z'), 'America/Boise', '17:00')).toBe(Date.parse('2026-07-02T23:00:00Z'));
    expect(businessDate(Date.parse('2026-12-03T02:00:00Z'), 'America/Boise')).toBe('2026-12-02');
  });
  it('closes at the exact cutoff, preserves tickets and prevents reopening', () => {
    const open = applyHostAction(state(), {type:'open'}, morning);
    const boundary = open.day!.cutoffAt;
    expect(refreshTiming(open, boundary - 1).status).toBe('open');
    const closed = refreshTiming(open, boundary);
    expect(closed.status).toBe('closed');
    expect(closed.waiting).toEqual(open.waiting);
    expect(() => applyHostAction(closed, {type:'open'}, boundary)).toThrow();
  });
  it('does not move cutoff when average changes or queue is paused/resumed', () => {
    let open = applyHostAction(state(), {type:'open'}, morning);
    const cutoff = open.day!.cutoffAt;
    open.samples = Array.from({length:3}, (_, i) => sample(5, i));
    open = applyHostAction(open, {type:'paused'}, morning + 1000);
    open = applyHostAction(open, {type:'open'}, morning + 2000);
    expect(open.day!.cutoffAt).toBe(cutoff);
    const nextDay = applyHostAction(open, {type:'open'}, morning + 86400000);
    expect(nextDay.day!.averageMinutes).toBe(5);
    expect(nextDay.day!.cutoffAt).toBe(nextDay.day!.closesAt - 5 * 60000);
  });
  it('manual close prevents same-day reopening but permits serving existing tickets', () => {
    const closed = applyHostAction(state(), {type:'closed'}, morning);
    expect(() => applyHostAction(closed, {type:'open'}, morning)).toThrow();
    expect(applyHostAction(closed, {type:'call'}, morning).active).toHaveLength(1);
  });
});
describe('service timestamps', () => {
  it('does not time called customers; guards duplicate starts and completions', () => {
    let s = applyHostAction(state(), {type:'call'}, morning);
    expect(s.active[0].startedAt).toBeUndefined();
    expect(() => applyHostAction(s, {type:'complete', ticket:'A1'}, morning)).toThrow();
    s = applyHostAction(s, {type:'serve', ticket:'A1'}, morning + 60000);
    expect(() => applyHostAction(s, {type:'serve', ticket:'A1'}, morning + 120000)).toThrow();
    s = applyHostAction(s, {type:'complete', ticket:'A1'}, morning + 1260000);
    expect(s.samples[0].endedAt - s.samples[0].startedAt).toBe(20 * 60000);
    expect(() => applyHostAction(s, {type:'complete', ticket:'A1'}, morning + 1300000)).toThrow();
  });
  it('skips never contribute samples and state survives serialization', () => {
    let s = applyHostAction(state(), {type:'call'}, morning);
    s = applyHostAction(s, {type:'serve', ticket:'A1'}, morning);
    s = JSON.parse(JSON.stringify(s));
    expect(s.active[0].startedAt).toBe(morning);
    s = applyHostAction(s, {type:'skip', ticket:'A1'}, morning + 1000);
    expect(s.samples).toHaveLength(0);
  });
  it('tracks multiple service slots independently', () => {
    let s = applyHostAction(state(), {type:'call'}, morning);
    s = applyHostAction(s, {type:'call'}, morning);
    expect(() => applyHostAction(s, {type:'call'}, morning)).toThrow();
    s = applyHostAction(s, {type:'serve', ticket:'A1'}, morning);
    s = applyHostAction(s, {type:'serve', ticket:'A2'}, morning + 1000);
    s = applyHostAction(s, {type:'complete', ticket:'A1'}, morning + 600000);
    expect(s.active[0].number).toBe('A2');
    expect(s.active[0].startedAt).toBe(morning + 1000);
  });
});

describe('roundMinutes', () => {
  it('shows whole minutes, at least 1 when there is any time', () => {
    expect(roundMinutes(0.41014999999999996)).toBe(1);
    expect(roundMinutes(5)).toBe(5);
    expect(roundMinutes(7.25)).toBe(7);
    expect(roundMinutes(7.5)).toBe(8);
    expect(roundMinutes(0)).toBe(0);
  });
});
