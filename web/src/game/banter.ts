import { GameEvent, tileName } from '../engine/index.js';
import { BotSeat } from '../voice/voice.js';
import { BotReactionPlan, SEAT_NAMES } from './voiceBridge.js';

export const DEFAULT_BANTER_COOLDOWN_MS = 40_000;
export const DEFAULT_BANTER_CHANCE = 0.24;

const BOT_SEATS: readonly BotSeat[] = [1, 2, 3];

function isBotSeat(seat: number): seat is BotSeat {
  return seat === 1 || seat === 2 || seat === 3;
}

const TEASE_FLAVOURS: Record<`${BotSeat}->${BotSeat}`, string> = {
  '1->2': 'Chatty auntie playfully teasing Uncle Lim for playing so cautiously',
  '1->3': 'Chatty auntie teasing cheeky nephew Ah Boy to focus on his tiles',
  '2->1': 'Gruff kopitiam uncle teasing Auntie Mei for talking non-stop at the table',
  '2->3': 'Gruff kopitiam uncle teasing Ah Boy for trying to act pro',
  '3->1': 'Cheeky teen cousin teasing Auntie Mei about her dramatic reactions',
  '3->2': 'Cheeky teen cousin teasing Uncle Lim for taking forever like at the kopitiam',
  '1->1': '',
  '2->2': '',
  '3->3': '',
};

export interface BanterOptions {
  cooldownMs?: number;
  chance?: number;
  rng?: () => number;
}

/**
 * Rare, strictly throttled bot-to-bot banter planner so bots occasionally tease
 * each other without burning Gemini quota.
 */
export class BotBanterScheduler {
  private readonly cooldownMs: number;
  private readonly chance: number;
  private readonly rng: () => number;
  private lastBanterAt: number | null = null;
  private turnCount = 0;

  constructor(options: BanterOptions = {}) {
    this.cooldownMs = options.cooldownMs ?? DEFAULT_BANTER_COOLDOWN_MS;
    this.chance = options.chance ?? DEFAULT_BANTER_CHANCE;
    this.rng = options.rng ?? Math.random;
  }

  resetHand(): void {
    this.turnCount = 0;
  }

  maybePlanTease(ev: GameEvent, now = Date.now()): BotReactionPlan | null {
    if (ev.type !== 'discard' && ev.type !== 'chow' && ev.type !== 'pung' && ev.type !== 'kong') {
      return null;
    }
    if (!isBotSeat(ev.seat)) {
      return null;
    }

    this.turnCount += 1;
    // Wait until a few plays into the hand before teasing starts.
    if (this.turnCount < 3) {
      return null;
    }

    if (this.lastBanterAt !== null && now - this.lastBanterAt < this.cooldownMs) {
      return null;
    }

    // Meld claims are slightly funnier to tease than plain discards.
    const effectiveChance = ev.type === 'discard' ? this.chance * 0.6 : this.chance;
    if (this.rng() >= effectiveChance) {
      return null;
    }

    const others = BOT_SEATS.filter((s) => s !== ev.seat);
    const teaser = others[Math.floor(this.rng() * others.length) % others.length];
    const targetName = SEAT_NAMES[ev.seat];
    const flavour = TEASE_FLAVOURS[`${teaser}->${ev.seat}`];
    const tileDesc =
      ev.tile ? tileName(ev.tile) : ev.tiles && ev.tiles.length > 0 ? tileName(ev.tiles[0]) : 'a tile';
    const actionDesc = ev.type === 'discard' ? `discarded ${tileDesc}` : `called ${ev.type.toUpperCase()} on ${tileDesc}`;

    this.lastBanterAt = now;
    return {
      seat: teaser,
      event: 'turn',
      detail: `${flavour}. ${targetName} just ${actionDesc}. Tease ${targetName} warmly in one short line.`,
    };
  }
}
