import { describe, it, expect } from 'vitest';
import type { Meld } from '../engine/hand.js';
import type { Tile } from '../engine/tiles.js';
import { computeSeatTileSlots, worldTileFootprint } from './tableLayout.js';

function makeTile(id: number, suit: Tile['suit'] = 'dots', rank = 1): Tile {
  return { id, suit, rank };
}

function boxesOverlap(
  a: { minX: number; maxX: number; minY: number; maxY: number },
  b: { minX: number; maxX: number; minY: number; maxY: number },
  eps = 0.01,
): boolean {
  return !(
    a.maxX <= b.minX + eps ||
    a.minX >= b.maxX - eps ||
    a.maxY <= b.minY + eps ||
    a.minY >= b.maxY - eps
  );
}

describe('tableLayout zero-collision guarantee', () => {
  it('keeps hands, 4 exposed kongs, 8 bonus tiles, and 22 discards completely disjoint across all 4 seats', () => {
    let nextId = 1;
    const allBoxes: Array<{
      seat: number;
      id: number;
      box: { minX: number; maxX: number; minY: number; maxY: number };
    }> = [];

    for (const seat of [0, 1, 2, 3] as const) {
      // Worst-case stress test: 14 standing tiles + 4 kongs (16 tiles) + 8 bonus tiles + 22 discards
      const hand = Array.from({ length: 14 }, () => makeTile(nextId++, 'dots', 1));
      const melds: Meld[] = Array.from({ length: 4 }, () => ({
        type: 'kong',
        concealed: false,
        from: (seat + 1) % 4,
        tiles: Array.from({ length: 4 }, () => makeTile(nextId++, 'dragon', 3)),
      }));
      const bonus = Array.from({ length: 8 }, (_, idx) =>
        makeTile(nextId++, idx < 4 ? 'flower' : 'season', (idx % 4) + 1),
      );
      const discards = Array.from({ length: 22 }, () => makeTile(nextId++, 'bamboo', 5));

      const slots = computeSeatTileSlots({
        hand,
        melds,
        bonus,
        discards,
        isViewer: seat === 0,
        drawnTileId: hand[hand.length - 1].id,
      });

      for (const s of slots) {
        const box = worldTileFootprint(s, seat);
        // Every tile stays cleanly within the 36x36 playable felt [-18, +18]
        expect(box.minX).toBeGreaterThanOrEqual(-18);
        expect(box.maxX).toBeLessThanOrEqual(18);
        expect(box.minY).toBeGreaterThanOrEqual(-18);
        expect(box.maxY).toBeLessThanOrEqual(18);
        // Never overlaps the central 5x5 wind compass [-2.5, +2.5]
        expect(boxesOverlap(box, { minX: -2.5, maxX: 2.5, minY: -2.5, maxY: 2.5 })).toBe(false);
        allBoxes.push({ seat, id: s.tile.id, box });
      }
    }

    // Check EVERY pair of tiles across all 4 seats (240 tiles -> 28,680 pairs!)
    for (let i = 0; i < allBoxes.length; i++) {
      for (let j = i + 1; j < allBoxes.length; j++) {
        const overlaps = boxesOverlap(allBoxes[i].box, allBoxes[j].box);
        if (overlaps) {
          throw new Error(
            `Tile overlap between seat ${allBoxes[i].seat} tile ${allBoxes[i].id} ${JSON.stringify(allBoxes[i].box)} and seat ${allBoxes[j].seat} tile ${allBoxes[j].id} ${JSON.stringify(allBoxes[j].box)}`,
          );
        }
      }
    }
  });
});
