export type WindowState = 0 | 1 | 2 | 3 | 4;

export interface LanternPose {
  rotX: number;
  rotY: number;
}

export interface SteamPuffConfig {
  phase: number;
  speed: number;
  driftX: number;
  driftY: number;
  swirlFreq: number;
  swirlAmp: number;
  maxRise: number;
  startScale: number;
  endScale: number;
  peakOpacity: number;
}

export interface SteamPuffSample {
  x: number;
  y: number;
  z: number;
  scale: number;
  opacity: number;
}

/** Smooth cubic Hermite interpolation clamped to [0, 1]. */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes gentle phase-shifted idle pendulum sway plus damped meld/win swing
 * for an overhead lantern pivoting at its top string. Writes into `out` to
 * avoid per-frame allocations.
 */
export function computeLanternPose(
  time: number,
  index: number,
  swingAmp: number,
  reducedMotion: boolean,
  out: LanternPose,
): LanternPose {
  const idleScale = reducedMotion ? 0.25 : 1.0;
  const swingScale = reducedMotion ? 0.35 : 1.0;
  const phase = index * 1.13;
  const freqY = 1.15 + (index % 3) * 0.14;
  const freqX = 0.88 + (index % 4) * 0.11;

  const idleY = (Math.sin(time * freqY + phase) * 0.042 + Math.sin(time * 0.53 + phase * 1.7) * 0.016) * idleScale;
  const idleX = (Math.cos(time * freqX + phase * 0.9) * 0.024) * idleScale;
  const swing = Math.sin(time * 5.2 + index * 0.55) * swingAmp * swingScale;

  out.rotY = idleY + swing;
  out.rotX = idleX + swing * 0.22;
  return out;
}

/**
 * Very slow, warm breathing emissive pulse per lantern (slightly out of phase),
 * boosted temporarily on Hu win light surge.
 */
export function computeLanternEmissive(
  time: number,
  index: number,
  lightSurge: number,
  reducedMotion: boolean,
): number {
  const pulseAmp = reducedMotion ? 0.05 : 0.18;
  const wave = Math.sin(time * 0.62 + index * 1.37);
  return 0.72 + wave * pulseAmp + lightSurge * 0.55;
}

/**
 * Subtle occasional void-deck fluorescent tube flicker.
 * Steady at 1.0 most of the time, with brief organic double/triple dips
 * every ~8.5 seconds. Reduced amplitude under prefers-reduced-motion.
 */
export function computeFluorescentFlicker(time: number, reducedMotion: boolean): number {
  const cyclePeriod = 8.7;
  const cycleIndex = Math.floor(time / cyclePeriod);
  const localT = time - cycleIndex * cyclePeriod;

  // Deterministic pseudo-random offset within the cycle window so dips feel natural
  const hash = Math.sin(cycleIndex * 12.9898 + 78.233) * 43758.5453;
  const frac = hash - Math.floor(hash);
  const eventStart = 1.6 + frac * 4.4;
  const elapsed = localT - eventStart;

  if (elapsed < 0 || elapsed > 0.52) {
    return 1.0;
  }

  // Two or three brief, soft voltage dips inside the 0.52s window
  let dip = 0;
  if (elapsed < 0.09) {
    dip = Math.sin((elapsed / 0.09) * Math.PI) * 0.34;
  } else if (elapsed > 0.16 && elapsed < 0.24) {
    dip = Math.sin(((elapsed - 0.16) / 0.08) * Math.PI) * 0.22;
  } else if (frac > 0.45 && elapsed > 0.34 && elapsed < 0.47) {
    dip = Math.sin(((elapsed - 0.34) / 0.13) * Math.PI) * 0.28;
  }

  const strength = reducedMotion ? 0.24 : 1.0;
  return 1.0 - dip * strength;
}

/**
 * Evaluates a looping steam puff rising from the teh tarik mug.
 * Writes into `out` so the render loop allocates nothing per frame.
 */
export function computeSteamPuff(
  time: number,
  originX: number,
  originY: number,
  originZ: number,
  cfg: SteamPuffConfig,
  reducedMotion: boolean,
  out: SteamPuffSample,
): SteamPuffSample {
  const speedScale = reducedMotion ? 0.45 : 1.0;
  const swirlScale = reducedMotion ? 0.35 : 1.0;
  const raw = time * cfg.speed * speedScale + cfg.phase;
  const u = raw - Math.floor(raw);

  const swirlAngle = u * Math.PI * 2 * cfg.swirlFreq + cfg.phase * Math.PI * 2;
  const riseEase = Math.pow(u, 0.92);

  out.x = originX + (Math.sin(swirlAngle) * cfg.swirlAmp * swirlScale + cfg.driftX) * u;
  out.y = originY + (Math.cos(swirlAngle * 0.85) * cfg.swirlAmp * 0.7 * swirlScale + cfg.driftY) * u;
  out.z = originZ + riseEase * cfg.maxRise;
  out.scale = cfg.startScale + (cfg.endScale - cfg.startScale) * Math.pow(u, 0.72);

  const fadeIn = smoothstep(0.0, 0.22, u);
  const fadeOut = Math.pow(1.0 - u, 1.35);
  out.opacity = cfg.peakOpacity * fadeIn * fadeOut;
  return out;
}

/**
 * Palette for HDB apartment windows:
 * 0 = unlit dark interior, 1-2 = warm incandescent yellow, 3-4 = cool white fluorescent.
 */
export const HDB_WINDOW_COLORS: readonly [string, string, string, string, string] = [
  '#111524', // unlit
  '#ffe394', // warm yellow soft
  '#ffd063', // warm amber-yellow
  '#dcedff', // cool fluorescent white
  '#bddbff', // cool daylight white
];

/**
 * Tracks the on/off/colour state of an HDB block's window grid and toggles
 * a few random windows per step without heap allocations.
 */
export class HdbWindowGrid {
  public readonly cols: number;
  public readonly rows: number;
  public readonly states: Uint8Array;
  private rngState: number;

  constructor(cols: number, rows: number, seed: number) {
    this.cols = cols;
    this.rows = rows;
    this.states = new Uint8Array(cols * rows);
    this.rngState = (seed * 2654435761 + 1013904223) >>> 0;

    for (let i = 0; i < this.states.length; i++) {
      this.states[i] = this.pickInitialState();
    }
  }

  private nextRand(): number {
    // Mulberry32-style fast deterministic PRNG step (no allocations)
    let t = (this.rngState += 0x6d2b79f5) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private pickLitState(): WindowState {
    // ~65% warm yellow, ~35% cool white fluorescent
    const r = this.nextRand();
    if (r < 0.35) return 1;
    if (r < 0.65) return 2;
    if (r < 0.85) return 3;
    return 4;
  }

  private pickInitialState(): WindowState {
    // ~42% lit at dusk
    return this.nextRand() < 0.42 ? this.pickLitState() : 0;
  }

  /**
   * Toggles `count` random windows on or off, writing their flat indices into
   * `outIndices` and returning the number of modified cells.
   */
  public stepFlicker(count: number, outIndices: Int32Array): number {
    const total = this.states.length;
    const n = Math.min(count, outIndices.length, total);
    let written = 0;

    for (let k = 0; k < n; k++) {
      const idx = Math.floor(this.nextRand() * total);
      const current = this.states[idx];
      if (current === 0) {
        this.states[idx] = this.pickLitState();
      } else {
        // Mostly turn off, occasionally switch bulb warmth
        this.states[idx] = this.nextRand() < 0.8 ? 0 : this.pickLitState();
      }
      outIndices[written++] = idx;
    }

    return written;
  }
}
