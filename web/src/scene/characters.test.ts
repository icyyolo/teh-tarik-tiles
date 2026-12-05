import { describe, it, expect } from 'vitest';
import {
  PLAYER_AVATARS,
  PLAYER_AVATAR_STORAGE_KEY,
  getPlayerAvatarSpec,
  loadSavedPlayerAvatar,
  sampleThrowCurve,
  savePlayerAvatar,
} from './characters.js';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('Procedural characters and throwing curve', () => {
  it('provides 4 distinct selectable player avatars with family-friendly copy', () => {
    expect(PLAYER_AVATARS).toHaveLength(4);
    const ids = new Set(PLAYER_AVATARS.map((a) => a.id));
    expect(ids.size).toBe(4);
    for (const a of PLAYER_AVATARS) {
      expect(`${a.name} ${a.tagline}`.toLowerCase()).not.toMatch(/money|gambl|bet|cash/);
    }
    expect(getPlayerAvatarSpec('unknown').id).toBe('cny-cousin');
  });

  it('persists selected player avatar in storage', () => {
    const store = memoryStorage();
    expect(loadSavedPlayerAvatar(store)).toBe('cny-cousin');
    savePlayerAvatar('void-deck-auntie', store);
    expect(store.getItem(PLAYER_AVATAR_STORAGE_KEY)).toBe('void-deck-auntie');
    expect(loadSavedPlayerAvatar(store)).toBe('void-deck-auntie');
  });

  it('sampleThrowCurve reaches out, peaks mid-throw with a wrist flick, and returns cleanly to 0', () => {
    const start = sampleThrowCurve(0);
    const grab = sampleThrowCurve(0.28);
    const release = sampleThrowCurve(0.6);
    const end = sampleThrowCurve(1);

    expect(start.reach).toBeCloseTo(0, 4);
    expect(grab.reach).toBeGreaterThan(0.5);
    expect(release.reach).toBeGreaterThan(0.95);
    expect(release.flick).toBeGreaterThan(0.8);
    expect(end.reach).toBeCloseTo(0, 4);
    expect(end.lift).toBeCloseTo(0, 4);
  });
});
