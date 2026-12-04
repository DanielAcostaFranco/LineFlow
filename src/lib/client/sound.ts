// Small Web Audio helper for alert sounds, synthesized so there's no audio file to load.

let context: AudioContext | undefined;

/**
 * Browsers (iPhone especially) only allow sound after the person taps the page.
 * Call this from a tap, click or key press; it resolves true once sound can play.
 */
export async function unlockSound(): Promise<boolean> {
  if (typeof AudioContext === 'undefined') return false;
  context ??= new AudioContext();
  if (context.state !== 'running') {
    try {
      await context.resume();
    } catch {
      return false;
    }
  }
  return context.state === 'running';
}

export function soundReady() {
  return context?.state === 'running';
}

type Session = { type: string };
/**
 * Safari's Audio Session API: "playback" lets the alert be heard with the
 * iPhone's silent switch on. We only switch to it while an alert plays, so a
 * customer's music isn't interrupted the whole time they wait.
 */
function setAudioMode(mode: 'auto' | 'playback') {
  const session = (navigator as Navigator & { audioSession?: Session }).audioSession;
  if (!session) return;
  try {
    session.type = mode;
  } catch {
    // Older Safari: ignore.
  }
}

let resetMode: ReturnType<typeof setTimeout> | undefined;

/** Plays the notes one after another; each note is [frequency in Hz, seconds after the start]. */
export function playTones(notes: [number, number][], volume = 0.25) {
  if (!context || context.state !== 'running') return;
  setAudioMode('playback');
  clearTimeout(resetMode);
  const last = Math.max(...notes.map(([, at]) => at));
  resetMode = setTimeout(() => setAudioMode('auto'), (last + 1) * 1000);
  const start = context.currentTime;
  for (const [frequency, offset] of notes) {
    const at = start + offset;
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = 'sine';
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
    tone.connect(gain).connect(context.destination);
    tone.start(at);
    tone.stop(at + 0.55);
  }
}
