export type FieldSoundKind = 'lever' | 'valve' | 'press' | 'ptt' | 'relay' | 'ok' | 'error';

const SOUND_PREFERENCE_KEY = 'blackout-field-sound';
let audioContext: AudioContext | null = null;

export function readFieldSoundPreference(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true;
    return localStorage.getItem(SOUND_PREFERENCE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function writeFieldSoundPreference(enabled: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SOUND_PREFERENCE_KEY, enabled ? 'on' : 'off');
  } catch {
    // Local storage may be unavailable.
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!audioContext) audioContext = new AudioCtor();
  if (audioContext.state === 'suspended') void audioContext.resume().catch(() => {});
  return audioContext;
}

function tone(
  context: AudioContext,
  type: OscillatorType,
  startHz: number,
  endHz: number,
  durationSec: number,
  volume: number,
  delaySec = 0,
): void {
  const now = context.currentTime + delaySec;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(Math.max(20, startHz), now);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), now + durationSec);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + Math.min(0.015, durationSec / 3));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(now);
  oscillator.stop(now + durationSec + 0.02);
}

export function primeFieldAudio(): void {
  try {
    getAudioContext();
  } catch {
    // Audio is optional feedback. Keep controls usable when audio fails.
  }
}

export function playFieldSound(kind: FieldSoundKind, enabled: boolean): void {
  if (!enabled) return;
  try {
    const context = getAudioContext();
    if (!context) return;
    if (kind === 'lever') {
      tone(context, 'triangle', 120, 56, 0.14, 0.22);
      tone(context, 'square', 220, 96, 0.06, 0.09);
    } else if (kind === 'valve') {
      tone(context, 'sawtooth', 190, 120, 0.18, 0.2);
      tone(context, 'triangle', 260, 150, 0.16, 0.18, 0.05);
    } else if (kind === 'press') {
      tone(context, 'square', 520, 260, 0.05, 0.13);
    } else if (kind === 'ptt') {
      tone(context, 'sine', 880, 880, 0.07, 0.2);
      tone(context, 'sine', 660, 660, 0.08, 0.2, 0.08);
    } else if (kind === 'relay') {
      tone(context, 'square', 1400, 900, 0.028, 0.11);
      tone(context, 'square', 900, 600, 0.032, 0.1, 0.06);
    } else if (kind === 'ok') {
      tone(context, 'sine', 620, 880, 0.11, 0.18);
    } else {
      tone(context, 'square', 190, 130, 0.17, 0.18);
    }
  } catch {
    // Audio is optional feedback. Keep controls usable when audio fails.
  }
}
