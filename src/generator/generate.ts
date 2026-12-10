// Build generator. Pure and deterministic: same inputs give the same builds.
// Match-data input is the hero's aggregate analytics snapshot only
// (item-stats, ability-order-stats, item-permutation-stats). Item and hero
// facts come from the assets snapshots. It never sees any single player's data.
import type {
  Build, BuildItem, GeneratorOptions, GeneratorResult, Hero, HeroAnalytics, Item, ItemStat, KitProfile, Phase, ScoreParts, Slot,
} from '../types.ts';
import { abilityPlan, type AbilityRule } from './abilities.ts';
import { kitProfile } from './kit.ts';
import {
  type Archetype, COMPONENT_WEIGHTS, CONTEXT_WEIGHTS, FAMILY_WEIGHTS, KIT_BOOSTS, LATE_SLOTS_RANGE, MAX_ACTIVE_ITEMS,
  MIN_ITEM_MATCHES_SHARE, PHASES, PHASE_ORDER, SLOT_FIT, SLOT_MIX, STAT_LINE_CAP, STAT_VALUES, STAT_VALUE_FULL, WIN_RATE,
} from './weights.ts';

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

interface Candidate {
  item: Item;
  stat: ItemStat;
  winRate: number;
  usage: number;
  winScore: number;
  usageScore: number;
}

interface BuildSpec {
  id: string;
  name: string;
  tagline: string;
  archetype: Archetype;
  abilityRule: AbilityRule;
}

const BUILD_SPECS: BuildSpec[] = [
  { id: 'gun', name: 'Gun Build', tagline: 'Weapon damage and fire rate first', archetype: 'gun', abilityRule: 'best-win-rate' },
  { id: 'spirit', name: 'Spirit Build', tagline: 'Spirit power, duration and ability damage first', archetype: 'spirit', abilityRule: 'best-win-rate' },
  { id: 'balanced', name: 'Balanced Meta', tagline: 'Even slot mix, follows win rate and usage', archetype: 'balanced', abilityRule: 'most-played' },
];

/** Stat value per soul for one item under one archetype and hero kit (0..1). */
export function statValueScore(item: Item, archetype: Archetype, kit: KitProfile): number {
  let souls = 0;
  for (const p of Object.values(item.properties)) {
    if (!p.type) continue;
    const def = STAT_VALUES[p.type];
    const value = Number(p.value);
    if (!def || !Number.isFinite(value) || value === 0) continue;
    let line = value * def.souls * FAMILY_WEIGHTS[archetype][def.family];
    if (def.family === 'gun') line *= 0.5 + kit.gunAffinity;
    if (def.family === 'spirit') line *= 0.5 + kit.spiritAffinity;
    if (kit.onHit && (def.tag === 'fireRate' || def.tag === 'ammo')) line *= KIT_BOOSTS.onHitFireRate;
    if (kit.damageOverTime && def.tag === 'duration') line *= KIT_BOOSTS.dotDuration;
    if (kit.damageOverTime && def.tag === 'spiritPower') line *= KIT_BOOSTS.dotSpiritPower;
    const cap = item.cost * STAT_LINE_CAP;
    souls += clamp(line, -cap, cap);
  }
  return clamp(souls / item.cost / STAT_VALUE_FULL);
}

/** Fit with the hero's kit: slot fit for the archetype scaled by the hero's affinity. */
export function kitScore(item: Item, archetype: Archetype, kit: KitProfile): number {
  const affinity: Record<Slot, number> = { weapon: kit.gunAffinity, spirit: kit.spiritAffinity, vitality: 0.6 };
  let score = SLOT_FIT[archetype][item.slot] * (0.5 + 0.5 * affinity[item.slot]);
  const types = new Set(Object.values(item.properties).map((p) => p.type));
  if (kit.onHit && types.has('MODIFIER_VALUE_FIRE_RATE')) score += 0.15;
  if (kit.damageOverTime && (types.has('MODIFIER_VALUE_BONUS_ABILITY_DURATION_PERCENTAGE') || types.has('MODIFIER_VALUE_TECH_POWER'))) score += 0.1;
  return clamp(score);
}

/** Passive and active effects are worth something beyond the raw stat lines. */
export function effectScore(item: Item): number {
  const kinds = new Set(item.sections.map((s) => s.type));
  if (item.active) return 1;
  if (kinds.has('passive')) return 0.65;
  return 0.25;
}

