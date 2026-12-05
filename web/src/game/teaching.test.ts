import { describe, it, expect } from 'vitest';
import { Tile } from '../engine/index.js';
import { HINTS_STORAGE_KEY, TeachingCoach } from './teaching.js';

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe('TeachingCoach', () => {
  const tile5Dots: Tile = { id: 10, suit: 'dots', rank: 5 };
  const tile4Dots: Tile = { id: 11, suit: 'dots', rank: 4 };
  const tile6Dots: Tile = { id: 12, suit: 'dots', rank: 6 };

  it('offers clear one-line hints for win, pung, chow, and kong opportunities', () => {
    const coach = new TeachingCoach({ cooldownMs: 10_000, storage: memoryStorage() });

    const pungHint = coach.evaluateClaim(
      { options: { win: false, kong: false, pung: true, chows: [] }, discardTile: tile5Dots },
      1_000,
      'ev1',
    );
    expect(pungHint?.kind).toBe('claim_pung');
    expect(pungHint?.text).toContain('5 Dots');
    expect(pungHint?.text).toContain('Pung');

    const chowHint = coach.evaluateClaim(
      { options: { win: false, kong: false, pung: false, chows: [[tile4Dots, tile6Dots]] }, discardTile: tile5Dots },
      12_000,
      'ev2',
    );
    expect(chowHint?.kind).toBe('claim_chow');
    expect(chowHint?.text).toContain('Chow');
    expect(chowHint?.text).toContain('4 Dots');

    const selfWinHint = coach.evaluateSelfTurn({ canSelfWin: true, selfKongKeys: [], lastDrawn: tile5Dots }, 13_000, 'ev3');
    expect(selfWinHint?.kind).toBe('self_win');
    expect(selfWinHint?.text).toContain('Win');
  });

  it('throttles normal hints within cooldown but lets winning hints bypass cooldown', () => {
    const coach = new TeachingCoach({ cooldownMs: 15_000, storage: memoryStorage() });

    expect(
      coach.evaluateClaim(
        { options: { win: false, kong: false, pung: true, chows: [] }, discardTile: tile5Dots },
        1_000,
        'ev1',
      ),
    ).not.toBeNull();

    // Blocked within 15s cooldown
    expect(
      coach.evaluateClaim(
        { options: { win: false, kong: false, pung: false, chows: [[tile4Dots, tile6Dots]] }, discardTile: tile5Dots },
        10_000,
        'ev2',
      ),
    ).toBeNull();

    // Win hint bypasses cooldown
    const winHint = coach.evaluateClaim(
      { options: { win: true, kong: false, pung: true, chows: [] }, discardTile: tile5Dots },
      11_000,
      'ev3',
    );
    expect(winHint?.kind).toBe('claim_win');
  });

  it('can be toggled off and persists preference in storage', () => {
    const store = memoryStorage();
    const coach = new TeachingCoach({ storage: store });
    expect(coach.enabled).toBe(true);

    coach.enabled = false;
    expect(store.getItem(HINTS_STORAGE_KEY)).toBe('false');
    expect(
      coach.evaluateClaim(
        { options: { win: true, kong: false, pung: true, chows: [] }, discardTile: tile5Dots },
        1_000,
        'ev1',
      ),
    ).toBeNull();

    const coach2 = new TeachingCoach({ storage: store });
    expect(coach2.enabled).toBe(false);
  });
});
