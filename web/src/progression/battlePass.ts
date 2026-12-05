export type TileBackId = 'jade' | 'peranakan-teal' | 'imperial-ruby';
export type TableFeltId = 'emerald' | 'crimson-reunion' | 'midnight-indigo';
export type LanternStyleId = 'cny-red' | 'imperial-gold' | 'jade-lotus';
export type AhMaLineId = 'warm-welcome' | 'ah-ma-huat' | 'ah-ma-champion';

export type CosmeticCategory = 'tileBack' | 'tableFelt' | 'lanternStyle' | 'ahMaLine';
export type CosmeticRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface EquippedCosmetics {
  tileBack: TileBackId;
  tableFelt: TableFeltId;
  lanternStyle: LanternStyleId;
  ahMaLine: AhMaLineId;
}

export interface CosmeticItem {
  id: string;
  category: CosmeticCategory;
  name: string;
  tier: number;
  rarity: CosmeticRarity;
  swatch: string;
  accent: string;
  description: string;
  voiceText?: string;
}

export interface PassTier {
  tier: number;
  title: string;
  xpRequired: number;
  rarity: CosmeticRarity;
  rewardSummary: string;
}

export type MissionMetric = 'questionsAsked' | 'meldsCalled' | 'handsPlayed' | 'handsWon';

export interface PassMission {
  id: string;
  title: string;
  description: string;
  category: 'Daily' | 'Reunion';
  metric: MissionMetric;
  target: number;
  xpReward: number;
}

export interface PassState {
  xp: number;
  handsPlayed: number;
  handsWon: number;
  questionsAsked: number;
  meldsCalled: number;
  claimedTiers: number[];
  claimedMissions: string[];
  equipped: EquippedCosmetics;
}

export type XpReason = 'finishHand' | 'winHand' | 'askAhMa' | 'callMeld';

export const XP_REWARDS: Record<XpReason, number> = {
  finishHand: 35,
  winHand: 65,
  askAhMa: 25,
  callMeld: 15,
};

export const PASS_SEASON = {
  number: 1,
  name: 'Year of the Horse — Block 88 Reunion Pass',
  subtitle: '100% Free Family Track · Play hands & learn with Ah Ma to unlock cosmetics',
} as const;

export const PASS_TIERS: readonly PassTier[] = [
  { tier: 1, title: 'Block 88 Neighbour', xpRequired: 0, rarity: 'common', rewardSummary: 'Classic Jade & Emerald Set' },
  { tier: 2, title: 'Kopi Regular', xpRequired: 40, rarity: 'rare', rewardSummary: 'Peranakan Teal Tiles' },
  { tier: 3, title: 'Void Deck Regular', xpRequired: 90, rarity: 'rare', rewardSummary: 'Reunion Crimson Felt' },
  { tier: 4, title: 'Lantern Keeper', xpRequired: 150, rarity: 'epic', rewardSummary: 'Imperial Gold Lanterns' },
  { tier: 5, title: 'Family Table Ace', xpRequired: 220, rarity: 'epic', rewardSummary: 'CNY Lacquer Ruby Tiles' },
  { tier: 6, title: "Ah Ma's Favourite", xpRequired: 300, rarity: 'epic', rewardSummary: 'Ah Ma: Reunion Cheer' },
  { tier: 7, title: 'Twilight Strategist', xpRequired: 390, rarity: 'epic', rewardSummary: 'Indigo Felt + Jade Lanterns' },
  { tier: 8, title: 'Block 88 Grandmaster', xpRequired: 500, rarity: 'legendary', rewardSummary: 'Ah Ma: Proud Grandma' },
] as const;