function buildCandidates(items: Item[], analytics: HeroAnalytics): { candidates: Candidate[]; baseWinRate: number } {
  const byId = new Map(items.map((i) => [i.id, i]));
  const rows = analytics.itemStats.filter((s) => byId.get(s.item_id)?.shopable && s.matches > 0);
  const maxMatches = rows.reduce((m, s) => Math.max(m, s.matches), 0);
  const totalWins = rows.reduce((s, r) => s + r.wins, 0);
  const totalMatches = rows.reduce((s, r) => s + r.matches, 0);
  const baseWinRate = totalMatches ? totalWins / totalMatches : 0.5;

  // Win rate baseline per tier: expensive items are bought by players who are
  // already ahead, so each item is compared with its own tier.
  const tierWins = new Map<number, number>();
  const tierMatches = new Map<number, number>();
  for (const r of rows) {
    const tier = byId.get(r.item_id)!.tier;
    tierWins.set(tier, (tierWins.get(tier) ?? 0) + r.wins);
    tierMatches.set(tier, (tierMatches.get(tier) ?? 0) + r.matches);
  }

  const candidates: Candidate[] = [];
  for (const stat of rows) {
    if (stat.matches < maxMatches * MIN_ITEM_MATCHES_SHARE) continue;
    const item = byId.get(stat.item_id)!;
    const tierBase = (tierWins.get(item.tier) ?? 0) / Math.max(1, tierMatches.get(item.tier) ?? 0);
    const shrunk = (stat.wins + WIN_RATE.priorMatches * tierBase) / (stat.matches + WIN_RATE.priorMatches);
    candidates.push({
      item,
      stat,
      winRate: stat.wins / stat.matches,
      usage: stat.matches / maxMatches,
      winScore: clamp(0.5 + (shrunk - tierBase) / (2 * WIN_RATE.fullScaleLift)),
      usageScore: Math.sqrt(stat.matches / maxMatches),
    });
  }
  candidates.sort((a, b) => a.item.id - b.item.id);
  return { candidates, baseWinRate };
}

function pairLookup(analytics: HeroAnalytics, baseWinRate: number) {
  const map = new Map<string, number>();
  for (const [a, b, wins, matches] of analytics.itemPairs) {
    const shrunk = (wins + WIN_RATE.priorMatches * baseWinRate) / (matches + WIN_RATE.priorMatches);
    map.set(a < b ? `${a}:${b}` : `${b}:${a}`, shrunk - baseWinRate);
  }
  return (a: number, b: number) => map.get(a < b ? `${a}:${b}` : `${b}:${a}`) ?? 0;
}

