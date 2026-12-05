import { ClaimOptions, Tile, tileName } from '../engine/index.js';

export const HINTS_STORAGE_KEY = 'ttt-hints-enabled';
export const DEFAULT_HINT_COOLDOWN_MS = 15_000;

export type TeachingMomentKind = 'self_win' | 'claim_win' | 'self_kong' | 'claim_kong' | 'claim_pung' | 'claim_chow';

export interface TeachingHint {
  kind: TeachingMomentKind;
  text: string;
}

export interface SelfTurnOpportunity {
  canSelfWin: boolean;
  selfKongKeys: string[];
  lastDrawn?: Tile | null;
}

export interface ClaimOpportunity {
  options: ClaimOptions;
  discardTile: Tile;
}

function readHintsEnabled(storage?: Pick<Storage, 'getItem'>): boolean {
  try {
    const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (!target) return true;
    const raw = target.getItem(HINTS_STORAGE_KEY);
    if (raw === 'false' || raw === '0') return false;
    return true;
  } catch {
    return true;
  }
}

function writeHintsEnabled(enabled: boolean, storage?: Pick<Storage, 'setItem'>): void {
  try {
    const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (!target) return;
    target.setItem(HINTS_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage errors.
  }
}

function formatKeyName(key: string): string {
  const [suit, rankStr] = key.split('-');
  const rank = Number(rankStr);
  if (suit === 'dots' || suit === 'bamboo' || suit === 'chars' || suit === 'wind' || suit === 'dragon') {
    return tileName({ id: -1, suit, rank });
  }
  return key;
}

const WIN_HINTS = [
  (tile: string) => `Wah, ${tile} completes your hand! Tap Win right now to call Hu!`,
  (tile: string) => `Huat ah! ${tile} finishes your winning hand — tap Win!`,
];

const SELF_WIN_HINTS = [
  (tile?: string) =>
    tile
      ? `You drew ${tile} for a self-drawn Hu! Tap Win right now to celebrate!`
      : 'You have a winning hand! Tap Win right now for a self-drawn Hu!',
  () => 'Self-drawn Hu! Tap the Win button now to claim your victory!',
];

const PUNG_HINTS = [
  (tile: string) => `You already hold two ${tile} — tap Pung for a matching triplet, or Pass to stay concealed.`,
  (tile: string) => `Good chance for a Pung on ${tile}! Tap Pung to lock three of a kind, or Pass.`,
];

const CHOW_HINTS = [
  (tile: string, pair: string) => `Tap Chow to make a sequence with ${tile} and ${pair}, or Pass to keep your hand closed.`,
  (tile: string, pair: string) => `${tile} connects with your ${pair}! Tap Chow to form a run, or Pass.`,
];

const KONG_HINTS = [
  (tile: string) => `Four of a kind with ${tile}! Tap Kong to lock the set and draw a bonus replacement tile.`,
];

export class TeachingCoach {
  private _enabled: boolean;
  private readonly cooldownMs: number;
  private readonly storage?: Pick<Storage, 'getItem' | 'setItem'>;
  private lastHintAt: number | null = null;
  private lastMomentKey: string | null = null;
  private variantCounter = 0;

  constructor(opts: { cooldownMs?: number; storage?: Pick<Storage, 'getItem' | 'setItem'> } = {}) {
    this.cooldownMs = opts.cooldownMs ?? DEFAULT_HINT_COOLDOWN_MS;
    this.storage = opts.storage;
    this._enabled = readHintsEnabled(this.storage);
  }

  get enabled(): boolean {
    return this._enabled;
  }

  set enabled(value: boolean) {
    const next = Boolean(value);
    if (this._enabled === next) return;
    this._enabled = next;
    writeHintsEnabled(next, this.storage);
  }

  resetHand(): void {
    this.lastMomentKey = null;
  }

  evaluateSelfTurn(opp: SelfTurnOpportunity, now = Date.now(), momentId = ''): TeachingHint | null {
    if (!this._enabled) return null;

    if (opp.canSelfWin) {
      return this.emit(
        'self_win',
        `self_win:${momentId}`,
        SELF_WIN_HINTS[this.variantCounter % SELF_WIN_HINTS.length](opp.lastDrawn ? tileName(opp.lastDrawn) : undefined),
        now,
        true,
      );
    }

    if (opp.selfKongKeys.length > 0) {
      const label = formatKeyName(opp.selfKongKeys[0]);
      return this.emit('self_kong', `self_kong:${opp.selfKongKeys[0]}:${momentId}`, KONG_HINTS[0](label), now, false);
    }

    return null;
  }

  evaluateClaim(opp: ClaimOpportunity, now = Date.now(), momentId = ''): TeachingHint | null {
    if (!this._enabled) return null;

    const tileLabel = tileName(opp.discardTile);
    const keyBase = `${opp.discardTile.id}:${momentId}`;

    if (opp.options.win) {
      const text = WIN_HINTS[this.variantCounter % WIN_HINTS.length](tileLabel);
      return this.emit('claim_win', `claim_win:${keyBase}`, text, now, true);
    }

    if (opp.options.kong) {
      return this.emit('claim_kong', `claim_kong:${keyBase}`, KONG_HINTS[0](tileLabel), now, false);
    }

    if (opp.options.pung) {
      const text = PUNG_HINTS[this.variantCounter % PUNG_HINTS.length](tileLabel);
      return this.emit('claim_pung', `claim_pung:${keyBase}`, text, now, false);
    }

    if (opp.options.chows.length > 0) {
      const first = opp.options.chows[0];
      const pair = `${tileName(first[0])} and ${tileName(first[1])}`;
      const text = CHOW_HINTS[this.variantCounter % CHOW_HINTS.length](tileLabel, pair);
      return this.emit('claim_chow', `claim_chow:${keyBase}`, text, now, false);
    }

    return null;
  }

  private emit(
    kind: TeachingMomentKind,
    momentKey: string,
    text: string,
    now: number,
    bypassCooldown: boolean,
  ): TeachingHint | null {
    if (this.lastMomentKey === momentKey) {
      return null;
    }

    if (!bypassCooldown && this.lastHintAt !== null && now - this.lastHintAt < this.cooldownMs) {
      return null;
    }

    this.lastHintAt = now;
    this.lastMomentKey = momentKey;
    this.variantCounter += 1;
    return { kind, text };
  }
}
