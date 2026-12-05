import type { Meld } from '../engine/hand.js';
import type { Tile } from '../engine/tiles.js';

export const LAYOUT_TILE_WIDTH = 2.0;
export const LAYOUT_TILE_HEIGHT = 2.7;
export const LAYOUT_TILE_DEPTH = 1.5;

export interface LocalTileSlot {
  tile: Tile;
  x: number;
  y: number;
  z: number;
  standing: boolean;
  scale: number;
  handIndex?: number;
}

export interface SeatLayoutInput {
  hand: Tile[];
  melds: Meld[];
  bonus: Tile[];
  discards: Tile[];
  isViewer: boolean;
  drawnTileId?: number;
}

// Per-row capacities for the discard pool: rows 0 and 1 sit further out so they safely hold 8 tiles
// inside the 90-degree seat wedge, while row 2 sits closer to the compass and holds 6 tiles (22 total).
const DISCARD_ROW_CAPS = [8, 8, 6] as const;
const DISCARD_ROW_YS = [-9.9, -7.85, -5.8] as const;

/**
 * Computes seat-local tile coordinates that stay strictly inside each seat's 90-degree wedge
 * so hands, exposed melds, bonus tiles, discards, and the central 5x5 compass never intersect
 * across any of the 4 seats.
 */
export function computeSeatTileSlots(input: SeatLayoutInput): LocalTileSlot[] {
  const slots: LocalTileSlot[] = [];

  // 1. Standing hand row
  const handScale = input.isViewer ? 1.0 : 0.78;
  const handStep = LAYOUT_TILE_WIDTH * handScale * 1.03;
  const n = input.hand.length;
  const hasDrawn =
    input.drawnTileId !== undefined && input.hand.some((t) => t.id === input.drawnTileId);
  const rowLen = n + (hasDrawn ? 0.6 : 0);
  const ordered = hasDrawn
    ? [
        ...input.hand.filter((t) => t.id !== input.drawnTileId),
        input.hand.find((t) => t.id === input.drawnTileId)!,
      ]
    : input.hand;

  const handY = input.isViewer ? -16.85 : -16.35;
  ordered.forEach((tile, i) => {
    const gap = hasDrawn && tile.id === input.drawnTileId ? 0.6 : 0;
    const x = (i + gap - (rowLen - 1) / 2) * handStep;
    slots.push({
      tile,
      x,
      y: handY,
      z: (LAYOUT_TILE_HEIGHT * handScale) / 2,
      standing: true,
      scale: handScale,
      handIndex: i,
    });
  });

  // 2. Exposed melds row (y = -13.9, strictly inside |x| + halfW < 12.6 so adjacent seats never collide)
  const meldTilesTotal = input.melds.reduce((sum, m) => sum + m.tiles.length, 0);
  if (meldTilesTotal > 0) {
    const maxSpan = 23.2; // x in [-11.6, +11.6], outer edge <= 12.35 < 12.95
    const meldGaps = Math.max(0, input.melds.length - 1);
    const defaultMs = 0.7;
    const unitWidthAt1 = meldTilesTotal * LAYOUT_TILE_WIDTH * 1.03 + meldGaps * 0.45;
    const ms = Math.min(defaultMs, maxSpan / Math.max(1, unitWidthAt1));
    const mStep = LAYOUT_TILE_WIDTH * ms * 1.03;
    const groupGap = 0.45 * ms;
    const totalW = meldTilesTotal * mStep + meldGaps * groupGap;
    let mx = -Math.min(11.4, Math.max(totalW / 2, 10.6)) + (LAYOUT_TILE_WIDTH * ms) / 2;

    for (let mi = 0; mi < input.melds.length; mi++) {
      for (const tile of input.melds[mi].tiles) {
        slots.push({
          tile,
          x: mx,
          y: -13.9,
          z: (LAYOUT_TILE_DEPTH * ms) / 2,
          standing: false,
          scale: ms,
        });
        mx += mStep;
      }
      mx += groupGap;
    }
  }

  // 3. Bonus tiles row (y = -11.9, right-aligned inside |x| + halfW < 10.8, separate from melds & discards)
  if (input.bonus.length > 0) {
    const maxBonusSpan = 19.6; // x in [-9.8, +9.8], outer edge <= 10.4 < 11.14
    const defaultBs = 0.56;
    const bs = Math.min(defaultBs, maxBonusSpan / Math.max(1, input.bonus.length * LAYOUT_TILE_WIDTH * 1.06));
    const bStep = LAYOUT_TILE_WIDTH * bs * 1.06;
    let bx = 9.95 - (LAYOUT_TILE_WIDTH * bs) / 2;
    for (const tile of input.bonus) {
      slots.push({
        tile,
        x: bx,
        y: -11.9,
        z: (LAYOUT_TILE_DEPTH * bs) / 2,
        standing: false,
        scale: bs,
      });
      bx -= bStep;
    }
  }

  // 4. Discards pool (row 0: 8 tiles, row 1: 8 tiles, row 2: 6 tiles — up to 22 discards collision-free)
  const ds = 0.72;
  const dStepX = LAYOUT_TILE_WIDTH * ds * 1.04;
  input.discards.forEach((tile, idx) => {
    let row = 0;
    let col = idx;
    if (idx < DISCARD_ROW_CAPS[0]) {
      row = 0;
      col = idx;
    } else if (idx < DISCARD_ROW_CAPS[0] + DISCARD_ROW_CAPS[1]) {
      row = 1;
      col = idx - DISCARD_ROW_CAPS[0];
    } else {
      row = 2;
      col = Math.min(idx - DISCARD_ROW_CAPS[0] - DISCARD_ROW_CAPS[1], DISCARD_ROW_CAPS[2] - 1);
    }
    const cap = DISCARD_ROW_CAPS[row];
    const x = (col - (cap - 1) / 2) * dStepX;
    const y = DISCARD_ROW_YS[row];
    slots.push({
      tile,
      x,
      y,
      z: (LAYOUT_TILE_DEPTH * ds) / 2,
      standing: false,
      scale: ds,
    });
  });

  return slots;
}

/** Transform a local slot's 2D footprint into world XY axis-aligned bounding box for a visual seat 0..3. */
export function worldTileFootprint(
  slot: LocalTileSlot,
  visualSeat: 0 | 1 | 2 | 3,
): { minX: number; maxX: number; minY: number; maxY: number } {
  const halfLocalX = (LAYOUT_TILE_WIDTH * slot.scale) / 2;
  const halfLocalY = ((slot.standing ? LAYOUT_TILE_DEPTH : LAYOUT_TILE_HEIGHT) * slot.scale) / 2;

  const angle = (visualSeat * Math.PI) / 2;
  const cos = Math.round(Math.cos(angle));
  const sin = Math.round(Math.sin(angle));

  const wx = slot.x * cos - slot.y * sin;
  const wy = slot.x * sin + slot.y * cos;
  const swap = visualSeat === 1 || visualSeat === 3;
  const hx = swap ? halfLocalY : halfLocalX;
  const hy = swap ? halfLocalX : halfLocalY;

  return {
    minX: wx - hx,
    maxX: wx + hx,
    minY: wy - hy,
    maxY: wy + hy,
  };
}
