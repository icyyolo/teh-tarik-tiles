import { describe, it, expect } from 'vitest';
import {
  HDB_WINDOW_COLORS,
  HdbWindowGrid,
  LanternPose,
  SteamPuffConfig,
  SteamPuffSample,
  computeFluorescentFlicker,
  computeLanternEmissive,
  computeLanternPose,
  computeSteamPuff,
} from './ambient.js';

describe('Void Deck ambient helpers', () => {
  it('computeLanternPose keeps lanterns out of phase, preserves meld swing, and respects reduced motion', () => {
    const poseA: LanternPose = { rotX: 0, rotY: 0 };
    const poseB: LanternPose = { rotX: 0, rotY: 0 };
    computeLanternPose(2.5, 0, 0, false, poseA);
    computeLanternPose(2.5, 1, 0, false, poseB);
    expect(poseA.rotY).not.toBeCloseTo(poseB.rotY, 4);

    // Meld/win swing adds larger amplitude
    const poseCalm: LanternPose = { rotX: 0, rotY: 0 };
    const poseSwing: LanternPose = { rotX: 0, rotY: 0 };
    computeLanternPose(0.3, 0, 0, false, poseCalm);
    computeLanternPose(0.3, 0, 0.16, false, poseSwing);
    expect(Math.abs(poseSwing.rotY - poseCalm.rotY)).toBeGreaterThan(0.08);

    // Reduced motion attenuates sway amplitude
    const poseFull: LanternPose = { rotX: 0, rotY: 0 };
    const poseReduced: LanternPose = { rotX: 0, rotY: 0 };
    computeLanternPose(1.2, 2, 0, false, poseFull);
    computeLanternPose(1.2, 2, 0, true, poseReduced);
    expect(Math.abs(poseReduced.rotY)).toBeLessThan(Math.abs(poseFull.rotY));
    expect(Math.abs(poseReduced.rotX)).toBeLessThan(Math.abs(poseFull.rotX));
  });

  it('computeLanternEmissive pulses slowly per lantern and boosts on light surge', () => {
    const a = computeLanternEmissive(1.0, 0, 0, false);
    const b = computeLanternEmissive(1.0, 2, 0, false);
    expect(a).not.toBeCloseTo(b, 4);

    const surged = computeLanternEmissive(1.0, 0, 1.0, false);
    expect(surged).toBeGreaterThan(a + 0.5);

    // Reduced motion keeps pulse range tighter around baseline 0.72
    let minNormal = Infinity;
    let maxNormal = -Infinity;
    let minReduced = Infinity;
    let maxReduced = -Infinity;
    for (let t = 0; t < 12; t += 0.25) {
      const n = computeLanternEmissive(t, 0, 0, false);
      const r = computeLanternEmissive(t, 0, 0, true);
      minNormal = Math.min(minNormal, n);
      maxNormal = Math.max(maxNormal, n);
      minReduced = Math.min(minReduced, r);
      maxReduced = Math.max(maxReduced, r);
    }
    expect(maxReduced - minReduced).toBeLessThan((maxNormal - minNormal) * 0.5);
  });

  it('computeFluorescentFlicker stays steady most of the time with occasional subtle dips', () => {
    let steadySamples = 0;
    let minNormal = 1.0;
    let minReduced = 1.0;
    const totalSamples = 400;

    for (let i = 0; i < totalSamples; i++) {
      const t = i * 0.05; // 20 seconds
      const normal = computeFluorescentFlicker(t, false);
      const reduced = computeFluorescentFlicker(t, true);
      expect(normal).toBeGreaterThan(0.5);
      expect(normal).toBeLessThanOrEqual(1.0);
      expect(reduced).toBeLessThanOrEqual(1.0);
      if (normal === 1.0) steadySamples++;
      if (normal < minNormal) minNormal = normal;
      if (reduced < minReduced) minReduced = reduced;
    }

    // Mostly steady (> 85% of frames at full brightness)
    expect(steadySamples / totalSamples).toBeGreaterThan(0.85);
    // Actually dips occasionally
    expect(minNormal).toBeLessThan(0.85);
    // Reduced motion keeps dips much gentler
    expect(minReduced).toBeGreaterThan(minNormal);
    expect(minReduced).toBeGreaterThan(0.9);
  });

  it('computeSteamPuff rises, grows, loops, and fades smoothly at both ends', () => {
    const cfg: SteamPuffConfig = {
      phase: 0,
      speed: 0.25,
      driftX: 0.35,
      driftY: 0.15,
      swirlFreq: 1.1,
      swirlAmp: 0.22,
      maxRise: 3.6,
      startScale: 0.55,
      endScale: 2.0,
      peakOpacity: 0.26,
    };
    const start: SteamPuffSample = { x: 0, y: 0, z: 0, scale: 0, opacity: 0 };
    const mid: SteamPuffSample = { x: 0, y: 0, z: 0, scale: 0, opacity: 0 };
    const late: SteamPuffSample = { x: 0, y: 0, z: 0, scale: 0, opacity: 0 };

    computeSteamPuff(0.0, -0.35, -1.05, -1.94, cfg, false, start);
    computeSteamPuff(1.2, -0.35, -1.05, -1.94, cfg, false, mid);
    computeSteamPuff(3.92, -0.35, -1.05, -1.94, cfg, false, late);

    expect(start.opacity).toBeCloseTo(0, 5);
    expect(mid.z).toBeGreaterThan(start.z);
    expect(mid.scale).toBeGreaterThan(start.scale);
    expect(mid.opacity).toBeGreaterThan(0.08);
    expect(late.z).toBeGreaterThan(mid.z);
    expect(late.scale).toBeGreaterThan(mid.scale);
    expect(late.opacity).toBeLessThan(mid.opacity);
  });

  it('HdbWindowGrid mixes warm yellow and cool white windows and flickers deterministically', () => {
    const grid = new HdbWindowGrid(6, 12, 1);
    expect(grid.states.length).toBe(72);

    let warm = 0;
    let cool = 0;
    let off = 0;
    for (const s of grid.states) {
      if (s === 0) off++;
      else if (s === 1 || s === 2) warm++;
      else if (s === 3 || s === 4) cool++;
    }
    expect(warm).toBeGreaterThan(0);
    expect(cool).toBeGreaterThan(0);
    expect(off).toBeGreaterThan(0);
    expect(HDB_WINDOW_COLORS.length).toBe(5);

    const before = new Uint8Array(grid.states);
    const changed = new Int32Array(4);
    const n = grid.stepFlicker(3, changed);
    expect(n).toBe(3);

    let diffs = 0;
    for (let i = 0; i < grid.states.length; i++) {
      if (grid.states[i] !== before[i]) diffs++;
    }
    expect(diffs).toBeGreaterThan(0);
  });
});
