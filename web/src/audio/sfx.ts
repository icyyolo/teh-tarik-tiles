const MUTE_STORAGE_KEY = 'ttt-muted';
const MASTER_VOLUME = 0.5;
const HOVER_THROTTLE_MS = 65;

type AudioWindow = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let muted = readStoredMute();
let lastHoverTime = -Infinity;
let unlockListenersAttached = false;

function readStoredMute(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(MUTE_STORAGE_KEY);
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

function writeStoredMute(value: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(MUTE_STORAGE_KEY, value ? '1' : '0');
  } catch {
    // Ignore storage errors (private mode / quota / non-browser)
  }
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as AudioWindow;
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.25));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function detachUnlockListeners(): void {
  if (!unlockListenersAttached || typeof window === 'undefined') return;
  window.removeEventListener('pointerdown', onUserGesture);
  window.removeEventListener('keydown', onUserGesture);
  unlockListenersAttached = false;
}

function onUserGesture(): void {
  unlockAudio();
  if (audioCtx && audioCtx.state === 'running') {
    detachUnlockListeners();
  }
}

function attachUnlockListeners(): void {
  if (unlockListenersAttached || typeof window === 'undefined') return;
  window.addEventListener('pointerdown', onUserGesture, { passive: true });
  window.addEventListener('keydown', onUserGesture, { passive: true });
  unlockListenersAttached = true;
}

attachUnlockListeners();

/**
 * Lazily creates and resumes the AudioContext on a user gesture.
 * Safe no-op in environments without WebAudio.
 */
export function unlockAudio(): AudioContext | null {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;

  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = muted ? 0 : MASTER_VOLUME;
      masterGain.connect(audioCtx.destination);
      ensureNoiseBuffer(audioCtx);
    } catch {
      audioCtx = null;
      masterGain = null;
      return null;
    }
  }

  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().then(() => {
      if (audioCtx && audioCtx.state === 'running') {
        detachUnlockListeners();
      }
    }).catch(() => {
      // Ignore autoplay resume rejection until next user gesture
    });
  } else if (audioCtx.state === 'running') {
    detachUnlockListeners();
  }

  return audioCtx;
}

function getReadyAudio(): { ctx: AudioContext; out: GainNode } | null {
  if (muted || !audioCtx || !masterGain) return null;
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return { ctx: audioCtx, out: masterGain };
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean): void {
  muted = next;
  writeStoredMute(muted);
  if (masterGain && audioCtx) {
    masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, audioCtx.currentTime, 0.01);
  }
}

export function toggleMute(): boolean {
  const next = !muted;
  if (!next) {
    unlockAudio();
  }
  setMuted(next);
  return muted;
}

/** Short percussive mahjong tile clack: bandpassed noise burst + crisp body tap with slight pitch jitter. */
export function playClack(): void {
  const ready = getReadyAudio();
  if (!ready) return;
  const { ctx, out } = ready;
  const now = ctx.currentTime;
  const pitchJitter = 0.9 + Math.random() * 0.22;

  // Crisp ivory/bakelite impact noise burst
  const src = ctx.createBufferSource();
  src.buffer = ensureNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(2050 * pitchJitter, now);
  filter.Q.setValueAtTime(2.8, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.85, now + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.052);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  src.start(now);
  src.stop(now + 0.06);

  // Short resonant wood/tile click body
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1180 * pitchJitter, now);
  osc.frequency.exponentialRampToValueAtTime(520 * pitchJitter, now + 0.028);

  const oscGain = ctx.createGain();
  oscGain.gain.setValueAtTime(0.0001, now);
  oscGain.gain.linearRampToValueAtTime(0.28, now + 0.0015);
  oscGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);

  osc.connect(oscGain);
  oscGain.connect(out);
  osc.start(now);
  osc.stop(now + 0.038);
}

