// CLI: validation of the generated builds against each sampled player's core set.
// Usage: npm run validate
import { readFileSync } from 'node:fs';
import { generateBuilds } from '../src/generator/generate.ts';
import { computeCoreSet, validateBuild, itemName } from '../src/validation/zergggy.ts';
import type { Hero, HeroAnalytics, Item, ZergggyMatch } from '../src/types.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(`../data/${p}`, import.meta.url), 'utf8'));
const heroes: Hero[] = read('heroes.json');
const items: Item[] = read('items.json');
// Same three samples as src/validation/data.ts.
const SETS = [
  { player: 'Zergggy', hero: 'Infernus', heroId: 1, file: 'zergggy/infernus-purchases.json' },
  { player: 'Deathy', hero: 'Lash', heroId: 31, file: 'validation/deathy-lash-purchases.json' },
  { player: 'Zergggy', hero: 'Mina', heroId: 63, file: 'validation/zergggy-mina-purchases.json' },
];
for (const set of SETS) {
  const analytics: HeroAnalytics = read(`analytics/${set.heroId}.json`);
  const result = generateBuilds(heroes.find((h) => h.id === set.heroId)!, items, analytics);

  const matches: ZergggyMatch[] = read(set.file);
  const core = computeCoreSet(matches);
  console.log(`\n=== ${set.player} · ${set.hero} ===\nSample: ${core.sampledMatches} matches (${core.wins} wins)`);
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
}
