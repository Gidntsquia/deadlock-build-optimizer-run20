// CLI: held-out validation of the Infernus builds against Zergggy's core set.
// Usage: npm run validate
import { readFileSync } from 'node:fs';
import { generateBuilds } from '../src/generator/generate.ts';
import { computeCoreSet, validateBuild, itemName } from '../src/validation/zergggy.ts';
import type { Hero, HeroAnalytics, Item, ZergggyMatch } from '../src/types.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(`../data/${p}`, import.meta.url), 'utf8'));
const heroes: Hero[] = read('heroes.json');
const items: Item[] = read('items.json');
const analytics: HeroAnalytics = read('analytics/1.json');
const result = generateBuilds(heroes.find((h) => h.id === 1)!, items, analytics);

const matches: ZergggyMatch[] = read('zergggy/infernus-purchases.json');
const core = computeCoreSet(matches);
console.log(`Zergggy sample: ${core.sampledMatches} matches (${core.wins} wins)`);
console.log(`Core set (${core.core.length} items, ≥30% win-weighted):`);
for (const c of core.core)
  console.log(`  ${itemName(items, c.itemId).padEnd(24)} ${(c.weightedFrequency * 100).toFixed(0)}%  avg buy ${(c.avgBuyTimeS / 60).toFixed(1)} min`);
console.log(`Experiments excluded: ${core.experiments.length} items`);
for (const b of result.builds) {
  const v = validateBuild(b, core);
  console.log(
    `\n${b.name}: agreement ${v.agreement}% (overlap ${v.shared}/${Math.min(b.items.length, core.core.length)}, order ${v.orderAgreement === null ? 'n/a' : (v.orderAgreement * 100).toFixed(0) + '%'})`,
  );
  console.log(`  core:     ${b.items.filter((i) => v.coreFlags[i.item.id]).map((i) => i.item.name).join(', ')}`);
  console.log(`  not core: ${b.items.filter((i) => !v.coreFlags[i.item.id]).map((i) => i.item.name).join(', ')}`);
}
