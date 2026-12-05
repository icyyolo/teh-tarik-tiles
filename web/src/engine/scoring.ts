import { Meld, decomposeWinning } from './hand.js';
import { Tile, tileKey } from './tiles.js';

export interface TaiItem { name: string; tai: number }
export interface ScoreContext { seatWind: number; prevailingWind: number; selfDrawn: boolean }

export function computeTai(concealed: Tile[], melds: Meld[], bonus: Tile[], ctx: ScoreContext): { total: number; items: TaiItem[] } {
  const items: TaiItem[] = [];
  
  // Bonus
  for (const b of bonus) {
    if (b.suit === 'animal') {
      items.push({ name: `Animal (${b.rank})`, tai: 1 });
    } else if (b.suit === 'flower' && b.rank === ctx.seatWind + 1) {
      items.push({ name: `Seat flower (Flower ${b.rank})`, tai: 1 });
    } else if (b.suit === 'season' && b.rank === ctx.seatWind + 1) {
      items.push({ name: `Seat season (Season ${b.rank})`, tai: 1 });
    }
  }

  const decomp = decomposeWinning(concealed)!;
  const allSets: { type: 'chow' | 'pung' | 'kong'; keys: string[] }[] = [...decomp.sets];
  for (const m of melds) {
    allSets.push({ type: m.type, keys: m.tiles.map(tileKey) });
  }

  let allPungs = true;
  for (const set of allSets) {
    if (set.type === 'chow') {
      allPungs = false;
      break;
    }
  }
  if (allPungs) {
    items.push({ name: 'All pungs', tai: 2 });
  }

  // Pungs of dragons / seat wind / prevailing wind
  for (const set of allSets) {
    if (set.type === 'pung' || set.type === 'kong') {
      const key = set.keys[0];
      const parts = key.split('-');
      const suit = parts[0];
      const rank = parseInt(parts[1], 10);

      if (suit === 'dragon') {
        const names = ['Red', 'Green', 'White'];
        items.push({ name: `${names[rank - 1]} Dragon pung/kong`, tai: 1 });
      } else if (suit === 'wind') {
        const winds = ['East', 'South', 'West', 'North'];
        if (rank === ctx.seatWind + 1) {
          items.push({ name: `Seat wind pung/kong (${winds[rank - 1]})`, tai: 1 });
        }
        if (rank === ctx.prevailingWind + 1) {
          items.push({ name: `Prevailing wind pung/kong (${winds[rank - 1]})`, tai: 1 });
        }
      }
    }
  }

  // Color check
  const suitedSuits = new Set<string>();
  let hasHonors = false;
  
  const addSuit = (key: string) => {
    const suit = key.split('-')[0];
    if (suit === 'wind' || suit === 'dragon') {
      hasHonors = true;
    } else {
      suitedSuits.add(suit);
    }
  };

  addSuit(decomp.pair);
  for (const set of allSets) {
    addSuit(set.keys[0]);
  }

  if (suitedSuits.size === 1) {
    if (hasHonors) {
      items.push({ name: 'Half colour', tai: 2 });
    } else {
      items.push({ name: 'Full colour', tai: 4 });
    }
  }

  let total = 0;
  for (const item of items) {
    total += item.tai;
  }
  if (total > 5) total = 5;

  return { total, items };
}