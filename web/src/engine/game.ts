import { Tile, buildTileSet, shuffle, createRng, sortTiles, tileKey, isBonus } from './tiles.js';
import { Meld, chowOptions, canPung, canExposedKong, concealedKongKeys, addedKongKeys, isWinningHand, MeldType } from './hand.js';
import { computeTai, TaiItem } from './scoring.js';

export type Phase = 'draw' | 'discard' | 'claim' | 'ended';

export interface PlayerState {
  seat: number;
  seatWind: number;
  hand: Tile[];
  melds: Meld[];
  bonus: Tile[];
  discards: Tile[];
}

export type ClaimType = 'win' | 'kong' | 'pung' | 'chow' | 'pass';

export interface Claim {
  type: ClaimType;
  chowTiles?: Tile[];
}

export interface ClaimOptions {
  win: boolean;
  kong: boolean;
  pung: boolean;
  chows: Tile[][];
}

export interface HandResult {
  winner: number | null;
  from: number | null;
  selfDrawn: boolean;
  winningTile: Tile | null;
  tai: number;
  items: TaiItem[];
  reason: 'win' | 'draw';
}

export interface GameEvent {
  type: 'deal' | 'draw' | 'bonus' | 'discard' | 'chow' | 'pung' | 'kong' | 'win' | 'drawgame';
  seat: number;
  tile?: Tile;
  tiles?: Tile[];
}

export class MahjongGame {
  players: PlayerState[];
  wall: Tile[];
  turn: number;
  phase: Phase;
  dealer: number;
  prevailingWind: number;
  lastDiscard: { tile: Tile; from: number } | null;
  result: HandResult | null;
  events: GameEvent[];
  /** Last tile added to the current player's hand by a draw or replacement draw. */
  lastDrawn: Tile | null = null;

  constructor(opts?: { seed?: number; dealer?: number; prevailingWind?: number }) {
    const seed = opts?.seed ?? Date.now();
    const dealer = opts?.dealer ?? 0;
    this.prevailingWind = opts?.prevailingWind ?? 0;
    this.dealer = dealer;

    const rng = createRng(seed);
    const tiles = buildTileSet();
    this.wall = shuffle(tiles, rng);

    this.players = [];
    for (let seat = 0; seat < 4; seat++) {
      this.players.push({
        seat,
        seatWind: (seat - dealer + 4) % 4,
        hand: [],
        melds: [],
        bonus: [],
        discards: []
      });
    }

    this.turn = dealer;
    this.phase = 'draw';
    this.lastDiscard = null;
    this.result = null;
    this.events = [];

    // deal 13
    for (let i = 0; i < 13; i++) {
      for (let seat = 0; seat < 4; seat++) {
        this.players[seat].hand.push(this.wall.shift()!);
      }
    }

    this.events.push({ type: 'deal', seat: dealer });

    // process bonus tiles from deal
    for (let i = 0; i < 4; i++) {
      const seat = (dealer + i) % 4;
      this.processBonus(seat);
      this.players[seat].hand = sortTiles(this.players[seat].hand);
    }
  }

  // Sets aside bonus tiles, drawing replacements from the back of the wall.
  // Keeps hand order; replacements are appended. Updates lastDrawn.
  private processBonus(seat: number) {
    const player = this.players[seat];
    for (;;) {
      const idx = player.hand.findIndex(isBonus);
      if (idx === -1) return;
      const [b] = player.hand.splice(idx, 1);
      player.bonus.push(b);
      this.events.push({ type: 'bonus', seat, tile: b });
      const replacement = this.wall.pop();
      if (!replacement) return;
      player.hand.push(replacement);
      if (this.lastDrawn && this.lastDrawn.id === b.id) this.lastDrawn = replacement;
    }
  }

  tilesLeft(): number {
    return this.wall.length;
  }

  draw(): Tile | null {
    if (this.phase !== 'draw') throw new Error('Phase must be draw');
    if (this.wall.length === 0) {
      this.drawGame();
      return null;
    }

    const tile = this.wall.shift()!;
    const player = this.players[this.turn];
    player.hand.push(tile);
    this.lastDrawn = tile;
    this.events.push({ type: 'draw', seat: this.turn, tile });

    this.processBonus(this.turn);
    if (this.wall.length === 0 && this.players[this.turn].hand.length % 3 !== 2) {
      this.drawGame();
      return null;
    }

    this.phase = 'discard';
    return tile;
  }

  private drawGame() {
    this.phase = 'ended';
    this.result = {
      winner: null, from: null, selfDrawn: false, winningTile: null, tai: 0, items: [], reason: 'draw'
    };
    this.events.push({ type: 'drawgame', seat: 0 });
  }

