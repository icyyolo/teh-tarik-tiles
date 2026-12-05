import { describe, it, expect } from 'vitest';
import {
  COSMETIC_CATALOG,
  PASS_MISSIONS,
  PASS_TIERS,
  awardXp,
  claimAllPending,
  claimMission,
  claimTier,
  createDefaultPassState,
  equipCosmetic,
  getClaimableMissions,
  getClaimableTiers,
  getPendingNotificationCount,
  getTierInfo,
  isCosmeticUnlocked,
  mergePassStates,
  sanitizePassState,
} from './battlePass.js';

describe('TFT / Battlegrounds style CNY Family Pass', () => {
  it('starts at Tier 1 with starter cosmetics claimed and higher tiers locked', () => {
    const state = createDefaultPassState();
    expect(PASS_TIERS).toHaveLength(8);
    expect(getTierInfo(state.xp).current.tier).toBe(1);
    expect(isCosmeticUnlocked(state.xp, 'jade', state.claimedTiers)).toBe(true);
    expect(isCosmeticUnlocked(state.xp, 'peranakan-teal', state.claimedTiers)).toBe(false);
    expect(getPendingNotificationCount(state)).toBe(0);
  });

  it('tracks missions, requires explicit claim for unlocked tiers, and funnels mission XP into the pass', () => {
    let state = createDefaultPassState();

    // Ask Ah Ma (+25 XP) completes the 'ask-ah-ma-1' mission (+60 XP ready to claim!)
    const r1 = awardXp(state, 'askAhMa');
    expect(r1.xpAdded).toBe(25);
    expect(r1.newlyCompletedMissions.map((m) => m.id)).toContain('ask-ah-ma-1');
    state = r1.nextState;
    expect(getClaimableMissions(state).map((m) => m.id)).toContain('ask-ah-ma-1');
    expect(getPendingNotificationCount(state)).toBe(1);

    // Claiming the mission adds +60 XP -> 85 XP -> unlocks Tier 2 (40 XP), pending explicit claim!
    const mClaim = claimMission(state, 'ask-ah-ma-1')!;
    expect(mClaim.xpAdded).toBe(60);
    expect(mClaim.newTier).toBe(2);
    state = mClaim.nextState;
    expect(getClaimableTiers(state).map((t) => t.tier)).toEqual([2]);

    // Cannot equip Peranakan Teal until Tier 2 is claimed
    expect(isCosmeticUnlocked(state.xp, 'peranakan-teal', state.claimedTiers)).toBe(false);
    expect(equipCosmetic(state, 'tileBack', 'peranakan-teal').equipped.tileBack).toBe('jade');

    // Claim Tier 2 -> now Peranakan Teal can be equipped!
    const tClaim = claimTier(state, 2)!;
    state = tClaim.nextState;
    expect(isCosmeticUnlocked(state.xp, 'peranakan-teal', state.claimedTiers)).toBe(true);
    state = equipCosmetic(state, 'tileBack', 'peranakan-teal');
    expect(state.equipped.tileBack).toBe('peranakan-teal');
    expect(getPendingNotificationCount(state)).toBe(0);
  });

  it('supports Claim All across multiple completed missions and newly unlocked tiers', () => {
    let state = createDefaultPassState();
    state = awardXp(state, 'callMeld').nextState; // completes call-meld-1 (+75 XP)
    state = awardXp(state, 'finishHand').nextState;
    state = awardXp(state, 'winHand').nextState; // completes win-hand-1 (+120 XP)

    const sweep = claimAllPending(state);
    expect(sweep.missionsClaimed).toBe(2);
    expect(sweep.xpAdded).toBe(195);
    expect(sweep.tiersClaimed).toBeGreaterThanOrEqual(3);
    expect(getPendingNotificationCount(sweep.nextState)).toBe(0);
  });

  it('merges guest and cloud states safely and keeps all copy 100% free & family-friendly', () => {
    const local = sanitizePassState({
      xp: 120,
      handsPlayed: 2,
      handsWon: 1,
      questionsAsked: 2,
      meldsCalled: 1,
      claimedTiers: [1, 2, 3],
      claimedMissions: ['ask-ah-ma-1'],
      equipped: { tileBack: 'peranakan-teal', tableFelt: 'crimson-reunion' },
    });
    const remote = sanitizePassState({
      xp: 80,
      handsPlayed: 3,
      handsWon: 0,
      questionsAsked: 1,
      claimedTiers: [1, 2],
      equipped: { tileBack: 'jade' },
    });

    const merged = mergePassStates(local, remote);
    expect(merged.xp).toBe(120);
    expect(merged.handsPlayed).toBe(3);
    expect(merged.meldsCalled).toBe(1);
    expect(merged.claimedTiers).toEqual([1, 2, 3]);
    expect(merged.equipped.tileBack).toBe('peranakan-teal');
    expect(merged.equipped.tableFelt).toBe('crimson-reunion');

    for (const item of COSMETIC_CATALOG) {
      const text = `${item.name} ${item.description} ${item.voiceText ?? ''}`.toLowerCase();
      expect(text).not.toMatch(/money|cash|gambl|bet|dollar|buy|paid|premium|usd|sgd/);
    }
    for (const m of PASS_MISSIONS) {
      expect(`${m.title} ${m.description}`.toLowerCase()).not.toMatch(/money|cash|gambl|bet|dollar|buy|paid/);
    }
  });
});
