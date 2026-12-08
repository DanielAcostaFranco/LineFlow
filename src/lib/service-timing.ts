/** Pure frontend timing rules. Production must use server-authoritative timestamps. */
export const SAMPLE_WINDOW = 20;
export const MIN_SAMPLES = 3;
export interface ServiceSample { ticket: string; startedAt: number; endedAt: number }
export interface DailyCutoff { date: string; closesAt: number; cutoffAt: number; averageMinutes: number }

export function serviceAverage(samples: ServiceSample[], initialMinutes: number) {
  const recent = samples.filter(s => Number.isFinite(s.startedAt) && Number.isFinite(s.endedAt) && s.endedAt > s.startedAt).slice(-SAMPLE_WINDOW);
  const measured = recent.length >= MIN_SAMPLES;
  return { minutes: measured ? recent.reduce((sum, s) => sum + (s.endedAt - s.startedAt) / 60000, 0) / recent.length : initialMinutes, count: recent.length, measured };
}

export function businessDate(now: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** Resolve the configured wall-clock closing time in the business timezone (not the device timezone). */
export function closingTimestamp(now: number, timeZone: string, closingTime: string) {
  const date = businessDate(now, timeZone);
  const [hour, minute] = closingTime.split(':').map(Number);
  if (!/^\d{2}:\d{2}$/.test(closingTime) || hour > 23 || minute > 59) throw new Error('Invalid business closing time.');
  const target = Date.parse(`${date}T${closingTime}:00Z`);
  let result = target;
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  for (let i = 0; i < 4; i++) {
    const parts = formatter.formatToParts(result);
    const p = (type: string) => parts.find(p => p.type === type)!.value;
    const wall = Date.parse(`${p('year')}-${p('month')}-${p('day')}T${p('hour')}:${p('minute')}:${p('second')}Z`);
    if (wall === target) return result;
    result += target - wall;
  }
  throw new Error('Closing time is unavailable on this business date.');
}

export function freezeCutoff(now: number, timeZone: string, closingTime: string, averageMinutes: number): DailyCutoff {
  if (!Number.isFinite(averageMinutes) || averageMinutes <= 0) throw new Error('Invalid service estimate.');
  const closesAt = closingTimestamp(now, timeZone, closingTime);
  return { date: businessDate(now, timeZone), closesAt, cutoffAt: closesAt - averageMinutes * 60000, averageMinutes };
}

/** Minutes for display, in whole minutes. Anything above zero shows at least 1 (0.4 → 1, 5.6 → 6). */
export function roundMinutes(minutes: number) {
  return minutes > 0 ? Math.max(1, Math.round(minutes)) : 0;
}

export function elapsedLabel(startedAt: number, now: number) {
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
