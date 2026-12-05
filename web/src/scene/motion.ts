export type FlightKind = 'draw' | 'discard' | 'meld';

export interface HoverSpringState {
  value: number;
  velocity: number;
}

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** Smooth cubic ease-out mapped over [0, 1]. */
export function easeOutCubic(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  const inv = 1 - u;
  return 1 - inv * inv * inv;
}

/**
 * Flight duration scales gently with travel distance so short hops stay snappy
 * and cross-table discards feel weighty without dragging.
 */
export function computeFlightDuration(
  distance: number,
  kind: FlightKind,
  reducedMotion: boolean,
): number {
  const base = kind === 'draw' ? 0.28 : kind === 'discard' ? 0.24 : 0.22;
  const perUnit = kind === 'draw' ? 0.01 : 0.011;
  const raw = Math.min(0.44, Math.max(0.22, base + distance * perUnit));
  return reducedMotion ? raw * 0.78 : raw;
}

/**
 * Peak vertical lift above the straight line between start and end.
 * Scales proportionally with travel distance; markedly smaller under prefers-reduced-motion.
 */
export function computeFlightApex(distance: number, reducedMotion: boolean): number {
  const d = Math.max(0, distance);
  if (reducedMotion) {
    return Math.min(1.0, 0.18 + d * 0.055);
  }
  return Math.min(5.2, 0.85 + d * 0.24);
}

/**
 * Parabolic arc lift over normalized flight progress u in [0, 1].
 * Zero at launch and landing, reaches `apex` slightly before midpoint so descent feels crisp.
 */
export function computeArcHeight(progress: number, apex: number): number {
  const u = Math.max(0, Math.min(1, progress));
  const shaped = Math.pow(u, 0.85);
  return Math.sin(shaped * Math.PI) * apex;
}

/**
 * Slight spin angle (radians) around the vertical axis during flight.
 * Peaks mid-flight and resolves back to 0 on landing.
 */
export function computeFlightSpin(
  progress: number,
  maxSpinRad: number,
  reducedMotion: boolean,
): number {
  if (reducedMotion) return 0;
  const u = Math.max(0, Math.min(1, progress));
  return Math.sin(u * Math.PI) * maxSpinRad;
}

/**
 * Small settle bounce on landing (always >= 0 so tiles never sink into the felt).
 * Progress runs from 0 (touchdown) to 1 (settled).
 */
export function computeSettleBounce(progress: number, reducedMotion: boolean): number {
  const u = Math.max(0, Math.min(1, progress));
  if (u <= 0 || u >= 1) return 0;
  const amp = reducedMotion ? 0.06 : 0.28;
  return Math.sin(u * Math.PI) * (1 - u * 0.35) * amp;
}

/**
 * Second-order spring integrator for human tile hover lift.
 * Uses an underdamped spring on hover-in (for crisp springy overshoot) and a
 * critically damped spring on hover-out (smooth ease-back without sinking below felt).
 * Under prefers-reduced-motion both directions are critically damped (no overshoot).
 */
export function stepHoverSpring(
  state: HoverSpringState,
  target: number,
  dt: number,
  reducedMotion: boolean,
): number {
  const clampedDt = Math.max(0, Math.min(0.05, dt));
  if (clampedDt === 0) return state.value;

  const lifting = target > 0.5;
  const stiffness = reducedMotion ? 240 : lifting ? 340 : 240;
  const damping = reducedMotion ? 31 : lifting ? 17.5 : 31;

  // Two sub-steps keep integration accurate and stable even near 20fps
  const steps = clampedDt > 0.02 ? 2 : 1;
  const h = clampedDt / steps;

  for (let i = 0; i < steps; i++) {
    const accel = stiffness * (target - state.value) - damping * state.velocity;
    state.velocity += accel * h;
    state.value += state.velocity * h;

    // Prevent sinking below rest height on ease-back
    if (target === 0 && state.value < 0) {
      state.value = 0;
      state.velocity = 0;
    }
  }

  if (Math.abs(target - state.value) < 0.0005 && Math.abs(state.velocity) < 0.002) {
    state.value = target;
    state.velocity = 0;
  }

  return state.value;
}

/**
 * Computes the wall-side launch coordinates for a newly drawn tile belonging to `seat`,
 * rotated around the vertical Z axis so each seat draws from its own wall edge.
 */
export function computeWallOrigin(seat: number, out: Point3): Point3 {
  const localX = 8.2;
  const localY = -6.2;
  const angle = (seat * Math.PI) / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  out.x = localX * cos - localY * sin;
  out.y = localX * sin + localY * cos;
  out.z = 1.4;
  return out;
}

export interface CameraFraming {
  fov: number;
  camY: number;
  camZ: number;
  lookY: number;
}

/**
 * Computes responsive 2.5D camera framing across desktop, phone portrait (e.g. 390x844),
 * and short phone landscape (e.g. 844x390) so all 14 hand tiles remain readable and tappable.
 */
export function computeCameraFraming(width: number, height: number): CameraFraming {
  const safeH = Math.max(1, height);
  const aspect = Math.max(0.3, width / safeH);

  // Short phone landscape (e.g. 844x390): pull back and tilt lower so the hand row
  // clears the bottom-left coach panel and bottom-right claim buttons completely.
  if (aspect >= 1.85 && safeH <= 520) {
    return {
      fov: 45,
      camY: -41,
      camZ: 30,
      lookY: -10.6,
    };
  }

  // Desktop / standard landscape: frame the table cleanly in the upper ~74% so the bottom dock
  // (Ah Ma coach panel + claim buttons) sits strictly below your 14 standing hand tiles.
  if (aspect >= 1.15) {
    return {
      fov: 42,
      camY: -41,
      camZ: 30,
      lookY: -7.6,
    };
  }

  // Portrait / narrow screens (e.g. 390x844): widen FOV to fit all 14 tiles horizontally
  // and raise the hand row cleanly above the stacked claim bar + Ah Ma coach panel.
  const k = Math.min(1, (1.15 - aspect) / 0.7);
  return {
    fov: 42 + 34 * k,
    camY: -39 - 9 * k,
    camZ: 32 + 8 * k,
    lookY: -6.5 - 5.5 * k,
  };
}