function assemble(
  spec: BuildSpec, hero: Hero, kit: KitProfile, candidates: Candidate[],
  pairLift: (a: number, b: number) => number, slotsPerPhase: Record<Phase, number>,
): BuildItem[] {
  const base = new Map<number, Omit<ScoreParts, 'pairSynergy' | 'investment' | 'total'> & { sum: number }>();
  for (const c of candidates) {
    const parts = {
      winRate: c.winScore,
      usage: c.usageScore,
      statValue: statValueScore(c.item, spec.archetype, kit),
      kit: kitScore(c.item, spec.archetype, kit),
      effect: effectScore(c.item),
    };
    const sum =
      COMPONENT_WEIGHTS.winRate * parts.winRate + COMPONENT_WEIGHTS.usage * parts.usage +
      COMPONENT_WEIGHTS.statValue * parts.statValue + COMPONENT_WEIGHTS.kit * parts.kit +
      COMPONENT_WEIGHTS.effect * parts.effect;
    base.set(c.item.id, { ...parts, sum });
  }

  const chosen: { c: Candidate; phase: Phase; score: ScoreParts }[] = [];
  const chosenIds = new Set<number>();
  const invested: Record<Slot, number> = { weapon: 0, vitality: 0, spirit: 0 };
  const slotCount: Record<Slot, number> = { weapon: 0, vitality: 0, spirit: 0 };
  let actives = 0;
  const totalSlots = PHASE_ORDER.reduce((s, p) => s + slotsPerPhase[p], 0);

  for (const phase of PHASE_ORDER) {
    const def = PHASES[phase];
    for (let n = 0; n < slotsPerPhase[phase]; n++) {
      let best: { c: Candidate; score: ScoreParts } | null = null;
      for (const c of candidates) {
        const item = c.item;
        if (chosenIds.has(item.id) || !def.tiers.includes(item.tier)) continue;
        if (item.active && actives >= MAX_ACTIVE_ITEMS) continue;
        // An item that is a component of an already chosen upgrade would be a step back.
        if (chosen.some((x) => x.c.item.components.includes(item.id))) continue;
        const b = base.get(item.id)!;

        // Game phase: how close the item's average buy time is to the phase.
        const phaseFit = 1 / (1 + Math.abs(c.stat.avg_buy_time_s - def.centerS) / def.widthS);

        // Pair synergy with what is already in the build (permutation stats).
        let pair = 0;
        if (chosen.length > 0) {
          for (const x of chosen) pair += pairLift(item.id, x.c.item.id);
          pair = clamp(pair / chosen.length / WIN_RATE.fullScaleLift, -1, 1);
        }

        // Soul-investment thresholds crossed in this item's slot (hero cost_bonuses).
        const thresholds = hero.cost_bonuses[item.slot] ?? [];
        const before = invested[item.slot];
        const crossed = thresholds.filter((t) => t.threshold > before && t.threshold <= before + item.cost).length;
        const investment = Math.min(crossed, 3) * SLOT_FIT[spec.archetype][item.slot];

        const component = item.components.some((id) => chosenIds.has(id)) ? CONTEXT_WEIGHTS.componentBonus : 0;

        // Pull toward the archetype's slot mix.
        const shareAfter = (slotCount[item.slot] + 1) / totalSlots;
        const mix = 1 + CONTEXT_WEIGHTS.mixPull * (SLOT_MIX[spec.archetype][item.slot] - shareAfter);

        const total =
          (b.sum + CONTEXT_WEIGHTS.pairSynergy * pair + CONTEXT_WEIGHTS.investment * investment + component) *
          (0.6 + 0.4 * phaseFit) * mix;
        if (!best || total > best.score.total + 1e-12) {
          best = {
            c,
            score: { winRate: b.winRate, usage: b.usage, statValue: b.statValue, kit: b.kit, effect: b.effect, pairSynergy: pair, investment, total },
          };
        }
      }
      if (!best) break;
      chosen.push({ c: best.c, phase, score: best.score });
      chosenIds.add(best.c.item.id);
      invested[best.c.item.slot] += best.c.item.cost;
      slotCount[best.c.item.slot]++;
      if (best.c.item.active) actives++;
    }
  }

  // Buy order: by phase, then by the aggregate average buy time; components before upgrades.
  const phaseIndex = (p: Phase) => PHASE_ORDER.indexOf(p);
  chosen.sort(
    (a, b) =>
      phaseIndex(a.phase) - phaseIndex(b.phase) ||
      a.c.stat.avg_buy_time_s - b.c.stat.avg_buy_time_s ||
      a.c.item.cost - b.c.item.cost ||
      a.c.item.id - b.c.item.id,
  );

  let running = 0;
  const owned = new Map<number, number>();
  return chosen.map(({ c, phase, score }) => {
    // Upgrading from an owned component only costs the difference.
    const discount = c.item.components.reduce((s, id) => s + (owned.get(id) ?? 0), 0);
    const paid = Math.max(0, c.item.cost - discount);
    running += paid;
    owned.set(c.item.id, c.item.cost);
    return { item: c.item, phase, paid, runningSouls: running, winRate: c.winRate, usage: c.usage, score };
  });
}

export function generateBuilds(hero: Hero, items: Item[], analytics: HeroAnalytics, options: GeneratorOptions = {}): GeneratorResult {
  const kit = kitProfile(hero);
  const { candidates, baseWinRate } = buildCandidates(items, analytics);
  const pairLift = pairLookup(analytics, baseWinRate);
  const lateSlots = Math.round(clamp(options.lateSlots ?? PHASES.late.slots, LATE_SLOTS_RANGE.min, LATE_SLOTS_RANGE.max));
  const slotsPerPhase: Record<Phase, number> = { early: PHASES.early.slots, mid: PHASES.mid.slots, late: lateSlots };

  const builds: Build[] = BUILD_SPECS.map((spec) => {
    const buildItems = assemble(spec, hero, kit, candidates, pairLift, slotsPerPhase);
    return {
      id: spec.id,
      name: spec.name,
      tagline: spec.tagline,
      items: buildItems,
      totalSouls: buildItems.length ? buildItems[buildItems.length - 1].runningSouls : 0,
      abilityPlan: abilityPlan(hero, analytics.abilityOrders, spec.abilityRule),
    };
  });
  return { heroId: hero.id, kit, builds };
}
