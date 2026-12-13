// Web Audio API Notification Ringtone Engine for FLEDX Rider & Mechanic Apps
// Works offline in PWAs and mobile browsers without relying on external audio URLs.

export type RingtoneStyle = 'classic' | 'chime' | 'urgent';

const SOUND_ENABLED_KEY = 'fledx_ringtone_enabled';
const SOUND_STYLE_KEY = 'fledx_ringtone_style';

let sharedAudioCtx: AudioContext | null = null;
let unlockRegistered = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function isRingtoneEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const val = localStorage.getItem(SOUND_ENABLED_KEY);
  return val === null ? true : val === 'true';
}

export function setRingtoneEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SOUND_ENABLED_KEY, enabled ? 'true' : 'false');
}

export function getRingtoneStyle(): RingtoneStyle {
  if (typeof window === 'undefined') return 'classic';
  const val = localStorage.getItem(SOUND_STYLE_KEY) as RingtoneStyle | null;
  if (val === 'classic' || val === 'chime' || val === 'urgent') return val;
  return 'classic';
}

export function setRingtoneStyle(style: RingtoneStyle): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SOUND_STYLE_KEY, style);
}

export function unlockAudioContext(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

export function initAudioUnlock(): () => void {
  if (typeof window === 'undefined' || unlockRegistered) {
    return () => {};
  }
  unlockRegistered = true;
  const handler = () => {
    unlockAudioContext();
  };
  window.addEventListener('pointerdown', handler, { passive: true });
  window.addEventListener('keydown', handler, { passive: true });
  window.addEventListener('touchstart', handler, { passive: true });

  return () => {
    window.removeEventListener('pointerdown', handler);
    window.removeEventListener('keydown', handler);
    window.removeEventListener('touchstart', handler);
    unlockRegistered = false;
  };
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  peakGain = 0.22
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Plays a crisp notification ringtone.
 * @param overrideStyle optional style ('classic' | 'chime' | 'urgent')
 * @param forcePlay bypass mute toggle (for "Test Ringtone" button)
 */
export function playNotificationRingtone(overrideStyle?: RingtoneStyle, forcePlay = false): boolean {
  if (!forcePlay && !isRingtoneEnabled()) return false;

  const ctx = getAudioContext();
  if (!ctx) return false;

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const style = overrideStyle || getRingtoneStyle();

  try {
    if (style === 'urgent') {
      // High-priority urgent dispatch ringtone (3 rapid dual-tone bursts)
      for (let burst = 0; burst < 3; burst++) {
        const base = burst * 0.42;
        scheduleTone(ctx, 880, base, 0.14, 'triangle', 0.28);
        scheduleTone(ctx, 1174.66, base + 0.14, 0.16, 'triangle', 0.28);
      }
    } else if (style === 'chime') {
      // Pleasant ascending marimba-like chime
      scheduleTone(ctx, 587.33, 0.0, 0.18, 'sine', 0.22); // D5
      scheduleTone(ctx, 739.99, 0.14, 0.18, 'sine', 0.22); // F#5
      scheduleTone(ctx, 880.0, 0.28, 0.35, 'sine', 0.26); // A5
      scheduleTone(ctx, 1174.66, 0.44, 0.45, 'sine', 0.24); // D6
    } else {
      // 'classic' ringtone cadence: cheerful repeating mobile notification ringtone
      const notes = [
        { f: 659.25, t: 0.0, d: 0.12 },  // E5
        { f: 783.99, t: 0.12, d: 0.12 }, // G5
        { f: 987.77, t: 0.24, d: 0.14 }, // B5
        { f: 1318.51, t: 0.38, d: 0.26 }, // E6
        // Second ring phrase
        { f: 659.25, t: 0.72, d: 0.12 },
        { f: 783.99, t: 0.84, d: 0.12 },
        { f: 987.77, t: 0.96, d: 0.14 },
        { f: 1318.51, t: 1.1, d: 0.32 },
      ];
      for (const n of notes) {
        scheduleTone(ctx, n.f, n.t, n.d, 'triangle', 0.24);
      }
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(style === 'urgent' ? [250, 100, 250, 100, 250] : [180, 80, 180]);
    }
    return true;
  } catch {
    return false;
  }
}
