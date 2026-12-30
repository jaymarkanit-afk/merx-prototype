// The scanner's two beeps (decided 2026-12-25), made with the Web Audio API: an oscillator and a
// gain, no sound files. The sound starts in the tap on SCAN, so it also plays on an iPhone. If the
// phone cannot play it, nothing is said and scanning goes on. Two beeps never play on top of each
// other: a beep asked for while another plays starts when that one ends.

export type BeepKind = "good" | "low";

export const BEEPS: Record<
  BeepKind,
  {
    wave: OscillatorType;
    hz: number;
    ms: number;
    volume: number;
    fadeInMs: number;
    fadeOutMs: number;
  }
> = {
  // The camera added a product, opened "Sell by weight", or read a number for the form.
  good: { wave: "triangle", hz: 2000, ms: 95, volume: 0.5, fadeInMs: 4, fadeOutMs: 14 },
  // The barcode is not in the store, or the product cannot be added.
  low: { wave: "square", hz: 480, ms: 300, volume: 0.3, fadeInMs: 4, fadeOutMs: 30 },
};

type AudioContextClass = new () => AudioContext;

let context: AudioContext | null = null;
/** When the last beep asked for ends, in the context's seconds. */
let freeAt = 0;

function audioClass(): AudioContextClass | null {
  const scope = window as unknown as {
    AudioContext?: AudioContextClass;
    webkitAudioContext?: AudioContextClass;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

/** Call in the tap on SCAN: makes the sound ready while the phone still counts it as the tap. */
export function startSound() {
  try {
    if (!context) {
      const Audio = audioClass();
      if (!Audio) return;
      context = new Audio();
      freeAt = 0;
    }
    if (context.state === "suspended") void context.resume().catch(() => undefined);
  } catch {
    context = null;
  }
}

/** Plays one beep, after the one playing now if there is one. Never throws. */
export function beep(kind: BeepKind) {
  try {
    if (!context || context.state === "closed") return;
    if (context.state === "suspended") void context.resume().catch(() => undefined);
    const tone = BEEPS[kind];
    const start = Math.max(context.currentTime, freeAt);
    const end = start + tone.ms / 1000;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = tone.wave;
    oscillator.frequency.setValueAtTime(tone.hz, start);
    // Up from silence and back down to it, so the beep never clicks.
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(tone.volume, start + tone.fadeInMs / 1000);
    gain.gain.setValueAtTime(tone.volume, end - tone.fadeOutMs / 1000);
    gain.gain.linearRampToValueAtTime(0, end);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(end);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
    freeAt = end;
  } catch {
    // No sound on this phone: scanning goes on without it.
  }
}
