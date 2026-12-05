export type TileBackId = 'jade' | 'peranakan-teal' | 'imperial-ruby';
export type TableFeltId = 'emerald' | 'crimson-reunion' | 'midnight-indigo';
export type LanternStyleId = 'cny-red' | 'imperial-gold' | 'jade-lotus';
export type AhMaLineId = 'warm-welcome' | 'ah-ma-huat' | 'ah-ma-champion';

export type CosmeticCategory = 'tileBack' | 'tableFelt' | 'lanternStyle' | 'ahMaLine';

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
  swatch: string;
  accent: string;
  voiceText?: string;
}

export interface PassTier {
  tier: number;
  title: string;
  xpRequired: number;
}

export interface PassState {
  xp: number;
  handsPlayed: number;
  handsWon: number;
  questionsAsked: number;
  equipped: EquippedCosmetics;
}

export type XpReason = 'finishHand' | 'winHand' | 'askAhMa';

export const XP_REWARDS: Record<XpReason, number> = {
  finishHand: 35,
  winHand: 65,
  askAhMa: 25,
};

export const PASS_TIERS: readonly PassTier[] = [
  { tier: 1, title: 'Block 88 Neighbour', xpRequired: 0 },
  { tier: 2, title: 'Kopi Regular', xpRequired: 50 },
  { tier: 3, title: 'Void Deck Regular', xpRequired: 100 },
  { tier: 4, title: 'Lantern Keeper', xpRequired: 160 },
  { tier: 5, title: 'Family Table Ace', xpRequired: 230 },
  { tier: 6, title: 'Block 88 Grandmaster', xpRequired: 320 },
] as const;

