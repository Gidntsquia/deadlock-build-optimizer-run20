// Shapes of the JSON snapshots written by scripts/fetch-data.mjs.
export type Slot = 'weapon' | 'vitality' | 'spirit';

export interface ItemProperty {
  value: string | number | null;
  label: string | null;
  prefix: string | null;
  postfix: string | null;
  type: string | null; // provided_property_type, e.g. MODIFIER_VALUE_FIRE_RATE
  css: string | null;
  scale: number | null;
}

export interface ItemSectionAttribute {
  text: string | null;
  properties: string[];
  important: string[];
  elevated: string[];
}

export interface ItemSection {
  type: string | null; // innate | passive | active
  attributes: ItemSectionAttribute[];
}

export interface Item {
  id: number;
  name: string;
  class_name: string;
  cost: number;
  tier: number;
  slot: Slot;
  shopable: boolean;
  active: boolean;
  activation: string | null;
  image: string | null;
  description: string;
  components: number[];
  properties: Record<string, ItemProperty>;
  sections: ItemSection[];
}

export interface AbilityProp {
  value: string | number;
  label: string | null;
  scale: number | null;
  scaleType: string | null;
  scaleClass: string | null;
}

export interface Ability {
  id: number;
  name: string;
  class_name: string;
  type: string | null;
  image: string | null;
  description: string;
  props: Record<string, AbilityProp>;
}

export interface Hero {
  id: number;
  name: string;
  class_name: string;
  hero_type: string | null;
  gun_tag: string | null;
  color: string | null;
  icon: string | null;
  base: { health: number; bullet_damage: number; bullets: number; cycle_time: number; clip_size: number };
  growth: { bullet_damage: number; health: number; spirit_power: number; melee: number };
  cost_bonuses: Record<string, { threshold: number; bonus: number }[]>;
  abilities: Ability[];
}

export interface ItemStat {
  item_id: number;
  wins: number;
  losses: number;
  matches: number;
  players: number;
  avg_buy_time_s: number;
  avg_sell_time_s: number;
  sold: number;
}

export interface AbilityOrderStat {
  abilities: number[];
  wins: number;
  losses: number;
  matches: number;
}

/** Aggregate analytics for one hero. The generator's only match-data input. */
export interface HeroAnalytics {
  hero_id: number;
  window_days: number;
  min_unix_timestamp: number;
  itemStats: ItemStat[];
  abilityOrders: AbilityOrderStat[];
  itemPairs: [number, number, number, number][]; // [itemA, itemB, wins, matches]
}

export type Phase = 'early' | 'mid' | 'late';

export interface ScoreParts {
  winRate: number;
  usage: number;
  statValue: number;
  kit: number;
  effect: number;
  pairSynergy: number;
  investment: number;
  total: number;
}

export interface BuildItem {
  item: Item;
  phase: Phase;
  paid: number; // cost after component discount
  runningSouls: number;
  winRate: number; // raw aggregate win rate with the item
  usage: number; // share of the hero's matches with the item
  score: ScoreParts;
}

export interface AbilityStep {
  step: number;
  abilityId: number;
  kind: 'unlock' | 'upgrade';
  tier: 0 | 1 | 2 | 3; // 0 = unlock, 1-3 = upgrade tier
  apCost: number;
  inferred: boolean; // true when appended to complete the sampled sequence
}

export interface AbilityPlan {
  steps: AbilityStep[];
  unlockOrder: number[];
  maxOrder: number[];
  source: { matches: number; winRate: number; rule: string };
}

export interface Build {
  id: string;
  name: string;
  tagline: string;
  items: BuildItem[];
  totalSouls: number;
  abilityPlan: AbilityPlan;
}

export interface KitProfile {
  gunAffinity: number;
  spiritAffinity: number;
  onHit: boolean;
  damageOverTime: boolean;
  notes: string[];
}

export interface GeneratorOptions {
  /** Number of late-game items (3-5). Set by the personalization step. */
  lateSlots?: number;
}

export interface GeneratorResult {
  heroId: number;
  kit: KitProfile;
  builds: Build[];
}

export interface ZergggyMatch {
  match_id: number;
  start_time: number;
  match_mode: number;
  duration_s: number;
  won: boolean;
  net_worth: number;
  items: { item_id: number; game_time_s: number; sold_time_s: number }[];
}

export interface UserSnapshot {
  account_id: number;
  total_matches: number;
  matches: [number, number, number, number][]; // [hero_id, duration_s, won, start_time]
}
