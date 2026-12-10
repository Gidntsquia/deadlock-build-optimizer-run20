// Picks the ability level-up sequence from the aggregate ability-order-stats.
import type { AbilityOrderStat, AbilityPlan, AbilityStep, Hero } from '../types.ts';
import { ABILITY_ORDER } from './weights.ts';

export type AbilityRule = 'best-win-rate' | 'most-played';

export function abilityPlan(hero: Hero, orders: AbilityOrderStat[], rule: AbilityRule): AbilityPlan {
  const ids = hero.abilities.map((a) => a.id);
  const idSet = new Set(ids);
  const valid = orders.filter((o) => {
    if (o.abilities.some((a) => !idSet.has(a))) return false;
    const counts = new Map<number, number>();
    for (const a of o.abilities) counts.set(a, (counts.get(a) ?? 0) + 1);
    return counts.size === ids.length && [...counts.values()].every((c) => c <= 4) && o.abilities.length >= 10;
  });

  let chosen: AbilityOrderStat | null = null;
  let ruleText = 'no aggregate data: abilities in kit order';
  if (valid.length > 0) {
    const total = valid.reduce((s, o) => s + o.matches, 0);
    const base = valid.reduce((s, o) => s + o.wins, 0) / Math.max(1, total);
    const key = (o: AbilityOrderStat) => o.abilities.join(',');
    const byPlayed = [...valid].sort((a, b) => b.matches - a.matches || key(a).localeCompare(key(b)));
    if (rule === 'most-played') {
      chosen = byPlayed[0];
      ruleText = 'most played sequence';
    } else {
      const shrunk = (o: AbilityOrderStat) =>
        (o.wins + ABILITY_ORDER.priorMatches * base) / (o.matches + ABILITY_ORDER.priorMatches);
      const pool = byPlayed.filter((o) => o.matches >= total * ABILITY_ORDER.minShare);
      chosen = [...(pool.length ? pool : byPlayed)].sort(
        (a, b) => shrunk(b) - shrunk(a) || b.matches - a.matches || key(a).localeCompare(key(b)),
      )[0];
      ruleText = `best shrunk win rate among sequences with ≥${ABILITY_ORDER.minShare * 100}% share`;
    }
  }

  const sequence = chosen ? [...chosen.abilities] : [...ids];
  const observed = sequence.length;
  // Complete to 4 unlocks + 12 upgrades: finish abilities in the order they were prioritised.
  const count = (id: number) => sequence.filter((a) => a === id).length;
  const priority = [...ids].sort((a, b) => count(b) - count(a) || sequence.indexOf(a) - sequence.indexOf(b));
  for (const id of priority) while (count(id) < 4) sequence.push(id);

  const seen = new Map<number, number>();
  const steps: AbilityStep[] = sequence.map((abilityId, i) => {
    const n = seen.get(abilityId) ?? 0;
    seen.set(abilityId, n + 1);
    return {
      step: i + 1,
      abilityId,
      kind: n === 0 ? 'unlock' : 'upgrade',
      tier: n as 0 | 1 | 2 | 3,
      apCost: n === 0 ? 0 : ABILITY_ORDER.upgradeApCost[n - 1],
      inferred: i >= observed,
    };
  });

  return {
    steps,
    unlockOrder: steps.filter((s) => s.kind === 'unlock').map((s) => s.abilityId),
    maxOrder: steps.filter((s) => s.tier === 3).map((s) => s.abilityId),
    source: {
      matches: chosen?.matches ?? 0,
      winRate: chosen ? chosen.wins / Math.max(1, chosen.matches) : 0,
      rule: ruleText,
    },
  };
}
