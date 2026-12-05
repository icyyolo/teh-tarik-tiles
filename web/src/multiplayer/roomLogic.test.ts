import { describe, it, expect } from 'vitest';
import {
  RoomAction,
  assembleResolvedClaims,
  assignSeatForPlayer,
  createRoomDoc,
  generateRoomCode,
  getPendingHumanClaimSeats,
  isValidRoomCode,
  normalizeRoomCode,
  replayRoomGame,
  toVisualSeat,
  vacateSeatForPlayer,
} from './roomLogic.js';

describe('multiplayer roomLogic', () => {
  it('generates and normalizes valid 4-letter room codes', () => {
    const code = generateRoomCode(() => 0.25);
    expect(isValidRoomCode(code)).toBe(true);
    expect(code).toHaveLength(4);
    expect(normalizeRoomCode(' ab-12cd! ')).toBe('ABCD');
    expect(isValidRoomCode('AB')).toBe(false);
  });

  it('assigns joining friends to open bot seats and vacates back to bots on leave', () => {
    const room = createRoomDoc('HUAT', 'u-host', 'Mei Ling', 123);
    expect(room.seats[0]).toMatchObject({ uid: 'u-host', isBot: false });
    expect(room.seats[1].isBot).toBe(true);

    const join1 = assignSeatForPlayer(room.seats, 'u-2', 'Wei Ming');
    expect(join1?.seatIndex).toBe(1);
    expect(join1?.seats[1]).toMatchObject({ uid: 'u-2', name: 'Wei Ming', isBot: false });

    // Re-joining same uid reuses same seat
    const rejoin = assignSeatForPlayer(join1!.seats, 'u-2', 'Wei Ming Updated');
    expect(rejoin?.seatIndex).toBe(1);
    expect(rejoin?.seats[1].name).toBe('Wei Ming Updated');

    // Leaving restores Auntie Mei bot
    const afterLeave = vacateSeatForPlayer(rejoin!.seats, 'u-2');
    expect(afterLeave[1]).toMatchObject({ uid: null, name: 'Auntie Mei', isBot: true });
  });

  it('rotates visual seats relative to viewerSeat', () => {
    expect(toVisualSeat(0, 0)).toBe(0);
    expect(toVisualSeat(1, 0)).toBe(1);
    expect(toVisualSeat(1, 1)).toBe(0);
    expect(toVisualSeat(2, 1)).toBe(1);
    expect(toVisualSeat(0, 1)).toBe(3);
  });

  it('replays seeded room actions deterministically across clients and resolves mixed human/bot claims', () => {
    const seed = 20261205;
    const room = createRoomDoc('KOPI', 'u-host', 'Host', seed);
    const joined = assignSeatForPlayer(room.seats, 'u-friend', 'Friend')!;

    // Start game: seat 0 draws automatically during replay
    const g0 = replayRoomGame(seed, []);
    expect(g0.phase).toBe('discard');
    expect(g0.turn).toBe(0);
    expect(g0.players[0].hand.length).toBe(14);

    // Seat 0 discards its first tile
    const discardId = g0.players[0].hand[0].id;
    const actions1: RoomAction[] = [{ type: 'discard', seat: 0, tileId: discardId }];
    const g1 = replayRoomGame(seed, actions1);
    expect(g1.phase).toBe('claim');
    expect(g1.lastDiscard?.tile.id).toBe(discardId);

    // Pending human claims only includes human seats that actually have claim options
    const waiting = getPendingHumanClaimSeats(g1, joined.seats, {});
    expect(waiting.every((seat) => seat === 1)).toBe(true);

    // Resolve claims with friend passing -> advances cleanly to seat 1 draw/discard or meld
    const resolved = assembleResolvedClaims(g1, joined.seats, { '1': { type: 'pass' } });
    const actions2: RoomAction[] = [...actions1, { type: 'resolveClaims', claims: resolved }];
    const g2 = replayRoomGame(seed, actions2);
    const g2Copy = replayRoomGame(seed, actions2);
    expect(g2.phase).toBe(g2Copy.phase);
    expect(g2.turn).toBe(g2Copy.turn);
    expect(g2.tilesLeft()).toBe(g2Copy.tilesLeft());
  });
});
