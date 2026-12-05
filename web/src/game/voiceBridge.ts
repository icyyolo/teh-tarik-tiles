import { GameEvent, MahjongGame, tileName } from '../engine/index.js';
import { BotSeat, ReactEvent, summarizeState } from '../voice/voice.js';

export const SEAT_NAMES = ['You', 'Auntie Mei', 'Uncle Lim', 'Ah Boy'] as const;
export const WIND_NAMES = ['East', 'South', 'West', 'North'] as const;

export interface BotReactionPlan {
  seat: BotSeat;
  event: ReactEvent;
  detail: string;
}

function isBotSeat(seat: number): seat is BotSeat {
  return seat === 1 || seat === 2 || seat === 3;
}

/** Rotate starter bot seat across hands so all three bots greet players. */
export function pickStarterBot(handNumber: number): BotSeat {
  const idx = Math.abs(Math.floor(handNumber)) % 3;
  return (idx + 1) as BotSeat;
}

/** Build a concise natural-language summary of the local player's table state for Ah Ma. */
export function buildCoachStateSummary(game: MahjongGame, viewerSeat = 0): string {
  const human = game.players[viewerSeat] ?? game.players[0];
  const myHand = human.hand.map(tileName);

  // Gather discards chronologically from events when available, else concatenate seats.
  const eventDiscards: string[] = [];
  for (const ev of game.events) {
    if (ev.type === 'discard' && ev.tile) {
      eventDiscards.push(tileName(ev.tile));
    }
  }
  const discards =
    eventDiscards.length > 0
      ? eventDiscards
      : game.players.flatMap((p) => p.discards.map(tileName));

  const prevailing = WIND_NAMES[game.prevailingWind] ?? 'East';
  const seatWind = WIND_NAMES[human.seatWind] ?? 'East';
  const wind = prevailing === seatWind ? `${prevailing} (seat ${seatWind})` : `${prevailing} (your seat ${seatWind})`;

  const base = summarizeState({
    myHand,
    discards,
    wind,
    tilesLeft: game.tilesLeft(),
  });

  const extras: string[] = [];
  if (human.melds.length > 0) {
    const meldList = human.melds
      .map((m) => `${m.type} (${m.tiles.map(tileName).join(', ')})`)
      .join('; ');
    extras.push(`My melds: ${meldList}.`);
  }
  if (human.bonus.length > 0) {
    extras.push(`My bonus tiles: ${human.bonus.map(tileName).join(', ')}.`);
  }
  if (game.phase === 'claim' && game.lastDiscard) {
    extras.push(
      `Latest discard to claim: ${tileName(game.lastDiscard.tile)} from ${SEAT_NAMES[game.lastDiscard.from] ?? 'Player'}.`,
    );
  }

  return extras.length > 0 ? `${base} ${extras.join(' ')}` : base;
}

/** Map an engine event to a bot voice reaction request, if any bot should speak. */
export function planBotReaction(
  ev: GameEvent,
  game: MahjongGame,
  handNumber = 0,
  botSeats?: ReadonlySet<number>,
): BotReactionPlan | null {
  const isActiveBot = (seat: number): seat is BotSeat =>
    isBotSeat(seat) && (!botSeats || botSeats.has(seat));
  const pickAnyActiveBot = (seedIdx: number): BotSeat | null => {
    const candidates = ([1, 2, 3] as const).filter((s) => isActiveBot(s));
    if (candidates.length === 0) return null;
    return candidates[Math.abs(Math.floor(seedIdx)) % candidates.length];
  };

  if (ev.type === 'deal') {
    const seat = botSeats ? pickAnyActiveBot(handNumber) : pickStarterBot(handNumber);
    if (!seat) return null;
    const wind = WIND_NAMES[game.prevailingWind] ?? 'East';
    return {
      seat,
      event: 'handStart',
      detail: `New CNY hand starting, ${wind} wind`,
    };
  }

  if (ev.type === 'discard' && isActiveBot(ev.seat) && ev.tile) {
    return {
      seat: ev.seat,
      event: 'discard',
      detail: `discarded ${tileName(ev.tile)}`,
    };
  }

  if (ev.type === 'chow' || ev.type === 'pung' || ev.type === 'kong') {
    const actionLabel = ev.type.toUpperCase();
    const tileDesc = ev.tiles && ev.tiles.length > 0 ? tileName(ev.tiles[0]) : ev.tile ? tileName(ev.tile) : 'tiles';
    if (isActiveBot(ev.seat)) {
      return {
        seat: ev.seat,
        event: 'claim',
        detail: `claimed ${actionLabel} with ${tileDesc}`,
      };
    }
    const reactor =
      game.lastDiscard && isActiveBot(game.lastDiscard.from)
        ? game.lastDiscard.from
        : pickAnyActiveBot(0);
    if (!reactor) return null;
    return {
      seat: reactor,
      event: 'claim',
      detail: `the player just called ${actionLabel} on ${tileDesc}`,
    };
  }

  if (ev.type === 'win') {
    const tai = game.result?.tai ?? 0;
    const how = game.result?.selfDrawn ? 'self-drawn' : 'on a discard';
    if (isActiveBot(ev.seat)) {
      return {
        seat: ev.seat,
        event: 'win',
        detail: `won the hand (${tai} tai, ${how})`,
      };
    }
    const dealtBy = game.result?.from;
    const reactor =
      dealtBy !== null && dealtBy !== undefined && isActiveBot(dealtBy)
        ? dealtBy
        : pickAnyActiveBot(0);
    if (!reactor) return null;
    return {
      seat: reactor,
      event: 'win',
      detail: `the player won the hand with ${tai} tai (${how})`,
    };
  }

  if (ev.type === 'drawgame') {
    const seat = botSeats ? pickAnyActiveBot(handNumber + 1) : pickStarterBot(handNumber + 1);
    if (!seat) return null;
    return {
      seat,
      event: 'draw',
      detail: 'wall ran out, draw game',
    };
  }

  return null;
}
