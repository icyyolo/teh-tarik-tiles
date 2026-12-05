import { Tile, tileKey, isHonor, isBonus } from './tiles.js';

export type MeldType = 'chow' | 'pung' | 'kong';

export interface Meld {
  type: MeldType;
  tiles: Tile[];
  concealed: boolean;
  from: number | null;
}

export function isWinningHand(concealed: Tile[]): boolean {
  return decomposeWinning(concealed) !== null;
}

function findAllSets(counts: Record<string, number>): { type: 'chow' | 'pung', keys: string[] }[][] {
  const keys = Object.keys(counts).filter(k => counts[k] > 0);
  if (keys.length === 0) return [[]];
  
  keys.sort();
  const currentKey = keys[0];
  const results: { type: 'chow' | 'pung', keys: string[] }[][] = [];
  
  if (counts[currentKey] >= 3) {
    counts[currentKey] -= 3;
    const sub = findAllSets(counts);
    counts[currentKey] += 3;
    for (const res of sub) {
      results.push([...res, { type: 'pung' as const, keys: [currentKey, currentKey, currentKey] }]);
    }
  }
  
  const parts = currentKey.split('-');
  const suit = parts[0];
  const rank = parseInt(parts[1], 10);
  if (suit === 'dots' || suit === 'bamboo' || suit === 'chars') {
    const k2 = `${suit}-${rank + 1}`;
    const k3 = `${suit}-${rank + 2}`;
    if (counts[currentKey] > 0 && counts[k2] > 0 && counts[k3] > 0) {
      counts[currentKey]--;
      counts[k2]--;
      counts[k3]--;
      const sub = findAllSets(counts);
      counts[currentKey]++;
      counts[k2]++;
      counts[k3]++;
      for (const res of sub) {
        results.push([...res, { type: 'chow' as const, keys: [currentKey, k2, k3] }]);
      }
    }
  }
  
  return results;
}

export function decomposeWinning(concealed: Tile[]): { sets: { type: 'chow' | 'pung'; keys: string[] }[]; pair: string } | null {
  if (concealed.length % 3 !== 2) return null;
  
  const counts: Record<string, number> = {};
  for (const t of concealed) {
    if (isBonus(t)) return null;
    const k = tileKey(t);
    counts[k] = (counts[k] || 0) + 1;
  }
  
  const uniqueKeys = Object.keys(counts);
  let bestDecomp: { sets: { type: 'chow' | 'pung'; keys: string[] }[]; pair: string } | null = null;
  let maxPungs = -1;

  for (const pairKey of uniqueKeys) {
    if (counts[pairKey] >= 2) {
      const remainingCounts = { ...counts };
      remainingCounts[pairKey] -= 2;
      
      const allSets = findAllSets(remainingCounts);
      for (const sets of allSets) {
        const pungs = sets.filter(s => s.type === 'pung').length;
        if (pungs > maxPungs) {
          maxPungs = pungs;
          bestDecomp = { sets, pair: pairKey };
        }
      }
    }
  }

  return bestDecomp;
}

export function chowOptions(hand: Tile[], discard: Tile): Tile[][] {
  if (isHonor(discard) || isBonus(discard)) return [];
  const suit = discard.suit;
  const rank = discard.rank;
  
  const handTiles = hand.filter(t => t.suit === suit);
  const hasRank = (r: number) => handTiles.filter(t => t.rank === r);
  
  const options: Tile[][] = [];
  
  if (rank >= 3) {
    const t1 = hasRank(rank - 2)[0];
    const t2 = hasRank(rank - 1)[0];
    if (t1 && t2) options.push([t1, t2]);
  }
  
  if (rank >= 2 && rank <= 8) {
    const t1 = hasRank(rank - 1)[0];
    const t2 = hasRank(rank + 1)[0];
    if (t1 && t2) options.push([t1, t2]);
  }
  
  if (rank <= 7) {
    const t1 = hasRank(rank + 1)[0];
    const t2 = hasRank(rank + 2)[0];
    if (t1 && t2) options.push([t1, t2]);
  }
  
  return options;
}

export function canPung(hand: Tile[], discard: Tile): boolean {
  const key = tileKey(discard);
  let count = 0;
  for (const t of hand) {
    if (tileKey(t) === key) count++;
  }
  return count >= 2;
}

export function canExposedKong(hand: Tile[], discard: Tile): boolean {
  const key = tileKey(discard);
  let count = 0;
  for (const t of hand) {
    if (tileKey(t) === key) count++;
  }
  return count >= 3;
}

export function concealedKongKeys(hand: Tile[]): string[] {
  const counts: Record<string, number> = {};
  for (const t of hand) {
    const k = tileKey(t);
    counts[k] = (counts[k] || 0) + 1;
  }
  return Object.keys(counts).filter(k => counts[k] === 4);
}

export function addedKongKeys(hand: Tile[], melds: Meld[]): string[] {
  const handKeys = new Set(hand.map(tileKey));
  const added: string[] = [];
  for (const m of melds) {
    if (m.type === 'pung' && !m.concealed) {
      const k = tileKey(m.tiles[0]);
      if (handKeys.has(k)) {
        added.push(k);
      }
    }
  }
  return added;
}