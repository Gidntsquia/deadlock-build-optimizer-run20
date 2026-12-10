// Held-out validation. Runs AFTER builds are generated and is the only module
// that touches Zergggy's snapshot data. Nothing here feeds back into the generator.
import type { Build, Item, ZergggyMatch } from '../types.ts';

export const CORE_THRESHOLD = 0.3; // item must appear in ≥30% of sampled matches (win-weighted)
export const WIN_WEIGHT = 1.5; // a win counts 1.5 matches, a loss 1
export const OVERLAP_WEIGHT = 0.7;
export const ORDER_WEIGHT = 0.3;

export interface CoreItem {
  itemId: number;
  matches: number; // sampled matches containing the item
  frequency: number; // plain share of sampled matches
  weightedFrequency: number; // win-weighted share; decides core membership
  avgBuyTimeS: number;
  core: boolean;
}

export interface CoreSet {
  sampledMatches: number;
  wins: number;
  items: CoreItem[]; // every item he bought, core first
  core: CoreItem[]; // sorted by his average buy time
  experiments: CoreItem[];
}

export function computeCoreSet(matches: ZergggyMatch[]): CoreSet {
  const weight = (m: ZergggyMatch) => (m.won ? WIN_WEIGHT : 1);
  const totalWeight = matches.reduce((s, m) => s + weight(m), 0);
  const acc = new Map<number, { n: number; w: number; t: number }>();
  for (const m of matches) {
    const first = new Map<number, number>();
    for (const p of m.items) if (!first.has(p.item_id)) first.set(p.item_id, p.game_time_s);
    for (const [id, t] of first) {
      const a = acc.get(id) ?? { n: 0, w: 0, t: 0 };
      a.n++;
      a.w += weight(m);
      a.t += t;
      acc.set(id, a);
    }
  }
  const items: CoreItem[] = [...acc.entries()]
    .map(([itemId, a]) => {
      const weightedFrequency = totalWeight ? a.w / totalWeight : 0;
      return {
        itemId,
        matches: a.n,
        frequency: matches.length ? a.n / matches.length : 0,
        weightedFrequency,
        avgBuyTimeS: a.t / a.n,
        core: weightedFrequency >= CORE_THRESHOLD,
      };
    })
    .sort((a, b) => b.weightedFrequency - a.weightedFrequency || a.itemId - b.itemId);
  const byTime = (a: CoreItem, b: CoreItem) => a.avgBuyTimeS - b.avgBuyTimeS || a.itemId - b.itemId;
  return {
    sampledMatches: matches.length,
    wins: matches.filter((m) => m.won).length,
    items,
    core: items.filter((i) => i.core).sort(byTime),
    experiments: items.filter((i) => !i.core),
  };
}

export interface BuildValidation {
  buildId: string;
  coreFlags: Record<number, boolean>; // item id -> in Zergggy's core set
  shared: number;
  overlap: number; // shared / min(build size, core size)
  orderAgreement: number | null; // share of shared-item pairs bought in the same order
  agreement: number; // 0..100
  missedCore: number[]; // core items the build left out
}

export function validateBuild(build: Build, core: CoreSet): BuildValidation {
  const coreById = new Map(core.core.map((c) => [c.itemId, c]));
  const coreFlags: Record<number, boolean> = {};
  const shared: { pos: number; time: number }[] = [];
  build.items.forEach((b, pos) => {
    const c = coreById.get(b.item.id);
    coreFlags[b.item.id] = !!c;
    if (c) shared.push({ pos, time: c.avgBuyTimeS });
  });
  const denom = Math.min(build.items.length, core.core.length);
  const overlap = denom ? shared.length / denom : 0;

  let concordant = 0;
  let pairs = 0;
  for (let i = 0; i < shared.length; i++)
    for (let j = i + 1; j < shared.length; j++) {
      pairs++;
      if (shared[i].time <= shared[j].time) concordant++;
    }
  const orderAgreement = pairs ? concordant / pairs : null;
  // With fewer than two shared items there is no order to compare: overlap decides alone.
  const agreement = orderAgreement === null ? overlap : OVERLAP_WEIGHT * overlap + ORDER_WEIGHT * orderAgreement;

  const inBuild = new Set(build.items.map((b) => b.item.id));
  return {
    buildId: build.id,
    coreFlags,
    shared: shared.length,
    overlap,
    orderAgreement,
    agreement: Math.round(agreement * 1000) / 10,
    missedCore: core.core.filter((c) => !inBuild.has(c.itemId)).map((c) => c.itemId),
  };
}

export function itemName(items: Item[], id: number): string {
  return items.find((i) => i.id === id)?.name ?? String(id);
}