  canSelfWin(seat: number): boolean {
    if (this.phase !== 'discard' || this.turn !== seat) return false;
    return isWinningHand(this.players[seat].hand);
  }

  declareSelfWin(seat: number): HandResult {
    if (!this.canSelfWin(seat)) throw new Error('Cannot self win');
    const player = this.players[seat];
    const score = computeTai(player.hand, player.melds, player.bonus, {
      seatWind: player.seatWind,
      prevailingWind: this.prevailingWind,
      selfDrawn: true
    });

    this.result = {
      winner: seat,
      from: null,
      selfDrawn: true,
      winningTile: this.lastDrawn,
      tai: score.total,
      items: score.items,
      reason: 'win'
    };
    this.phase = 'ended';
    this.events.push({ type: 'win', seat });
    return this.result;
  }

  selfKongOptions(seat: number): string[] {
    if (this.phase !== 'discard' || this.turn !== seat) return [];
    const player = this.players[seat];
    return [...concealedKongKeys(player.hand), ...addedKongKeys(player.hand, player.melds)];
  }

  declareSelfKong(seat: number, key: string): void {
    if (this.phase !== 'discard' || this.turn !== seat) throw new Error('Wrong phase or turn for self kong');
    
    const player = this.players[seat];
    const concealed = concealedKongKeys(player.hand).includes(key);
    const added = addedKongKeys(player.hand, player.melds).includes(key);

    if (!concealed && !added) throw new Error('Invalid self kong');

    if (concealed) {
      const kongTiles = player.hand.filter(t => tileKey(t) === key);
      player.hand = player.hand.filter(t => tileKey(t) !== key);
      player.melds.push({ type: 'kong', tiles: kongTiles, concealed: true, from: null });
      this.events.push({ type: 'kong', seat, tiles: kongTiles });
    } else {
      const tileIdx = player.hand.findIndex(t => tileKey(t) === key);
      const tile = player.hand.splice(tileIdx, 1)[0];
      const meld = player.melds.find(m => m.type === 'pung' && !m.concealed && tileKey(m.tiles[0]) === key)!;
      meld.type = 'kong';
      meld.tiles.push(tile);
      this.events.push({ type: 'kong', seat, tiles: [tile] });
    }

    const replacement = this.wall.pop();
    if (replacement) {
      player.hand.push(replacement);
      this.lastDrawn = replacement;
      this.events.push({ type: 'draw', seat: this.turn, tile: replacement });
      this.processBonus(this.turn);
      if (this.wall.length === 0 && player.hand.length % 3 !== 2) this.drawGame();
    } else {
      this.drawGame();
    }
  }

  discard(seat: number, tileId: number): void {
    if (this.phase !== 'discard' || this.turn !== seat) throw new Error('Wrong phase or turn for discard');
    
    const player = this.players[seat];
    const idx = player.hand.findIndex(t => t.id === tileId);
    if (idx === -1) throw new Error('Tile not in hand');

    const tile = player.hand.splice(idx, 1)[0];
    player.hand = sortTiles(player.hand);
    player.discards.push(tile);
    this.lastDiscard = { tile, from: seat };
    this.lastDrawn = null;
    this.events.push({ type: 'discard', seat, tile });
    this.phase = 'claim';
  }

  claimOptions(seat: number): ClaimOptions {
    if (this.phase !== 'claim' || !this.lastDiscard || this.lastDiscard.from === seat) {
      return { win: false, kong: false, pung: false, chows: [] };
    }

    const discard = this.lastDiscard.tile;
    const player = this.players[seat];

    const handWithDiscard = [...player.hand, discard];
    const win = isWinningHand(handWithDiscard);
    const kong = canExposedKong(player.hand, discard);
    const pung = canPung(player.hand, discard);
    
    let chows: Tile[][] = [];
    if (seat === (this.lastDiscard.from + 1) % 4) {
      chows = chowOptions(player.hand, discard);
    }

    return { win, kong, pung, chows };
  }

