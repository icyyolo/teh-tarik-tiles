import { MahjongGame, ClaimOptions, Claim } from './game.js';
import { tileKey, isHonor } from './tiles.js';

export function botChooseDiscard(game: MahjongGame, seat: number): number {
  const player = game.players[seat];
  const hand = player.hand;

  const counts: Record<string, number> = {};
  for (const t of hand) {
    const k = tileKey(t);
    counts[k] = (counts[k] || 0) + 1;
  }

  let bestTileId = hand[0].id;
  let minScore = 999;

  for (const t of hand) {
    const k = tileKey(t);
    let score = 0;

    if (counts[k] >= 2) {
      score += 10;
    } else {
      if (isHonor(t)) {
        if (t.suit === 'dragon') score += 2;
        else if (t.rank === player.seatWind + 1 || t.rank === game.prevailingWind + 1) score += 2;
        else score += 1;
      } else {
        if (t.rank === 1 || t.rank === 9) score += 3;
        else score += 4;

        const s = t.suit;
        const r = t.rank;
        const has = (rank: number) => hand.some(ht => ht.suit === s && ht.rank === rank);
        
        if (has(r - 1) || has(r + 1)) score += 5;
        if (has(r - 2) || has(r + 2)) score += 2;
      }
    }

    if (score < minScore) {
      minScore = score;
      bestTileId = t.id;
    }
  }

  return bestTileId;
}

export function botChooseClaim(game: MahjongGame, seat: number): Claim {
  const opts = game.claimOptions(seat);
  if (opts.win) return { type: 'win' };
  if (opts.kong) return { type: 'kong' };
  if (opts.pung) {
    const discard = game.lastDiscard!.tile;
    const k = tileKey(discard);
    const suit = discard.suit;
    const player = game.players[seat];
    if (suit === 'dragon') return { type: 'pung' };
    if (suit === 'wind' && (discard.rank === player.seatWind + 1 || discard.rank === game.prevailingWind + 1)) return { type: 'pung' };
    
    const counts: Record<string, number> = {};
    for (const t of player.hand) {
      const tk = tileKey(t);
      counts[tk] = (counts[tk] || 0) + 1;
    }
    let pairs = 0;
    for (const key in counts) {
      if (key !== k && counts[key] >= 2) pairs++;
    }
    if (pairs > 0) return { type: 'pung' };
  }
  
  if (opts.chows.length > 0) {
    const player = game.players[seat];
    const counts: Record<string, number> = {};
    for (const t of player.hand) {
      const tk = tileKey(t);
      counts[tk] = (counts[tk] || 0) + 1;
    }
    
    for (const chow of opts.chows) {
      const k1 = tileKey(chow[0]);
      const k2 = tileKey(chow[1]);
      if (counts[k1] === 1 && counts[k2] === 1) {
        return { type: 'chow', chowTiles: chow };
      }
    }
  }

  return { type: 'pass' };
}

export function botSelfAction(game: MahjongGame, seat: number): { type: 'win' } | { type: 'kong'; key: string } | null {
  if (game.canSelfWin(seat)) return { type: 'win' };
  const kongs = game.selfKongOptions(seat);
  if (kongs.length > 0) {
    return { type: 'kong', key: kongs[0] };
  }
  return null;
}

export function simulateHand(seed: number): MahjongGame {
  const game = new MahjongGame({ seed });
  let steps = 0;

  while (game.phase !== 'ended') {
    if (steps++ > 1000) throw new Error('Infinite loop detected in bot simulateHand');
    
    if (game.phase === 'draw') {
      game.draw();
    } else if (game.phase === 'discard') {
      const seat = game.turn;
      const selfAction = botSelfAction(game, seat);
      if (selfAction) {
        if (selfAction.type === 'win') {
          game.declareSelfWin(seat);
        } else if (selfAction.type === 'kong') {
          game.declareSelfKong(seat, selfAction.key);
        }
      } else {
        const discardId = botChooseDiscard(game, seat);
        game.discard(seat, discardId);
      }
    } else if (game.phase === 'claim') {
      const claims: Record<number, Claim> = {};
      for (let i = 0; i < 4; i++) {
        if (i !== game.lastDiscard!.from) {
          claims[i] = botChooseClaim(game, i);
        }
      }
      game.resolveClaims(claims);
    }
  }

  return game;
}