export const PASS_MISSIONS: readonly PassMission[] = [
  {
    id: 'ask-ah-ma-1',
    title: 'Voice Apprentice',
    description: 'Ask Ah Ma a question by voice or text',
    category: 'Daily',
    metric: 'questionsAsked',
    target: 1,
    xpReward: 60,
  },
  {
    id: 'call-meld-1',
    title: 'Sharp Eyes',
    description: 'Call Chow, Pung, or Kong at the table',
    category: 'Daily',
    metric: 'meldsCalled',
    target: 1,
    xpReward: 75,
  },
  {
    id: 'play-hands-2',
    title: 'Void Deck Regular',
    description: 'Finish 2 hands with the family',
    category: 'Daily',
    metric: 'handsPlayed',
    target: 2,
    xpReward: 90,
  },
  {
    id: 'win-hand-1',
    title: 'First Huat Ah!',
    description: 'Win a hand at Block 88',
    category: 'Reunion',
    metric: 'handsWon',
    target: 1,
    xpReward: 120,
  },
  {
    id: 'ask-ah-ma-3',
    title: 'Curious Grandchild',
    description: 'Ask Ah Ma 3 questions to master the rules',
    category: 'Reunion',
    metric: 'questionsAsked',
    target: 3,
    xpReward: 100,
  },
] as const;

export const COSMETIC_CATALOG: readonly CosmeticItem[] = [
  // Tile backs
  {
    id: 'jade',
    category: 'tileBack',
    name: 'Classic Jade',
    tier: 1,
    rarity: 'common',
    swatch: '#137a52',
    accent: '#2dc288',
    description: 'Traditional Singapore jade-green acrylic back.',
  },
  {
    id: 'peranakan-teal',
    category: 'tileBack',
    name: 'Peranakan Teal',
    tier: 2,
    rarity: 'rare',
    swatch: '#146975',
    accent: '#f5c242',
    description: 'Heritage Katong teal with golden diamond inlay.',
  },
  {
    id: 'imperial-ruby',
    category: 'tileBack',
    name: 'CNY Lacquer Ruby',
    tier: 5,
    rarity: 'epic',
    swatch: '#9e1b2b',
    accent: '#ffd166',
    description: 'Glossy crimson lacquer trimmed in imperial gold.',
  },

  // Table felts
  {
    id: 'emerald',
    category: 'tableFelt',
    name: 'Void Deck Emerald',
    tier: 1,
    rarity: 'common',
    swatch: '#156b49',
    accent: '#f5c242',
    description: 'Classic Block 88 woven emerald folding-table felt.',
  },
  {
    id: 'crimson-reunion',
    category: 'tableFelt',
    name: 'Reunion Crimson',
    tier: 3,
    rarity: 'rare',
    swatch: '#6b1622',
    accent: '#ffd866',
    description: 'Festive deep-crimson reunion dinner table baize.',
  },
  {
    id: 'midnight-indigo',
    category: 'tableFelt',
    name: 'Twilight Indigo',
    tier: 7,
    rarity: 'epic',
    swatch: '#1d3557',
    accent: '#f5c242',
    description: 'Evening Singapore skyline indigo baize with gold compass.',
  },

  // Lantern styles
  {
    id: 'cny-red',
    category: 'lanternStyle',
    name: 'Classic Red Silk',
    tier: 1,
    rarity: 'common',
    swatch: '#e32626',
    accent: '#f5c242',
    description: 'Warm glowing red CNY silk lanterns.',
  },
  {
    id: 'imperial-gold',
    category: 'lanternStyle',
    name: 'Imperial Gold',
    tier: 4,
    rarity: 'epic',
    swatch: '#e6a817',
    accent: '#d92626',
    description: 'Radiant amber-gold lanterns with crimson tassels.',
  },
  {
    id: 'jade-lotus',
    category: 'lanternStyle',
    name: 'Jade Blossom',
    tier: 7,
    rarity: 'epic',
    swatch: '#1e8a64',
    accent: '#ffe082',
    description: 'Luminous jade lanterns casting a tranquil emerald glow.',
  },

  // Ah Ma voice lines
  {
    id: 'warm-welcome',
    category: 'ahMaLine',
    name: 'Gentle Ah Ma',
    tier: 1,
    rarity: 'common',
    swatch: '#b3202a',
    accent: '#f5c242',
    description: "Ah Ma's warm starter encouragement on victory.",
    voiceText: 'Good job! Play slowly, enjoy your teh tarik, and have fun with the family.',
  },
  {
    id: 'ah-ma-huat',
    category: 'ahMaLine',
    name: 'Reunion Cheer',
    tier: 6,
    rarity: 'epic',
    swatch: '#c83e2b',
    accent: '#ffd866',
    description: 'Lively Singlish cheer for your reunion dinner debut.',
    voiceText: 'Steady lah! Tonight you confirm can teach all your cousins at reunion dinner!',
  },
  {
    id: 'ah-ma-champion',
    category: 'ahMaLine',
    name: 'Proud Grandma',
    tier: 8,
    rarity: 'legendary',
    swatch: '#e6a817',
    accent: '#fff3c4',
    description: 'Legendary Grandmaster voice celebration from Ah Ma.',
    voiceText: 'Wah, Ah Ma is so proud of you! Next Chinese New Year you are our Block 88 champion!',
  },
] as const;