  resolveClaims(claims: Record<number, Claim>): void {
    if (this.phase !== 'claim' || !this.lastDiscard) throw new Error('Wrong phase for resolve claims');

    const discarder = this.lastDiscard.from;
    const discard = this.lastDiscard.tile;

    const seats = [
      (discarder + 1) % 4,
      (discarder + 2) % 4,
      (discarder + 3) % 4
    ];

    const validClaims: { seat: number, claim: Claim }[] = [];
    for (const seat of seats) {
      const c = claims[seat] || { type: 'pass' };
      if (c.type === 'pass') continue;

      const opts = this.claimOptions(seat);
      let isValid = false;
      if (c.type === 'win' && opts.win) isValid = true;
      if (c.type === 'kong' && opts.kong) isValid = true;
      if (c.type === 'pung' && opts.pung) isValid = true;
      if (c.type === 'chow' && opts.chows.length > 0 && c.chowTiles) {
         for (const ch of opts.chows) {
            const keys1 = [tileKey(ch[0]), tileKey(ch[1])].sort();
            const keys2 = [tileKey(c.chowTiles[0]), tileKey(c.chowTiles[1])].sort();
            if (keys1[0] === keys2[0] && keys1[1] === keys2[1]) {
                isValid = true;
                break;
            }
         }
      }

      if (isValid) {
        validClaims.push({ seat, claim: c });
      }
    }

    const wins = validClaims.filter(c => c.claim.type === 'win');
    if (wins.length > 0) {
      const winnerSeat = wins[0].seat;
      const player = this.players[winnerSeat];
      const winHand = [...player.hand, discard];
      const score = computeTai(winHand, player.melds, player.bonus, {
        seatWind: player.seatWind,
        prevailingWind: this.prevailingWind,
        selfDrawn: false
      });

      this.result = {
        winner: winnerSeat,
        from: discarder,
        selfDrawn: false,
        winningTile: discard,
        tai: score.total,
        items: score.items,
        reason: 'win'
      };
      this.phase = 'ended';
      this.events.push({ type: 'win', seat: winnerSeat, tile: discard });
      return;
    }

    const pungKongs = validClaims.filter(c => c.claim.type === 'pung' || c.claim.type === 'kong');
    if (pungKongs.length > 0) {
      const c = pungKongs[0];
      this.executeMeld(c.seat, c.claim);
      return;
    }

    const chows = validClaims.filter(c => c.claim.type === 'chow');
    if (chows.length > 0) {
      const c = chows[0];
      this.executeMeld(c.seat, c.claim);
      return;
    }

    this.turn = (discarder + 1) % 4;
    this.phase = 'draw';
    if (this.wall.length === 0) {
      this.drawGame();
    }
  }

  private executeMeld(seat: number, claim: Claim) {
    const discarder = this.lastDiscard!.from;
    const discard = this.lastDiscard!.tile;
    
    this.players[discarder].discards.pop();
    this.lastDrawn = null;
    
    const player = this.players[seat];
    let meldTiles: Tile[] = [];

    if (claim.type === 'chow' && claim.chowTiles) {
      for (const t of claim.chowTiles) {
        const idx = player.hand.findIndex(ht => tileKey(ht) === tileKey(t));
        meldTiles.push(player.hand.splice(idx, 1)[0]);
      }
      meldTiles.push(discard);
      player.melds.push({ type: 'chow', tiles: sortTiles(meldTiles), concealed: false, from: discarder });
      this.events.push({ type: 'chow', seat, tiles: sortTiles(meldTiles) });
      this.turn = seat;
      this.phase = 'discard';
    } 
    else if (claim.type === 'pung') {
      const k = tileKey(discard);
      const matches = player.hand.filter(t => tileKey(t) === k);
      meldTiles = matches.slice(0, 2);
      for (const t of meldTiles) {
        const idx = player.hand.findIndex(ht => ht.id === t.id);
        player.hand.splice(idx, 1);
      }
      meldTiles.push(discard);
      player.melds.push({ type: 'pung', tiles: meldTiles, concealed: false, from: discarder });
      this.events.push({ type: 'pung', seat, tiles: meldTiles });
      this.turn = seat;
      this.phase = 'discard';
    }
    else if (claim.type === 'kong') {
      const k = tileKey(discard);
      const matches = player.hand.filter(t => tileKey(t) === k);
      meldTiles = matches.slice(0, 3);
      for (const t of meldTiles) {
        const idx = player.hand.findIndex(ht => ht.id === t.id);
        player.hand.splice(idx, 1);
      }
      meldTiles.push(discard);
      player.melds.push({ type: 'kong', tiles: meldTiles, concealed: false, from: discarder });
      this.events.push({ type: 'kong', seat, tiles: meldTiles });
      this.turn = seat;
      
      const replacement = this.wall.pop();
      if (replacement) {
        player.hand.push(replacement);
        this.lastDrawn = replacement;
        this.events.push({ type: 'draw', seat, tile: replacement });
        this.processBonus(seat);
        this.phase = 'discard';
        if (this.wall.length === 0 && player.hand.length % 3 !== 2) {
             this.drawGame();
        }
      } else {
        this.drawGame();
      }
    }
    if (claim.type !== 'kong') player.hand = sortTiles(player.hand);
  }
}