import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { BattlePassStore, PASS_STORAGE_KEY } from './storage.js';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
  };
}

describe('BattlePassStore localStorage persistence', () => {
  let storage: Storage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persists XP awards, explicit tier claims, and equipped cosmetics for guest players', () => {
    const store = new BattlePassStore();
    store.award('askAhMa'); // 25
    store.award('finishHand'); // 60 -> Tier 2 (40 XP) ready to claim

    expect(store.claimTier(2)?.map((c) => c.id)).toContain('peranakan-teal');
    expect(store.equip('tileBack', 'peranakan-teal')).toBe(true);
    expect(storage.getItem(PASS_STORAGE_KEY)).toBeTruthy();

    // Reloading from storage preserves progress, claimed tiers, and equipped style
    const reloaded = new BattlePassStore();
    expect(reloaded.getState().xp).toBe(60);
    expect(reloaded.getState().questionsAsked).toBe(1);
    expect(reloaded.getState().handsPlayed).toBe(1);
    expect(reloaded.getState().claimedTiers).toContain(2);
    expect(reloaded.getState().equipped.tileBack).toBe('peranakan-teal');
  });
});
