// Loads the assets and aggregate analytics snapshots. No player-specific data here.
import itemsJson from '../../data/items.json';
import heroesJson from '../../data/heroes.json';
import metaJson from '../../data/meta.json';
import type { Hero, HeroAnalytics, Item } from '../types.ts';

export const items = itemsJson as unknown as Item[];
export const heroes = heroesJson as unknown as Hero[];
export const meta = metaJson as { fetched_at: string; window_days: number };

const analyticsFiles = import.meta.glob('../../data/analytics/*.json');

export async function loadAnalytics(heroId: number): Promise<HeroAnalytics> {
  const load = analyticsFiles[`../../data/analytics/${heroId}.json`];
  if (!load) throw new Error(`No analytics snapshot for hero ${heroId}. Run npm run fetch-data.`);
  const mod = (await load()) as { default: HeroAnalytics };
  return mod.default;
}
