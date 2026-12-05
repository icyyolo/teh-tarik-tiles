import { describe, it, expect } from 'vitest';
import { MahjongGame, Tile } from '../engine/index.js';
import { buildCoachStateSummary, pickStarterBot, planBotReaction } from './voiceBridge.js';

describe('voiceBridge', () => {
  it('rotates starter bot seats across hands', () => {
    expect(pickStarterBot(0)).toBe(1);
    expect(pickStarterBot(1)).toBe(2);
    expect(pickStarterBot(2)).toBe(3);
    expect(pickStarterBot(3)).toBe(1);
  });

  it('summarises human hand, discards, wind, and tiles left for Ah Ma', () => {
    const game = new MahjongGame({ seed: 42 });
    game.draw();
    const firstTile = game.players[0].hand[0];
    game.discard(0, firstTile.id);

    const summary = buildCoachStateSummary(game);
    expect(summary).toContain('Round wind: East');
    expect(summary).toContain(`Tiles left: ${game.tilesLeft()}.`);
    expect(summary).toContain(`My hand (${game.players[0].hand.length}):`);
    expect(summary).toContain('Discards:');
    expect(summary).toContain('Latest discard to claim:');
  });

  it('plans bot reactions for deal, bot discard, claim, win, and drawgame', () => {
    const game = new MahjongGame({ seed: 7 });
    const sampleTile: Tile = { id: 999, suit: 'dots', rank: 5 };

    expect(planBotReaction({ type: 'deal', seat: 0 }, game, 0)).toEqual({
      seat: 1,
      event: 'handStart',
      detail: 'New CNY hand starting, East wind',
    });

    // Human discard does not trigger a bot discard line
    expect(planBotReaction({ type: 'discard', seat: 0, tile: sampleTile }, game)).toBeNull();

    // Bot discard triggers that bot
    expect(planBotReaction({ type: 'discard', seat: 2, tile: sampleTile }, game)).toEqual({
      seat: 2,
      event: 'discard',
      detail: 'discarded 5 Dots',
    });

    // Bot claim triggers that bot
    expect(planBotReaction({ type: 'pung', seat: 3, tiles: [sampleTile] }, game)).toEqual({
      seat: 3,
      event: 'claim',
      detail: 'claimed PUNG with 5 Dots',
    });

    // Human claim has discarder bot react
    game.lastDiscard = { tile: sampleTile, from: 2 };
    expect(planBotReaction({ type: 'chow', seat: 0, tiles: [sampleTile] }, game)).toEqual({
      seat: 2,
      event: 'claim',
      detail: 'the player just called CHOW on 5 Dots',
    });

    // Win reaction for bot winner
    game.result = {
      winner: 1,
      from: 0,
      selfDrawn: false,
      winningTile: sampleTile,
      tai: 3,
      items: [],
      reason: 'win',
    };
    expect(planBotReaction({ type: 'win', seat: 1, tile: sampleTile }, game)).toEqual({
      seat: 1,
      event: 'win',
      detail: 'won the hand (3 tai, on a discard)',
    });

    // Win reaction for human winner picks dealing bot
    game.result = {
      winner: 0,
      from: 3,
      selfDrawn: false,
      winningTile: sampleTile,
      tai: 2,
      items: [],
      reason: 'win',
    };
    expect(planBotReaction({ type: 'win', seat: 0, tile: sampleTile }, game)).toEqual({
      seat: 3,
      event: 'win',
      detail: 'the player won the hand with 2 tai (on a discard)',
    });

    // Draw game triggers a bot
    expect(planBotReaction({ type: 'drawgame', seat: 0 }, game, 1)).toEqual({
      seat: 3,
      event: 'draw',
      detail: 'wall ran out, draw game',
    });
  });
});