export const DEFAULT_EQUIPPED: EquippedCosmetics = {
  tileBack: 'jade',
  tableFelt: 'emerald',
  lanternStyle: 'cny-red',
  ahMaLine: 'warm-welcome',
};

export function createDefaultPassState(): PassState {
  return {
    xp: 0,
    handsPlayed: 0,
    handsWon: 0,
    questionsAsked: 0,
    meldsCalled: 0,
    claimedTiers: [1],
    claimedMissions: [],
    equipped: { ...DEFAULT_EQUIPPED },
  };
}

export function getTierInfo(xp: number): {
  current: PassTier;
  next: PassTier | null;
  progressFraction: number;
} {
  const safeXp = Math.max(0, Math.floor(xp));
  let current = PASS_TIERS[0];
  let next: PassTier | null = null;

  for (let i = 0; i < PASS_TIERS.length; i++) {
    if (safeXp >= PASS_TIERS[i].xpRequired) {
      current = PASS_TIERS[i];
      next = PASS_TIERS[i + 1] ?? null;
    }
  }

  if (!next) {
    return { current, next: null, progressFraction: 1 };
  }

  const span = Math.max(1, next.xpRequired - current.xpRequired);
  const progressFraction = Math.min(1, Math.max(0, (safeXp - current.xpRequired) / span));
  return { current, next, progressFraction };
}

export function getTierCosmetics(tier: number): CosmeticItem[] {
  return COSMETIC_CATALOG.filter((c) => c.tier === tier);
}

/** True when player has earned enough XP for a tier AND (if state passed) claimed it. */
export function isCosmeticUnlocked(xp: number, itemId: string, claimedTiers?: readonly number[]): boolean {
  const item = COSMETIC_CATALOG.find((c) => c.id === itemId);
  if (!item) return false;
  const { current } = getTierInfo(xp);
  if (current.tier < item.tier) return false;
  if (claimedTiers && item.tier > 1) {
    return claimedTiers.includes(item.tier);
  }
  return true;
}

export function getUnlockedCosmetics(xp: number, claimedTiers?: readonly number[]): CosmeticItem[] {
  return COSMETIC_CATALOG.filter((c) => isCosmeticUnlocked(xp, c.id, claimedTiers));
}

export function getClaimableTiers(state: PassState): PassTier[] {
  const { current } = getTierInfo(state.xp);
  return PASS_TIERS.filter((t) => t.tier <= current.tier && !state.claimedTiers.includes(t.tier));
}

export function getMissionProgress(state: PassState, mission: PassMission): {
  current: number;
  target: number;
  completed: boolean;
  claimed: boolean;
  claimable: boolean;
} {
  const raw = state[mission.metric];
  const current = Math.min(mission.target, Math.max(0, raw));
  const completed = raw >= mission.target;
  const claimed = state.claimedMissions.includes(mission.id);
  return {
    current,
    target: mission.target,
    completed,
    claimed,
    claimable: completed && !claimed,
  };
}

export function getClaimableMissions(state: PassState): PassMission[] {
  return PASS_MISSIONS.filter((m) => getMissionProgress(state, m).claimable);
}

/** Total notification badge count (unclaimed tiers + completed unclaimed missions). */
export function getPendingNotificationCount(state: PassState): number {
  return getClaimableTiers(state).length + getClaimableMissions(state).length;
}

export function getAhMaVoiceLine(lineId: AhMaLineId): string {
  const found = COSMETIC_CATALOG.find((c) => c.category === 'ahMaLine' && c.id === lineId);
  return found?.voiceText ?? COSMETIC_CATALOG.find((c) => c.id === 'warm-welcome')!.voiceText!;
}

