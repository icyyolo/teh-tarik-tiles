import { describe, it, expect } from 'vitest';
import {
  AH_MA_INTRO_SCRIPT,
  HOW_TO_PLAY_LINES,
  INTRO_STORAGE_KEY,
  markIntroHeard,
  shouldReadIntroOnFirstVisit,
} from './titleScreen.js';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('titleScreen first-visit logic', () => {
  it('provides a 3-line how-to-play guide and family-friendly spoken script', () => {
    expect(HOW_TO_PLAY_LINES).toHaveLength(3);
    expect(AH_MA_INTRO_SCRIPT.length).toBeGreaterThan(40);
    expect(AH_MA_INTRO_SCRIPT.length).toBeLessThanOrEqual(300);
    expect(AH_MA_INTRO_SCRIPT.toLowerCase()).not.toMatch(/money|bet|gambl|cash|dollar/);
  });

  it('reads intro only on first visit and remembers once heard', () => {
    const store = memoryStorage();
    expect(shouldReadIntroOnFirstVisit(store)).toBe(true);
    markIntroHeard(store);
    expect(store.getItem(INTRO_STORAGE_KEY)).toBe('1');
    expect(shouldReadIntroOnFirstVisit(store)).toBe(false);
  });
});
