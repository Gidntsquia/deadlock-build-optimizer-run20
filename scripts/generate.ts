// CLI: prints the generated builds for a hero (default Infernus) and a hash,
// to check determinism. Usage: npm run generate [-- <hero id>] [--json]
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { generateBuilds } from '../src/generator/generate.ts';
import type { Hero, HeroAnalytics, Item } from '../src/types.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(`../data/${p}`, import.meta.url), 'utf8'));
const args = process.argv.slice(2);
const heroId = Number(args.find((a) => /^\d+$/.test(a)) ?? 1);
const heroes: Hero[] = read('heroes.json');
const items: Item[] = read('items.json');
const hero = heroes.find((h) => h.id === heroId);
if (!hero) throw new Error(`unknown hero ${heroId}`);
const analytics: HeroAnalytics = read(`analytics/${heroId}.json`);
const result = generateBuilds(hero, items, analytics);

if (args.includes('--json')) {
  console.log(JSON.stringify(result));
} else {
  console.log(`${hero.name}`);
  for (const n of result.kit.notes) console.log(`  kit: ${n}`);
  const names = new Map(hero.abilities.map((a) => [a.id, a.name]));
  for (const b of result.builds) {
    console.log(`\n== ${b.name} (${b.totalSouls} souls) ==`);
    for (const i of b.items)
      console.log(
        `  ${i.phase.padEnd(5)} ${i.item.name.padEnd(24)} T${i.item.tier} ${i.item.slot.padEnd(8)} ${String(i.paid).padStart(5)} → ${String(i.runningSouls).padStart(6)}  wr ${(i.winRate * 100).toFixed(1)}% use ${(i.usage * 100).toFixed(0)}% score ${i.score.total.toFixed(3)}`,
      );
    console.log(`  unlock: ${b.abilityPlan.unlockOrder.map((a) => names.get(a)).join(' → ')}`);
    console.log(`  max:    ${b.abilityPlan.maxOrder.map((a) => names.get(a)).join(' → ')}`);
  }
  console.log(`\nsha256 ${createHash('sha256').update(JSON.stringify(result)).digest('hex')}`);
}
