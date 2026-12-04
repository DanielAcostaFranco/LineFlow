// Plays a short chime on the host's queue page when a new customer joins the line.

import { playTones } from './sound.ts';

export { unlockSound } from './sound.ts';

const STORAGE_KEY = 'lineflow:join-sound';

/** Entries whose ids weren't seen before, in line order. */
export function newArrivals<T extends { id: string }>(known: ReadonlySet<string>, waiting: readonly T[]): T[] {
  return waiting.filter((entry) => !known.has(entry.id));
}

export function loadSoundPreference(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveSoundPreference(on: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Private mode or storage disabled: the choice lasts for this visit only.
  }
}

/** A soft two-note "ding-dong" for the host. */
export function playChime() {
  playTones([[880, 0], [660, 0.18]]);
}
