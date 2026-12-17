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

export function playFieldSound(kind: FieldSoundKind, enabled: boolean): void {
  if (!enabled) return;
  try {
    const context = getAudioContext();
    if (!context) return;
    if (kind === 'lever') {
      tone(context, 'triangle', 110, 52, 0.12, 0.09);
      tone(context, 'square', 70, 42, 0.06, 0.035);
    } else if (kind === 'valve') {
      tone(context, 'sawtooth', 190, 120, 0.16, 0.04);
      tone(context, 'triangle', 260, 150, 0.14, 0.05, 0.05);
    } else if (kind === 'press') {
      tone(context, 'square', 520, 260, 0.045, 0.035);
    } else if (kind === 'ptt') {
      tone(context, 'sine', 880, 880, 0.07, 0.05);
      tone(context, 'sine', 660, 660, 0.08, 0.05, 0.08);
    } else if (kind === 'relay') {
      tone(context, 'square', 1400, 900, 0.025, 0.03);
      tone(context, 'square', 900, 600, 0.03, 0.025, 0.06);
    } else if (kind === 'ok') {
      tone(context, 'sine', 620, 880, 0.1, 0.045);
    } else {
      tone(context, 'square', 190, 130, 0.16, 0.04);
    }
  } catch {
    // Audio is optional feedback. Keep controls usable when audio fails.
  }
}
