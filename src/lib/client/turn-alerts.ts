// Tells a waiting customer when they're next and when it's their turn:
// sound, vibration (Android), a system notification and keeping the screen on.

import { playTones } from './sound.ts';

export type TurnChange = 'next' | 'called' | null;
type TicketState = { status: string; position: number | null } | null | undefined;

/**
 * What changed for the customer between two refreshes.
 * Nothing is announced for the state the page started in, or right after joining.
 */
export function turnChange(previous: TicketState, next: TicketState): TurnChange {
  if (!previous || !next) return null;
  if (next.status === 'called' && previous.status !== 'called') return 'called';
  const isNext = (t: NonNullable<TicketState>) => t.status === 'waiting' && t.position === 1;
  if (isNext(next) && !isNext(previous)) return 'next';
  return null;
}

const messages = {
  next: { title: 'You’re next', body: 'Get ready, you’re first in line.' },
  called: { title: 'It’s your turn', body: 'Head to the counter now.' }
};

export function playTurnSound(kind: Exclude<TurnChange, null>) {
  if (kind === 'called') playTones([[660, 0], [880, 0.16], [1100, 0.32], [660, 0.7], [880, 0.86], [1100, 1.02]], 0.35);
  else playTones([[880, 0], [660, 0.18]]);
}

export async function alertTurn(kind: Exclude<TurnChange, null>, details: { queueName: string; ticketCode: string; url: string }) {
  playTurnSound(kind);
  try {
    navigator.vibrate?.(kind === 'called' ? [300, 120, 300, 120, 300] : [200]);
  } catch {
    // Not supported (iPhone).
  }
  await showNotification(`${messages[kind].title} · ${details.ticketCode}`, `${details.queueName}: ${messages[kind].body}`, details.url);
}

// ---- System notifications (Android, desktop and iPhone home-screen apps) ----

export function notificationsSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestNotifications(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

async function showNotification(title: string, body: string, url: string) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const options = { body, tag: 'lineflow-turn', data: { url }, icon: '/favicon.svg' };
  try {
    // Android only shows notifications through the service worker.
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) return await registration.showNotification(title, options);
    new Notification(title, options);
  } catch {
    // Blocked or not allowed here; the sound and the page still tell them.
  }
}

// ---- Keep the screen on while waiting, so the page can still play the alert ----

let lock: WakeLockSentinel | null = null;

export async function keepScreenOn() {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
  if (lock && !lock.released) return;
  try {
    lock = await navigator.wakeLock.request('screen');
  } catch {
    // Low battery mode or not allowed: the page still works.
  }
}

export function allowScreenOff() {
  void lock?.release();
  lock = null;
}
