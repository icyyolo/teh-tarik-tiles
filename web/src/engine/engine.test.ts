import { describe, it, expect } from 'vitest';
import {
  buildTileSet, sortTiles, tileKey, isHonor, isBonus, shuffle, createRng,
  isWinningHand, decomposeWinning, chowOptions, canPung, canExposedKong,
  concealedKongKeys, addedKongKeys, computeTai,
  MahjongGame, botChooseDiscard, botChooseClaim, botSelfAction, simulateHand
} from './index.js';

describe('Mahjong Engine', () => {
  it('tiles: 148 tiles, unique ids, correct distributions', () => {
    const tiles = buildTileSet();
    expect(tiles.length).toBe(148);
    const ids = new Set(tiles.map(t => t.id));
    expect(ids.size).toBe(148);

    const bonus = tiles.filter(isBonus);
    expect(bonus.length).toBe(12);

    const playing = tiles.filter(t => !isBonus(t));
    expect(playing.length).toBe(136);

    const keys = new Set(playing.map(tileKey));
    expect(keys.size).toBe(34);
    for (const key of keys) {
      expect(playing.filter(t => tileKey(t) === key).length).toBe(4);
    }
  });

  it('hand: known winning hands true', () => {
    const ts = buildTileSet();
    const get = (k: string, n = 1) => ts.filter(t => tileKey(t) === k).slice(0, n);

    const allPungs = [
      ...get('dots-1', 3),
      ...get('bamboo-2', 3),
      ...get('chars-3', 3),
      ...get('wind-1', 3),
      ...get('dragon-1', 2)
    ];
    expect(isWinningHand(allPungs)).toBe(true);

    const decomp = decomposeWinning(allPungs)!;
    expect(decomp.sets.filter(s => s.type === 'pung').length).toBe(4);

    const mixed = [
      ...get('dots-1', 1), ...get('dots-2', 1), ...get('dots-3', 1),
      ...get('bamboo-4', 1), ...get('bamboo-5', 1), ...get('bamboo-6', 1),
      ...get('chars-7', 1), ...get('chars-8', 1), ...get('chars-9', 1),
      ...get('wind-2', 3),
      ...get('dragon-2', 2)
    ];
    expect(isWinningHand(mixed)).toBe(true);

    const bad = [
      ...get('dots-1', 1), ...get('dots-2', 1), ...get('dots-4', 1),
      ...get('bamboo-4', 1), ...get('bamboo-5', 1), ...get('bamboo-6', 1),
      ...get('chars-7', 1), ...get('chars-8', 1), ...get('chars-9', 1),
      ...get('wind-2', 3),
      ...get('dragon-2', 2)
    ];
    expect(isWinningHand(bad)).toBe(false);
  });

  it('scoring: rules individually + cap at 5', () => {
    const ts = buildTileSet();
    const get = (k: string, n = 1) => ts.filter(t => tileKey(t) === k).slice(0, n);

    const winHand = [
      ...get('dragon-1', 3),
      ...get('wind-1', 3),
      ...get('dots-1', 3),
      ...get('dots-2', 3),
      ...get('dots-3', 2)
    ];

    const bonus = ts.filter(t => t.suit === 'animal').slice(0, 2);
    const melds: any[] = [];

    const ctx = { seatWind: 0, prevailingWind: 0, selfDrawn: true };
    const score = computeTai(winHand, melds, bonus, ctx);

    expect(score.total).toBe(5);
    expect(score.items.length).toBeGreaterThan(3);
  });

  it('game: deal gives 13 non-bonus tiles each', () => {
    const game = new MahjongGame({ seed: 123 });
    for (let i = 0; i < 4; i++) {
      expect(game.players[i].hand.length).toBe(13);
      expect(game.players[i].hand.some(isBonus)).toBe(false);
    }
  });

  it('bots: simulateHand ends correctly and invariant holds', () => {
    let hasWin = false;
    for (let i = 1; i <= 200; i++) {
      const game = simulateHand(i);
      expect(game.phase).toBe('ended');
      expect(game.result).not.toBeNull();

      if (game.result!.reason === 'win') {
        hasWin = true;
      }

      let pureTotal = game.wall.length;
      for (const p of game.players) {
        pureTotal += p.hand.length;
        pureTotal += p.discards.length;
        pureTotal += p.bonus.length;
        for (const m of p.melds) {
          pureTotal += m.tiles.length;
        }
      }
      expect(pureTotal).toBe(148);
    }
    expect(hasWin).toBe(true);
  });
});