/** Softer tile draw tick. */
export function playDraw(): void {
  const ready = getReadyAudio();
  if (!ready) return;
  const { ctx, out } = ready;
  const now = ctx.currentTime;
  const pitchJitter = 0.93 + Math.random() * 0.14;

  const src = ctx.createBufferSource();
  src.buffer = ensureNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(2750 * pitchJitter, now);
  filter.Q.setValueAtTime(3.4, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.32, now + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  src.start(now);
  src.stop(now + 0.038);

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1450 * pitchJitter, now);
  osc.frequency.exponentialRampToValueAtTime(980 * pitchJitter, now + 0.022);

  const oscGain = ctx.createGain();
  oscGain.gain.setValueAtTime(0.0001, now);
  oscGain.gain.linearRampToValueAtTime(0.11, now + 0.002);
  oscGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.026);

  osc.connect(oscGain);
  oscGain.connect(out);
  osc.start(now);
  osc.stop(now + 0.03);
}

/** Festive claim chime: 3 shimmering bell partials. */
export function playChime(): void {
  const ready = getReadyAudio();
  if (!ready) return;
  const { ctx, out } = ready;
  const now = ctx.currentTime;

  const partials: readonly [number, number, number, number][] = [
    // [freqHz, peakGain, decaySec, delaySec]
    [784.0, 0.32, 0.58, 0.0],     // G5 warm bell fundamental
    [1174.66, 0.24, 0.52, 0.035], // D6 bright fifth
    [2162.0, 0.14, 0.34, 0.04],   // high metallic bell partial (~2.76x)
  ];

  for (const [freq, peak, decay, delay] of partials) {
    const start = now + delay;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + decay);

    osc.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(start + decay + 0.03);
  }
}

/** Celebratory win gong: low inharmonic partials with long decay and bronze shimmer. */
export function playGong(): void {
  const ready = getReadyAudio();
  if (!ready) return;
  const { ctx, out } = ready;
  const now = ctx.currentTime;

  // Inharmonic bronze partials with slight beating pairs for natural gong shimmer
  const partials: readonly [number, OscillatorType, number, number][] = [
    [108, 'sine', 0.42, 2.7],
    [109.6, 'sine', 0.26, 2.5],
    [164, 'triangle', 0.22, 2.1],
    [241, 'sine', 0.18, 1.85],
    [337, 'sine', 0.13, 1.55],
    [492, 'sine', 0.09, 1.25],
    [668, 'sine', 0.06, 0.95],
  ];

  for (const [freq, type, peak, decay] of partials) {
    const osc = ctx.createOscillator();
    osc.type = type;
    // Subtle pitch bloom on strike
    osc.frequency.setValueAtTime(freq * 1.018, now);
    osc.frequency.exponentialRampToValueAtTime(freq, now + 0.14);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + decay);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + decay + 0.05);
  }

  // Shimmering metallic wash through sweeping bandpass
  const src = ctx.createBufferSource();
  src.buffer = ensureNoiseBuffer(ctx);
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1150, now);
  filter.frequency.exponentialRampToValueAtTime(2400, now + 0.45);
  filter.frequency.exponentialRampToValueAtTime(920, now + 1.8);
  filter.Q.setValueAtTime(4.2, now);

  const washGain = ctx.createGain();
  washGain.gain.setValueAtTime(0.0001, now);
  washGain.gain.linearRampToValueAtTime(0.18, now + 0.06);
  washGain.gain.exponentialRampToValueAtTime(0.0008, now + 1.85);

  src.connect(filter);
  filter.connect(washGain);
  washGain.connect(out);
  src.start(now);
  src.stop(now + 1.9);
}

/** Very quiet hover tick, throttled so sweeping across the hand stays pleasant. */
export function playHover(): void {
  const ready = getReadyAudio();
  if (!ready) return;

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (nowMs - lastHoverTime < HOVER_THROTTLE_MS) return;
  lastHoverTime = nowMs;

  const { ctx, out } = ready;
  const now = ctx.currentTime;

  const src = ctx.createBufferSource();
  src.buffer = ensureNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(3200 + Math.random() * 400, now);
  filter.Q.setValueAtTime(4.5, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.11, now + 0.0015);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.016);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  src.start(now);
  src.stop(now + 0.02);
}

/** Internal helper for tests to reset module state cleanly. */
export function __resetSfxForTest(): void {
  audioCtx = null;
  masterGain = null;
  noiseBuffer = null;
  muted = readStoredMute();
  lastHoverTime = -Infinity;
}
