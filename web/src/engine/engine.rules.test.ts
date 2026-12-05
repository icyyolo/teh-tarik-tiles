import { describe, it, expect } from 'vitest';
import {
  MahjongGame, computeTai, isWinningHand, decomposeWinning, chowOptions, buildTileSet, isBonus,
  type Tile, type Meld, type Suit,
} from './index.js';

let nextId = 1000;
function t(key: string): Tile {
  const [suit, rank] = key.split('-');
  return { id: nextId++, suit: suit as Suit, rank: Number(rank) };
}
function ts(...keys: string[]): Tile[] {
  return keys.map(t);
}
function pung(key: string, from: number | null = 1): Meld {
  return { type: 'pung', tiles: ts(key, key, key), concealed: false, from };
}

/** Game with a fixed small wall and hand-picked hands. */
function rig(hands: Tile[][], wall: Tile[] = ts('dots-9', 'dots-9', 'dots-9', 'dots-9')): MahjongGame {
  const g = new MahjongGame({ seed: 1 });
  g.players.forEach((p, i) => { p.hand = hands[i] ?? []; p.melds = []; p.bonus = []; p.discards = []; });
  g.wall = wall;
  return g;
}

const filler = () => ts('wind-4', 'wind-4', 'dragon-3', 'chars-1', 'chars-5', 'chars-9', 'bamboo-1', 'bamboo-5', 'bamboo-9', 'dots-1', 'dots-8', 'wind-2', 'wind-3');

describe('hand rules', () => {
  it('honors cannot chow', () => {
    expect(isWinningHand(ts('wind-1', 'wind-2', 'wind-3', 'dots-1', 'dots-1'))).toBe(false);
    expect(chowOptions(ts('wind-1', 'wind-2'), t('wind-3'))).toEqual([]);
  });
  it('chow options cover all three shapes', () => {
    const opts = chowOptions(ts('dots-3', 'dots-4', 'dots-6', 'dots-7'), t('dots-5'));
    expect(opts.length).toBe(3);
  });
  it('mixed chow/pung winning hand and non-winning hand', () => {
    expect(isWinningHand(ts('dots-1', 'dots-2', 'dots-3', 'dots-4', 'dots-5', 'dots-6', 'bamboo-7', 'bamboo-8', 'bamboo-9', 'chars-2', 'chars-2', 'chars-2', 'wind-1', 'wind-1'))).toBe(true);
    expect(isWinningHand(ts('dots-1', 'dots-2', 'dots-4', 'dots-4', 'dots-5', 'dots-6', 'bamboo-7', 'bamboo-8', 'bamboo-9', 'chars-2', 'chars-2', 'chars-2', 'wind-1', 'wind-1'))).toBe(false);
  });
  it('prefers pung decomposition (111222333 as pungs)', () => {
    const d = decomposeWinning(ts('dots-1', 'dots-1', 'dots-1', 'dots-2', 'dots-2', 'dots-2', 'dots-3', 'dots-3', 'dots-3', 'wind-1', 'wind-1'));
    expect(d?.sets.every(s => s.type === 'pung')).toBe(true);
  });
});

