import { Claim, MahjongGame, botChooseClaim } from '../engine/index.js';

export type SeatIndex = 0 | 1 | 2 | 3;

export interface RoomSeat {
  seat: SeatIndex;
  uid: string | null;
  name: string;
  isBot: boolean;
}

export type RoomAction =
  | { type: 'discard'; seat: SeatIndex; tileId: number }
  | { type: 'selfWin'; seat: SeatIndex }
  | { type: 'selfKong'; seat: SeatIndex; key: string }
  | { type: 'resolveClaims'; claims: Record<number, Claim> };

export interface RoomDoc {
  code: string;
  hostUid: string;
  status: 'lobby' | 'playing' | 'ended';
  seed: number;
  handNumber: number;
  seats: RoomSeat[];
  actions: RoomAction[];
  pendingClaims: Record<string, Claim>;
  createdAt: number;
  updatedAt: number;
}

export const DEFAULT_BOT_NAMES: Record<SeatIndex, string> = {
  0: 'Player 1',
  1: 'Auntie Mei',
  2: 'Uncle Lim',
  3: 'Ah Boy',
};

// Unambiguous uppercase letters (omit I and O so 4-letter codes are easy to read aloud).
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(rng() * CODE_ALPHABET.length) % CODE_ALPHABET.length;
    code += CODE_ALPHABET[idx];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 4);
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-Z]{4}$/.test(code);
}

export function createInitialSeats(hostUid: string, hostName: string): RoomSeat[] {
  return [
    { seat: 0, uid: hostUid, name: hostName.trim() || 'Host', isBot: false },
    { seat: 1, uid: null, name: DEFAULT_BOT_NAMES[1], isBot: true },
    { seat: 2, uid: null, name: DEFAULT_BOT_NAMES[2], isBot: true },
    { seat: 3, uid: null, name: DEFAULT_BOT_NAMES[3], isBot: true },
  ];
}

export function createRoomDoc(
  code: string,
  hostUid: string,
  hostName: string,
  seed: number = Date.now(),
  now: number = Date.now(),
): RoomDoc {
  return {
    code,
    hostUid,
    status: 'lobby',
    seed,
    handNumber: 0,
    seats: createInitialSeats(hostUid, hostName),
    actions: [],
    pendingClaims: {},
    createdAt: now,
    updatedAt: now,
  };
}

/** Assign a joining player to their existing seat or the first available bot seat. */
export function assignSeatForPlayer(
  seats: RoomSeat[],
  uid: string,
  name: string,
): { seats: RoomSeat[]; seatIndex: SeatIndex } | null {
  const existing = seats.find((s) => !s.isBot && s.uid === uid);
  if (existing) {
    const updated = seats.map((s) =>
      s.seat === existing.seat ? { ...s, name: name.trim() || s.name } : { ...s },
    );
    return { seats: updated, seatIndex: existing.seat };
  }

  const open = seats.find((s) => s.isBot);
  if (!open) return null;

  const updated = seats.map((s) =>
    s.seat === open.seat
      ? { seat: s.seat, uid, name: name.trim() || `Player ${s.seat + 1}`, isBot: false }
      : { ...s },
  );
  return { seats: updated, seatIndex: open.seat };
}

/** Return a player's seat back to a bot when they leave. */
export function vacateSeatForPlayer(seats: RoomSeat[], uid: string): RoomSeat[] {
  return seats.map((s) => {
    if (!s.isBot && s.uid === uid) {
      return {
        seat: s.seat,
        uid: null,
        name: DEFAULT_BOT_NAMES[s.seat],
        isBot: true,
      };
    }
    return { ...s };
  });
}

/** Map an absolute table seat (0..3) to visual position (0=bottom, 1=right, 2=top, 3=left). */
export function toVisualSeat(seat: number, viewerSeat: number): SeatIndex {
  return (((seat - viewerSeat) % 4) + 4) % 4 as SeatIndex;
}

/** Deterministically rebuild a MahjongGame from a room's seed and action log. */
export function replayRoomGame(seed: number, actions: readonly RoomAction[]): MahjongGame {
  const game = new MahjongGame({ seed });

  const advanceDraw = () => {
    if (game.phase === 'draw') {
      game.draw();
    }
  };

  advanceDraw();

  for (const act of actions) {
    if (game.phase === 'ended') break;
    if (act.type === 'discard') {
      if (game.phase === 'discard' && game.turn === act.seat) {
        game.discard(act.seat, act.tileId);
      }
    } else if (act.type === 'selfWin') {
      if (game.phase === 'discard' && game.turn === act.seat && game.canSelfWin(act.seat)) {
        game.declareSelfWin(act.seat);
      }
    } else if (act.type === 'selfKong') {
      if (game.phase === 'discard' && game.turn === act.seat) {
        game.declareSelfKong(act.seat, act.key);
      }
    } else if (act.type === 'resolveClaims') {
      if (game.phase === 'claim') {
        game.resolveClaims(act.claims);
        advanceDraw();
      }
    }
  }

  return game;
}

/** Check which human seats still need to submit a claim decision on the current discard. */
export function getPendingHumanClaimSeats(
  game: MahjongGame,
  seats: readonly RoomSeat[],
  pendingClaims: Record<string, Claim>,
): SeatIndex[] {
  if (game.phase !== 'claim' || !game.lastDiscard) return [];
  const discarder = game.lastDiscard.from;
  const waiting: SeatIndex[] = [];

  for (const s of seats) {
    if (s.isBot || s.seat === discarder) continue;
    if (pendingClaims[String(s.seat)]) continue;
    const opts = game.claimOptions(s.seat);
    const hasOptions = opts.win || opts.kong || opts.pung || opts.chows.length > 0;
    if (hasOptions) {
      waiting.push(s.seat);
    }
  }
  return waiting;
}

/** Build the complete claims map (submitted human claims + pass for optionless humans + bot AI claims). */
export function assembleResolvedClaims(
  game: MahjongGame,
  seats: readonly RoomSeat[],
  pendingClaims: Record<string, Claim>,
): Record<number, Claim> {
  const claims: Record<number, Claim> = {};
  if (game.phase !== 'claim' || !game.lastDiscard) return claims;
  const discarder = game.lastDiscard.from;

  for (const s of seats) {
    if (s.seat === discarder) continue;
    if (s.isBot) {
      claims[s.seat] = botChooseClaim(game, s.seat);
    } else {
      claims[s.seat] = pendingClaims[String(s.seat)] ?? { type: 'pass' };
    }
  }
  return claims;
}
