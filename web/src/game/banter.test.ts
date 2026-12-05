import { describe, it, expect } from 'vitest';
import { Tile } from '../engine/index.js';
import { BotBanterScheduler } from './banter.js';

describe('BotBanterScheduler', () => {
  const sampleTile: Tile = { id: 1, suit: 'bamboo', rank: 7 };

  it('picks a different bot to tease and enforces long cooldown', () => {
    // Deterministic rng always returns 0.05 (< effectiveChance)
    const scheduler = new BotBanterScheduler({
      cooldownMs: 40_000,
      chance: 0.3,
      rng: () => 0.05,
    });

    // First 2 turns do not tease
    expect(scheduler.maybePlanTease({ type: 'discard', seat: 1, tile: sampleTile }, 1_000)).toBeNull();
    expect(scheduler.maybePlanTease({ type: 'discard', seat: 2, tile: sampleTile }, 2_000)).toBeNull();

    // 3rd bot action triggers a tease from a DIFFERENT bot
    const plan = scheduler.maybePlanTease({ type: 'pung', seat: 2, tiles: [sampleTile] }, 5_000);
    expect(plan).not.toBeNull();
    expect(plan!.seat).not.toBe(2);
    expect(plan!.event).toBe('turn');
    expect(plan!.detail).toContain('Uncle Lim');
    expect(plan!.detail).toContain('PUNG');

    // Within 40s cooldown, no second tease fires
    expect(scheduler.maybePlanTease({ type: 'kong', seat: 3, tiles: [sampleTile] }, 44_999)).toBeNull();

    // At >= 40s, banter can fire again
    const second = scheduler.maybePlanTease({ type: 'chow', seat: 3, tiles: [sampleTile] }, 45_000);
    expect(second).not.toBeNull();
    expect(second!.seat).not.toBe(3);
    expect(second!.detail).toContain('Ah Boy');
  });

  it('ignores non-bot events and respects chance roll', () => {
    const scheduler = new BotBanterScheduler({
      cooldownMs: 1_000,
      chance: 0.2,
      rng: () => 0.9,
    });

    expect(scheduler.maybePlanTease({ type: 'discard', seat: 0, tile: sampleTile }, 1_000)).toBeNull();
    expect(scheduler.maybePlanTease({ type: 'discard', seat: 1, tile: sampleTile }, 2_000)).toBeNull();
    expect(scheduler.maybePlanTease({ type: 'discard', seat: 2, tile: sampleTile }, 3_000)).toBeNull();
    expect(scheduler.maybePlanTease({ type: 'pung', seat: 3, tiles: [sampleTile] }, 4_000)).toBeNull();
  });
});