describe('tai', () => {
  const ctx = { seatWind: 0, prevailingWind: 0, selfDrawn: false };
  const chowHand = () => ts('dots-1', 'dots-2', 'dots-3', 'bamboo-4', 'bamboo-5', 'bamboo-6', 'chars-7', 'chars-8', 'chars-9', 'dots-4', 'dots-5', 'dots-6', 'chars-2', 'chars-2');

  it('plain chow hand scores 0', () => {
    expect(computeTai(chowHand(), [], [], ctx).total).toBe(0);
  });
  it('matching flower/season count, non-matching do not; animals always count', () => {
    const r = computeTai(chowHand(), [], ts('flower-1', 'flower-2', 'season-1', 'animal-3'), ctx);
    expect(r.total).toBe(3);
  });
  it('dragon pung, seat + prevailing wind pung (double for East in East round)', () => {
    const hand = ts('dots-1', 'dots-2', 'dots-3', 'bamboo-4', 'bamboo-5', 'bamboo-6', 'chars-2', 'chars-2');
    const r = computeTai(hand, [pung('dragon-1'), pung('wind-1')], [], ctx);
    expect(r.total).toBe(3);
  });
  it('all pungs = 2', () => {
    const hand = ts('dots-1', 'dots-1', 'dots-1', 'bamboo-4', 'bamboo-4', 'bamboo-4', 'chars-7', 'chars-7', 'chars-7', 'dots-5', 'dots-5', 'dots-5', 'chars-2', 'chars-2');
    expect(computeTai(hand, [], [], ctx).total).toBe(2);
  });
  it('half colour = 2, full colour = 4', () => {
    const half = ts('dots-1', 'dots-2', 'dots-3', 'dots-4', 'dots-5', 'dots-6', 'dots-7', 'dots-8', 'dots-9', 'wind-3', 'wind-3', 'wind-3', 'dots-2', 'dots-2');
    expect(computeTai(half, [], [], ctx).total).toBe(2);
    const full = ts('dots-1', 'dots-2', 'dots-3', 'dots-4', 'dots-5', 'dots-6', 'dots-7', 'dots-8', 'dots-9', 'dots-3', 'dots-4', 'dots-5', 'dots-2', 'dots-2');
    expect(computeTai(full, [], [], ctx).total).toBe(4);
  });
  it('caps at 5 but keeps the item list', () => {
    const hand = ts('dots-1', 'dots-1', 'dots-1', 'dots-5', 'dots-5', 'dots-5', 'dots-2', 'dots-2');
    const r = computeTai(hand, [pung('dots-7'), pung('dots-9')], ts('animal-1', 'animal-2'), ctx);
    expect(r.items.reduce((a, b) => a + b.tai, 0)).toBeGreaterThan(5);
    expect(r.total).toBe(5);
  });
});