export interface AwardXpResult {
  nextState: PassState;
  xpAdded: number;
  previousTier: number;
  newTier: number;
  newlyUnlocked: CosmeticItem[];
  newlyCompletedMissions: PassMission[];
}

export function awardXp(state: PassState, reason: XpReason): AwardXpResult {
  const xpAdded = XP_REWARDS[reason];
  const prevTier = getTierInfo(state.xp).current.tier;
  const prevCompletedIds = new Set(
    PASS_MISSIONS.filter((m) => getMissionProgress(state, m).completed).map((m) => m.id),
  );

  const nextXp = state.xp + xpAdded;
  const nextTier = getTierInfo(nextXp).current.tier;

  const nextState: PassState = {
    xp: nextXp,
    handsPlayed: state.handsPlayed + (reason === 'finishHand' ? 1 : 0),
    handsWon: state.handsWon + (reason === 'winHand' ? 1 : 0),
    questionsAsked: state.questionsAsked + (reason === 'askAhMa' ? 1 : 0),
    meldsCalled: state.meldsCalled + (reason === 'callMeld' ? 1 : 0),
    claimedTiers: [...state.claimedTiers],
    claimedMissions: [...state.claimedMissions],
    equipped: { ...state.equipped },
  };

  const newlyUnlocked =
    nextTier > prevTier
      ? COSMETIC_CATALOG.filter((c) => c.tier > prevTier && c.tier <= nextTier)
      : [];

  const newlyCompletedMissions = PASS_MISSIONS.filter(
    (m) => !prevCompletedIds.has(m.id) && getMissionProgress(nextState, m).completed,
  );

  return {
    nextState,
    xpAdded,
    previousTier: prevTier,
    newTier: nextTier,
    newlyUnlocked,
    newlyCompletedMissions,
  };
}

/** Explicitly claim an unlocked milestone tier (TFT / Battlegrounds click-to-claim UX). */
export function claimTier(state: PassState, tier: number): { nextState: PassState; items: CosmeticItem[] } | null {
  const { current } = getTierInfo(state.xp);
  if (tier < 1 || tier > current.tier) return null;
  if (state.claimedTiers.includes(tier)) return null;

  const nextState: PassState = {
    ...state,
    claimedTiers: [...state.claimedTiers, tier].sort((a, b) => a - b),
    claimedMissions: [...state.claimedMissions],
    equipped: { ...state.equipped },
  };
  return { nextState, items: getTierCosmetics(tier) };
}

/** Claim a completed mission and funnel its XP directly into the Pass track! */
export function claimMission(state: PassState, missionId: string): AwardXpResult | null {
  const mission = PASS_MISSIONS.find((m) => m.id === missionId);
  if (!mission) return null;
  const prog = getMissionProgress(state, mission);
  if (!prog.claimable) return null;

  const prevTier = getTierInfo(state.xp).current.tier;
  const nextXp = state.xp + mission.xpReward;
  const nextTier = getTierInfo(nextXp).current.tier;

  const nextState: PassState = {
    ...state,
    xp: nextXp,
    claimedTiers: [...state.claimedTiers],
    claimedMissions: [...state.claimedMissions, mission.id],
    equipped: { ...state.equipped },
  };

  const newlyUnlocked =
    nextTier > prevTier
      ? COSMETIC_CATALOG.filter((c) => c.tier > prevTier && c.tier <= nextTier)
      : [];

  return {
    nextState,
    xpAdded: mission.xpReward,
    previousTier: prevTier,
    newTier: nextTier,
    newlyUnlocked,
    newlyCompletedMissions: [],
  };
}

/** Claim all completed missions and unlocked tiers in one satisfying sweep. */
export function claimAllPending(state: PassState): {
  nextState: PassState;
  missionsClaimed: number;
  tiersClaimed: number;
  xpAdded: number;
} {
  let cur = state;
  let missionsClaimed = 0;
  let xpAdded = 0;

  for (const m of getClaimableMissions(cur)) {
    const res = claimMission(cur, m.id);
    if (res) {
      cur = res.nextState;
      missionsClaimed += 1;
      xpAdded += res.xpAdded;
    }
  }

  let tiersClaimed = 0;
  for (const t of getClaimableTiers(cur)) {
    const res = claimTier(cur, t.tier);
    if (res) {
      cur = res.nextState;
      tiersClaimed += 1;
    }
  }

  return { nextState: cur, missionsClaimed, tiersClaimed, xpAdded };
}