export const COSMETIC_CATALOG: readonly CosmeticItem[] = [
  // Tile backs
  {
    id: 'jade',
    category: 'tileBack',
    name: 'Classic Jade',
    tier: 1,
    swatch: '#137a52',
    accent: '#1e9c6b',
  },
  {
    id: 'peranakan-teal',
    category: 'tileBack',
    name: 'Peranakan Teal',
    tier: 2,
    swatch: '#156c78',
    accent: '#f5c242',
  },
  {
    id: 'imperial-ruby',
    category: 'tileBack',
    name: 'CNY Lacquer Ruby',
    tier: 5,
    swatch: '#9e1b2b',
    accent: '#ffd166',
  },

  // Table felts
  {
    id: 'emerald',
    category: 'tableFelt',
    name: 'Void Deck Emerald',
    tier: 1,
    swatch: '#156b49',
    accent: '#f5c242',
  },
  {
    id: 'crimson-reunion',
    category: 'tableFelt',
    name: 'Reunion Crimson',
    tier: 3,
    swatch: '#6b1622',
    accent: '#ffd866',
  },
  {
    id: 'midnight-indigo',
    category: 'tableFelt',
    name: 'Twilight Indigo',
    tier: 6,
    swatch: '#1d3557',
    accent: '#f5c242',
  },

  // Lantern styles
  {
    id: 'cny-red',
    category: 'lanternStyle',
    name: 'Classic Red Silk',
    tier: 1,
    swatch: '#e32626',
    accent: '#f5c242',
  },
  {
    id: 'imperial-gold',
    category: 'lanternStyle',
    name: 'Imperial Gold',
    tier: 4,
    swatch: '#e6a817',
    accent: '#d92626',
  },
  {
    id: 'jade-lotus',
    category: 'lanternStyle',
    name: 'Jade Blossom',
    tier: 6,
    swatch: '#1e8a64',
    accent: '#ffe082',
  },

  // Ah Ma voice lines (spoken on win or previewed in the Pass)
  {
    id: 'warm-welcome',
    category: 'ahMaLine',
    name: 'Gentle Ah Ma',
    tier: 1,
    swatch: '#b3202a',
    accent: '#f5c242',
    voiceText: 'Good job! Play slowly, enjoy your teh tarik, and have fun with the family.',
  },
  {
    id: 'ah-ma-huat',
    category: 'ahMaLine',
    name: 'Reunion Cheer',
    tier: 5,
    swatch: '#c83e2b',
    accent: '#ffd866',
    voiceText: 'Steady lah! Tonight you confirm can teach all your cousins at reunion dinner!',
  },
  {
    id: 'ah-ma-champion',
    category: 'ahMaLine',
    name: 'Proud Grandma',
    tier: 6,
    swatch: '#1a6b49',
    accent: '#ffe082',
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

export function isCosmeticUnlocked(xp: number, itemId: string): boolean {
  const item = COSMETIC_CATALOG.find((c) => c.id === itemId);
  if (!item) return false;
  const { current } = getTierInfo(xp);
  return current.tier >= item.tier;
}

export function getUnlockedCosmetics(xp: number): CosmeticItem[] {
  const { current } = getTierInfo(xp);
  return COSMETIC_CATALOG.filter((c) => c.tier <= current.tier);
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
}

export function awardXp(state: PassState, reason: XpReason): AwardXpResult {
  const xpAdded = XP_REWARDS[reason];
  const prevTier = getTierInfo(state.xp).current.tier;
  const nextXp = state.xp + xpAdded;
  const nextTier = getTierInfo(nextXp).current.tier;

  const nextState: PassState = {
    xp: nextXp,
    handsPlayed: state.handsPlayed + (reason === 'finishHand' ? 1 : 0),
    handsWon: state.handsWon + (reason === 'winHand' ? 1 : 0),
    questionsAsked: state.questionsAsked + (reason === 'askAhMa' ? 1 : 0),
    equipped: { ...state.equipped },
  };

  const newlyUnlocked =
    nextTier > prevTier
      ? COSMETIC_CATALOG.filter((c) => c.tier > prevTier && c.tier <= nextTier)
      : [];

  return {
    nextState,
    xpAdded,
    previousTier: prevTier,
    newTier: nextTier,
    newlyUnlocked,
  };
}

export function equipCosmetic(
  state: PassState,
  category: CosmeticCategory,
  itemId: string,
): PassState {
  const item = COSMETIC_CATALOG.find((c) => c.category === category && c.id === itemId);
  if (!item || !isCosmeticUnlocked(state.xp, item.id)) {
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

  const xp = typeof r.xp === 'number' && Number.isFinite(r.xp) ? Math.max(0, Math.floor(r.xp)) : 0;
  const handsPlayed =
    typeof r.handsPlayed === 'number' && Number.isFinite(r.handsPlayed) ? Math.max(0, Math.floor(r.handsPlayed)) : 0;
  const handsWon =
    typeof r.handsWon === 'number' && Number.isFinite(r.handsWon) ? Math.max(0, Math.floor(r.handsWon)) : 0;
  const questionsAsked =
    typeof r.questionsAsked === 'number' && Number.isFinite(r.questionsAsked)
      ? Math.max(0, Math.floor(r.questionsAsked))
      : 0;

  let state: PassState = {
    xp,
    handsPlayed,
    handsWon,
    questionsAsked,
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
  let merged: PassState = {
    xp: mergedXp,
    handsPlayed: Math.max(local.handsPlayed, remote.handsPlayed),
    handsWon: Math.max(local.handsWon, remote.handsWon),
    questionsAsked: Math.max(local.questionsAsked, remote.questionsAsked),
    equipped: { ...DEFAULT_EQUIPPED },
  };

  // Prefer remote equipped if unlocked, otherwise fall back to local equipped.
  for (const cat of ['tileBack', 'tableFelt', 'lanternStyle', 'ahMaLine'] as const) {
    const preferred = remote.equipped[cat] !== DEFAULT_EQUIPPED[cat] ? remote.equipped[cat] : local.equipped[cat];
    merged = equipCosmetic(merged, cat, preferred);
  }

  return merged;
}