describe('game flow', () => {
  it('deal: 13 non-bonus tiles each, 148 tiles accounted for', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const g = new MahjongGame({ seed });
      let total = g.wall.length;
      for (const p of g.players) {
        expect(p.hand.length).toBe(13);
        expect(p.hand.some(isBonus)).toBe(false);
        total += p.hand.length + p.bonus.length;
      }
      expect(total).toBe(buildTileSet().length);
    }
  });

  it('bonus tile drawn is set aside with a replacement from the back', () => {
    const g = rig([filler(), filler(), filler(), filler()], ts('flower-1', 'dots-7', 'dots-8'));
    const drawn = g.draw();
    expect(g.players[0].bonus.map(b => b.suit)).toEqual(['flower']);
    expect(drawn).not.toBeNull();
    expect(g.lastDrawn?.suit).toBe('dots');
    expect(g.lastDrawn?.rank).toBe(8); // popped from the back
    expect(g.players[0].hand.length).toBe(14);
  });

  it('chow only for the next seat', () => {
    const chowable = () => [...ts('dots-3', 'dots-4'), ...filler().slice(2)];
    const g = rig([filler(), chowable(), chowable(), chowable()]);
    g.phase = 'discard'; g.turn = 0;
    g.players[0].hand.push(t('dots-5'));
    g.discard(0, g.players[0].hand[g.players[0].hand.length - 1].id);
    expect(g.claimOptions(1).chows.length).toBe(1);
    expect(g.claimOptions(2).chows.length).toBe(0);
    expect(g.claimOptions(3).chows.length).toBe(0);
  });

  it('priority: win > pung > chow', () => {
    const winner = ts('dots-1', 'dots-2', 'dots-3', 'bamboo-4', 'bamboo-5', 'bamboo-6', 'chars-7', 'chars-8', 'chars-9', 'wind-1', 'wind-1', 'wind-1', 'dots-5');
    const ponger = [...ts('dots-5', 'dots-5'), ...filler().slice(2)];
    const chower = [...ts('dots-6', 'dots-7'), ...filler().slice(2)];
    const g = rig([filler(), chower, ponger, winner]);
    g.phase = 'discard'; g.turn = 0;
    const d = t('dots-5'); g.players[0].hand.push(d); g.discard(0, d.id);
    g.resolveClaims({ 1: { type: 'chow', chowTiles: chowOptions(chower, d)[0] }, 2: { type: 'pung' }, 3: { type: 'win' } });
    expect(g.phase).toBe('ended');
    expect(g.result?.winner).toBe(3);
    expect(g.result?.from).toBe(0);

    const g2 = rig([filler(), [...ts('dots-6', 'dots-7'), ...filler().slice(2)], [...ts('dots-5', 'dots-5'), ...filler().slice(2)], filler()]);
    g2.phase = 'discard'; g2.turn = 0;
    const d2 = t('dots-5'); g2.players[0].hand.push(d2); g2.discard(0, d2.id);
    g2.resolveClaims({ 1: { type: 'chow', chowTiles: chowOptions(g2.players[1].hand, d2)[0] }, 2: { type: 'pung' } });
    expect(g2.turn).toBe(2);
    expect(g2.phase).toBe('discard');
    expect(g2.players[2].melds[0].type).toBe('pung');
    expect(g2.players[0].discards.length).toBe(0);
  });

  it('exposed kong gets replacement draw from the back', () => {
    const konger = [...ts('dots-5', 'dots-5', 'dots-5'), ...filler().slice(3)];
    const g = rig([filler(), filler(), konger, filler()], ts('chars-3', 'chars-4'));
    g.phase = 'discard'; g.turn = 0;
    const d = t('dots-5'); g.players[0].hand.push(d); g.discard(0, d.id);
    g.resolveClaims({ 2: { type: 'kong' } });
    const p = g.players[2];
    expect(p.melds[0].type).toBe('kong');
    expect(p.melds[0].tiles.length).toBe(4);
    expect(g.lastDrawn?.rank).toBe(4);
    expect(p.hand.length).toBe(11); // 13 - 3 + 1 replacement
    expect(g.phase).toBe('discard');
  });

  it('concealed and added kong', () => {
    const g = rig([[...ts('dots-5', 'dots-5', 'dots-5', 'dots-5', 'chars-2'), ...filler().slice(5)], filler(), filler(), filler()], ts('chars-3', 'chars-4', 'chars-6'));
    g.phase = 'discard'; g.turn = 0;
    expect(g.selfKongOptions(0)).toContain('dots-5');
    g.declareSelfKong(0, 'dots-5');
    expect(g.players[0].melds[0]).toMatchObject({ type: 'kong', concealed: true });
    expect(g.players[0].hand.length).toBe(10);

    const g2 = rig([[t('chars-2'), ...filler().slice(3)], filler(), filler(), filler()], ts('chars-3', 'chars-4'));
    g2.players[0].melds = [pung('chars-2')];
    g2.phase = 'discard'; g2.turn = 0;
    expect(g2.selfKongOptions(0)).toEqual(['chars-2']);
    g2.declareSelfKong(0, 'chars-2');
    expect(g2.players[0].melds[0].type).toBe('kong');
    expect(g2.players[0].melds[0].tiles.length).toBe(4);
  });

  it('self-drawn win reports the drawn tile', () => {
    const hand = ts('dots-1', 'dots-2', 'dots-3', 'bamboo-4', 'bamboo-5', 'bamboo-6', 'chars-7', 'chars-8', 'chars-9', 'wind-1', 'wind-1', 'wind-1', 'dots-5');
    const g = rig([hand, filler(), filler(), filler()], ts('dots-5'));
    g.draw();
    expect(g.canSelfWin(0)).toBe(true);
    const r = g.declareSelfWin(0);
    expect(r.selfDrawn).toBe(true);
    expect(r.winningTile?.suit).toBe('dots');
    expect(r.winningTile?.rank).toBe(5);
  });

  it('draw game when wall runs out', () => {
    const g = rig([filler(), filler(), filler(), filler()], []);
    g.draw();
    expect(g.phase).toBe('ended');
    expect(g.result?.reason).toBe('draw');
  });
});
