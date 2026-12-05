import { describe, it, expect } from 'vitest';
import {
  HoverSpringState,
  Point3,
  computeArcHeight,
  computeCameraFraming,
  computeFlightApex,
  computeFlightDuration,
  computeFlightSpin,
  computeSettleBounce,
  computeWallOrigin,
  easeOutCubic,
  stepHoverSpring,
} from './motion.js';

describe('Tile motion and hover spring helpers', () => {
  it('easeOutCubic maps [0, 1] monotonically with fast start and gentle finish', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(-0.2)).toBe(0);
    expect(easeOutCubic(1.5)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 5);
  });

  it('flight apex scales with distance and shrinks under prefers-reduced-motion', () => {
    const shortApex = computeFlightApex(4, false);
    const longApex = computeFlightApex(16, false);
    const reducedLong = computeFlightApex(16, true);

    expect(longApex).toBeGreaterThan(shortApex);
    expect(reducedLong).toBeLessThan(longApex * 0.35);

    expect(computeArcHeight(0, longApex)).toBeCloseTo(0, 5);
    expect(computeArcHeight(1, longApex)).toBeCloseTo(0, 5);
    expect(computeArcHeight(0.45, longApex)).toBeGreaterThan(longApex * 0.9);
  });

  it('flight duration stays bounded across travel distances', () => {
    const shortDur = computeFlightDuration(3, 'discard', false);
    const longDur = computeFlightDuration(25, 'discard', false);
    const drawDur = computeFlightDuration(14, 'draw', false);
    expect(longDur).toBeGreaterThan(shortDur);
    expect(longDur).toBeLessThanOrEqual(0.44);
    expect(drawDur).toBeGreaterThanOrEqual(0.22);
  });

  it('flight spin peaks mid-flight, lands at 0, and disables under reduced motion', () => {
    expect(computeFlightSpin(0, 0.35, false)).toBeCloseTo(0, 5);
    expect(computeFlightSpin(0.5, 0.35, false)).toBeCloseTo(0.35, 5);
    expect(computeFlightSpin(1, 0.35, false)).toBeCloseTo(0, 5);
    expect(computeFlightSpin(0.5, 0.35, true)).toBe(0);
  });

  it('settle bounce stays non-negative, resolves to 0, and attenuates under reduced motion', () => {
    expect(computeSettleBounce(0, false)).toBe(0);
    expect(computeSettleBounce(1, false)).toBe(0);
    const midNormal = computeSettleBounce(0.45, false);
    const midReduced = computeSettleBounce(0.45, true);
    expect(midNormal).toBeGreaterThan(0.15);
    expect(midReduced).toBeGreaterThan(0);
    expect(midReduced).toBeLessThan(midNormal * 0.4);
  });

  it('hover spring overshoots on lift, eases cleanly back to 0, and avoids overshoot under reduced motion', () => {
    const normal: HoverSpringState = { value: 0, velocity: 0 };
    let peakNormal = 0;
    for (let i = 0; i < 45; i++) {
      const v = stepHoverSpring(normal, 1, 1 / 60, false);
      if (v > peakNormal) peakNormal = v;
    }
    expect(peakNormal).toBeGreaterThan(1.08);
    expect(normal.value).toBeCloseTo(1, 2);

    // Ease back to 0 without going negative
    let minBack = Infinity;
    for (let i = 0; i < 45; i++) {
      const v = stepHoverSpring(normal, 0, 1 / 60, false);
      if (v < minBack) minBack = v;
    }
    expect(minBack).toBeGreaterThanOrEqual(0);
    expect(normal.value).toBeCloseTo(0, 2);

    // Reduced motion lifts smoothly with no overshoot
    const reduced: HoverSpringState = { value: 0, velocity: 0 };
    let peakReduced = 0;
    for (let i = 0; i < 45; i++) {
      const v = stepHoverSpring(reduced, 1, 1 / 60, true);
      if (v > peakReduced) peakReduced = v;
    }
    expect(peakReduced).toBeLessThanOrEqual(1.005);
    expect(reduced.value).toBeCloseTo(1, 2);
  });

  it('computeWallOrigin rotates cleanly per seat around the vertical axis', () => {
    const s0: Point3 = { x: 0, y: 0, z: 0 };
    const s1: Point3 = { x: 0, y: 0, z: 0 };
    const s2: Point3 = { x: 0, y: 0, z: 0 };
    computeWallOrigin(0, s0);
    computeWallOrigin(1, s1);
    computeWallOrigin(2, s2);
    expect(s0.z).toBeGreaterThan(0);
    expect(s2.x).toBeCloseTo(-s0.x, 4);
    expect(s2.y).toBeCloseTo(-s0.y, 4);
    expect(s1.x).toBeCloseTo(-s0.y, 4);
    expect(s1.y).toBeCloseTo(s0.x, 4);
  });

  it('computeCameraFraming tunes FOV and elevation for 390x844 portrait, 844x390 landscape, and desktop', () => {
    const portrait = computeCameraFraming(390, 844);
    const landscapePhone = computeCameraFraming(844, 390);
    const desktop = computeCameraFraming(1280, 720);

    // Portrait widens FOV so all 14 tiles fit horizontally and raises hand above stacked bottom controls
    expect(portrait.fov).toBeGreaterThan(70);
    expect(portrait.lookY).toBeLessThan(-10);

    // Short phone landscape lifts table above bottom controls with wide enough framing
    expect(landscapePhone.fov).toBeGreaterThan(desktop.fov);
    expect(landscapePhone.lookY).toBeLessThan(desktop.lookY);

    // Desktop reserves clear bottom dock below the 14-tile hand row
    expect(desktop).toEqual({ fov: 42, camY: -41, camZ: 30, lookY: -7.6 });
  });
});
