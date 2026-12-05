import { describe, it, expect } from 'vitest';
import {
  COSMETIC_CATALOG,
  awardXp,
  createDefaultPassState,
  equipCosmetic,
  getTierInfo,
  isCosmeticUnlocked,
  mergePassStates,
  sanitizePassState,
} from './battlePass.js';

describe('CNY Battle Pass progression', () => {
  it('starts at Tier 1 with starter cosmetics unlocked and higher tiers locked', () => {
    const state = createDefaultPassState();
    expect(getTierInfo(state.xp).current.tier).toBe(1);
    expect(isCosmeticUnlocked(state.xp, 'jade')).toBe(true);
    expect(isCosmeticUnlocked(state.xp, 'emerald')).toBe(true);
    expect(isCosmeticUnlocked(state.xp, 'cny-red')).toBe(true);
    expect(isCosmeticUnlocked(state.xp, 'peranakan-teal')).toBe(false);
    expect(isCosmeticUnlocked(state.xp, 'imperial-gold')).toBe(false);
  });

  it('awards XP for finishing hands, winning, and asking Ah Ma, unlocking new cosmetics', () => {
    let state = createDefaultPassState();

    // Ask Ah Ma (+25) + finish hand (+35) = 60 XP -> Tier 2 unlocks Peranakan Teal
    const r1 = awardXp(state, 'askAhMa');
    expect(r1.xpAdded).toBe(25);
    expect(r1.newTier).toBe(1);
    state = r1.nextState;

    const r2 = awardXp(state, 'finishHand');
    expect(r2.nextState.xp).toBe(60);
    expect(r2.newTier).toBe(2);
    expect(r2.newlyUnlocked.map((c) => c.id)).toContain('peranakan-teal');
    state = r2.nextState;

    // Win bonus (+65) -> 125 XP -> Tier 3 unlocks Reunion Crimson table felt
    const r3 = awardXp(state, 'winHand');
    expect(r3.nextState.xp).toBe(125);
    expect(r3.newTier).toBe(3);
    expect(r3.newlyUnlocked.map((c) => c.id)).toContain('crimson-reunion');
    expect(r3.nextState.handsPlayed).toBe(1);
    expect(r3.nextState.handsWon).toBe(1);
    expect(r3.nextState.questionsAsked).toBe(1);
  });

  it('only allows equipping unlocked cosmetics', () => {
    let state = createDefaultPassState();
    // Locked item cannot be equipped
    state = equipCosmetic(state, 'tileBack', 'peranakan-teal');
    expect(state.equipped.tileBack).toBe('jade');

    // Once unlocked at Tier 2, equip succeeds
    state = { ...state, xp: 60 };
    state = equipCosmetic(state, 'tileBack', 'peranakan-teal');
    expect(state.equipped.tileBack).toBe('peranakan-teal');
  });

  it('merges guest and cloud states safely and keeps all copy family-friendly', () => {
    const local = sanitizePassState({
      xp: 120,
      handsPlayed: 2,
      handsWon: 1,
      questionsAsked: 2,
      equipped: { tileBack: 'peranakan-teal', tableFelt: 'crimson-reunion' },
    });
    const remote = sanitizePassState({
      xp: 80,
      handsPlayed: 3,
      handsWon: 0,
      questionsAsked: 1,
      equipped: { tileBack: 'jade' },
    });

    const merged = mergePassStates(local, remote);
    expect(merged.xp).toBe(120);
    expect(merged.handsPlayed).toBe(3);
    expect(merged.handsWon).toBe(1);
    expect(merged.equipped.tileBack).toBe('peranakan-teal');
    expect(merged.equipped.tableFelt).toBe('crimson-reunion');

    for (const item of COSMETIC_CATALOG) {
      const text = `${item.name} ${item.voiceText ?? ''}`.toLowerCase();
      expect(text).not.toMatch(/money|cash|gambl|bet|dollar|buy|paid/);
    }
  });
});