export function equipCosmetic(
  state: PassState,
  category: CosmeticCategory,
  itemId: string,
): PassState {
  const item = COSMETIC_CATALOG.find((c) => c.category === category && c.id === itemId);
  if (!item || !isCosmeticUnlocked(state.xp, item.id, state.claimedTiers)) {
    return state;
  }

  return {
    ...state,
    equipped: {
      ...state.equipped,
      [category]: item.id,
    } as EquippedCosmetics,
  };
}

export function sanitizePassState(raw: unknown): PassState {
  const base = createDefaultPassState();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;

  const nonNegInt = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;

  const xp = nonNegInt(r.xp);
  const handsPlayed = nonNegInt(r.handsPlayed);
  const handsWon = nonNegInt(r.handsWon);
  const questionsAsked = nonNegInt(r.questionsAsked);
  const meldsCalled = nonNegInt(r.meldsCalled);

  const maxReachedTier = getTierInfo(xp).current.tier;
  const claimedSet = new Set<number>([1]);
  if (Array.isArray(r.claimedTiers)) {
    for (const t of r.claimedTiers) {
      if (typeof t === 'number' && Number.isInteger(t) && t >= 1 && t <= maxReachedTier) {
        claimedSet.add(t);
      }
    }
  } else if (xp > 0) {
    // Migrate older saves seamlessly so previously unlocked tiers stay claimed.
    for (let t = 1; t <= maxReachedTier; t++) claimedSet.add(t);
  }

  const validMissionIds = new Set(PASS_MISSIONS.map((m) => m.id));
  const claimedMissions: string[] = [];
  if (Array.isArray(r.claimedMissions)) {
    for (const id of r.claimedMissions) {
      if (typeof id === 'string' && validMissionIds.has(id) && !claimedMissions.includes(id)) {
        claimedMissions.push(id);
      }
    }
  }

  let state: PassState = {
    xp,
    handsPlayed,
    handsWon,
    questionsAsked,
    meldsCalled,
    claimedTiers: Array.from(claimedSet).sort((a, b) => a - b),
    claimedMissions,
    equipped: { ...DEFAULT_EQUIPPED },
  };

  if (r.equipped && typeof r.equipped === 'object') {
    const eq = r.equipped as Record<string, unknown>;
    for (const cat of ['tileBack', 'tableFelt', 'lanternStyle', 'ahMaLine'] as const) {
      if (typeof eq[cat] === 'string') {
        state = equipCosmetic(state, cat, eq[cat] as string);
      }
    }
  }

  return state;
}

export function mergePassStates(local: PassState, remote: PassState): PassState {
  const mergedXp = Math.max(local.xp, remote.xp);
  const claimedTiers = Array.from(new Set([1, ...local.claimedTiers, ...remote.claimedTiers])).sort((a, b) => a - b);
  const claimedMissions = Array.from(new Set([...local.claimedMissions, ...remote.claimedMissions]));

  let merged: PassState = {
    xp: mergedXp,
    handsPlayed: Math.max(local.handsPlayed, remote.handsPlayed),
    handsWon: Math.max(local.handsWon, remote.handsWon),
    questionsAsked: Math.max(local.questionsAsked, remote.questionsAsked),
    meldsCalled: Math.max(local.meldsCalled, remote.meldsCalled),
    claimedTiers,
    claimedMissions,
    equipped: { ...DEFAULT_EQUIPPED },
  };

  for (const cat of ['tileBack', 'tableFelt', 'lanternStyle', 'ahMaLine'] as const) {
    const preferred = remote.equipped[cat] !== DEFAULT_EQUIPPED[cat] ? remote.equipped[cat] : local.equipped[cat];
    merged = equipCosmetic(merged, cat, preferred);
  }

  return merged;
}
