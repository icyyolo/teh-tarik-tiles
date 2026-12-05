export type Suit = 'dots' | 'bamboo' | 'chars' | 'wind' | 'dragon' | 'flower' | 'season' | 'animal';

export interface Tile {
  id: number;
  suit: Suit;
  rank: number;
}

export function buildTileSet(): Tile[] {
  const tiles: Tile[] = [];
  let id = 0;

  // dots, bamboo, chars (1-9)
  const suitedSuits: Suit[] = ['dots', 'bamboo', 'chars'];
  for (const suit of suitedSuits) {
    for (let rank = 1; rank <= 9; rank++) {
      for (let i = 0; i < 4; i++) {
        tiles.push({ id: id++, suit, rank });
      }
    }
  }

  // winds (1-4)
  for (let rank = 1; rank <= 4; rank++) {
    for (let i = 0; i < 4; i++) {
      tiles.push({ id: id++, suit: 'wind', rank });
    }
  }

  // dragons (1-3)
  for (let rank = 1; rank <= 3; rank++) {
    for (let i = 0; i < 4; i++) {
      tiles.push({ id: id++, suit: 'dragon', rank });
    }
  }

  // flowers (1-4)
  for (let rank = 1; rank <= 4; rank++) {
    tiles.push({ id: id++, suit: 'flower', rank });
  }

  // seasons (1-4)
  for (let rank = 1; rank <= 4; rank++) {
    tiles.push({ id: id++, suit: 'season', rank });
  }

  // animals (1-4)
  for (let rank = 1; rank <= 4; rank++) {
    tiles.push({ id: id++, suit: 'animal', rank });
  }

  return tiles;
}

export function isBonus(t: Tile): boolean {
  return t.suit === 'flower' || t.suit === 'season' || t.suit === 'animal';
}

export function isHonor(t: Tile): boolean {
  return t.suit === 'wind' || t.suit === 'dragon';
}

export function tileKey(t: Tile): string {
  return `${t.suit}-${t.rank}`;
}

export function tileName(t: Tile): string {
  if (t.suit === 'dots') return `${t.rank} Dots`;
  if (t.suit === 'bamboo') return `${t.rank} Bamboo`;
  if (t.suit === 'chars') return `${t.rank} Characters`;
  if (t.suit === 'wind') {
    const winds = ['East', 'South', 'West', 'North'];
    return `${winds[t.rank - 1]} Wind`;
  }
  if (t.suit === 'dragon') {
    const dragons = ['Red', 'Green', 'White'];
    return `${dragons[t.rank - 1]} Dragon`;
  }
  if (t.suit === 'flower') return `Flower ${t.rank}`;
  if (t.suit === 'season') return `Season ${t.rank}`;
  if (t.suit === 'animal') {
    const animals = ['Cat', 'Mouse', 'Rooster', 'Centipede'];
    return animals[t.rank - 1];
  }
  return 'Unknown';
}

export function sortTiles(ts: Tile[]): Tile[] {
  const suitOrder: Record<Suit, number> = {
    dots: 1, bamboo: 2, chars: 3, wind: 4, dragon: 5, flower: 6, season: 7, animal: 8
  };
  return [...ts].sort((a, b) => {
    if (suitOrder[a.suit] !== suitOrder[b.suit]) {
      return suitOrder[a.suit] - suitOrder[b.suit];
    }
    return a.rank - b.rank;
  });
}

// mulberry32
export function createRng(seed: number): () => number {
  return function() {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
}

export function shuffle<T>(arr: T[], rng: () => number): T[] {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
