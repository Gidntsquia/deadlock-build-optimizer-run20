// Every tunable number of the generator lives here and is documented in the README.
// The component weights, pairSynergy and investment were tuned against Zergggy's Infernus core set
// on 2026-12-10 at the owner's request, so the agreement figures are no longer a held-out result.
import type { Slot, Phase } from '../types.ts';

export type Archetype = 'gun' | 'spirit' | 'balanced';

/** Weights of the five per-item score components (sum = 1). */
export const COMPONENT_WEIGHTS = {
  winRate: 0.323, // tier-adjusted, shrunk win-rate lift
  usage: 0.323, // how often the hero's players buy it
  statValue: 0.064, // archetype-weighted stat value per soul
  kit: 0.064, // fit with the hero's kit and stat growth
  effect: 0.226, // passive / active effect on top of raw stats
};

/** Extra terms added while the build is assembled. */
export const CONTEXT_WEIGHTS = {
  pairSynergy: 0.1, // pair win-rate lift with items already in the build
  investment: 0.025, // per soul-investment threshold crossed in the item's slot
  componentBonus: 0.04, // upgrade whose component is already owned
  mixPull: 0.6, // strength of the pull toward the archetype's slot mix
};

export const WIN_RATE = {
  priorMatches: 400, // shrinkage: pseudo-matches at the tier's baseline win rate
  fullScaleLift: 0.05, // +5pp lift over tier baseline = score 1, -5pp = score 0
};

export const MIN_ITEM_MATCHES_SHARE = 0.02; // ignore items bought in <2% as many matches as the hero's most bought item
export const MAX_ACTIVE_ITEMS = 4; // the game has 4 active-item keys

/** Souls-equivalent value of one unit of each stat, and the stat's family. */
export const STAT_VALUES: Record<string, { souls: number; family: 'gun' | 'spirit' | 'vitality' | 'utility'; tag?: string }> = {
  MODIFIER_VALUE_WEAPON_DAMAGE_INCREASE: { souls: 55, family: 'gun' },
  MODIFIER_VALUE_FIRE_RATE: { souls: 70, family: 'gun', tag: 'fireRate' },
  MODIFIER_VALUE_AMMO_CLIP_SIZE_PERCENT: { souls: 14, family: 'gun', tag: 'ammo' },
  MODIFIER_VALUE_AMMO_CLIP_SIZE: { souls: 40, family: 'gun', tag: 'ammo' },
  MODIFIER_VALUE_BULLET_LIFESTEAL: { souls: 45, family: 'gun' },
  MODIFIER_VALUE_BONUS_BULLET_SPEED_PERCENT: { souls: 5, family: 'gun' },
  MODIFIER_VALUE_BULLET_AND_MELEE_RESIST_REDUCTION: { souls: 90, family: 'gun' },
  MODIFIER_VALUE_CLOSE_RANGE_WEAPON_DAMAGE_INCREASE: { souls: 30, family: 'gun' },
  MODIFIER_VALUE_LONG_RANGE_BULLET_DAMAGE_INCREASE: { souls: 30, family: 'gun' },
  MODIFIER_VALUE_RELOAD_SPEED: { souls: 15, family: 'gun' },
  MODIFIER_VALUE_MELEE_DAMAGE_INCREASE: { souls: 15, family: 'gun' },
  MODIFIER_VALUE_TECH_POWER: { souls: 90, family: 'spirit', tag: 'spiritPower' },
  MODIFIER_VALUE_TECH_POWER_PERCENT: { souls: 120, family: 'spirit', tag: 'spiritPower' },
  MODIFIER_VALUE_TECH_DAMAGE_MULTIPLIER: { souls: 120, family: 'spirit' },
  MODIFIER_VALUE_COOLDOWN_REDUCTION_PERCENTAGE: { souls: 90, family: 'spirit' },
  MODIFIER_VALUE_COOLDOWN_BETWEEN_CHARGE_REDUCTION_PERCENTAGE: { souls: 30, family: 'spirit' },
  MODIFIER_VALUE_BONUS_ABILITY_DURATION_PERCENTAGE: { souls: 50, family: 'spirit', tag: 'duration' },
  MODIFIER_VALUE_BONUS_ABILITY_CHARGES: { souls: 900, family: 'spirit' },
  MODIFIER_VALUE_TECH_RANGE_PERCENT: { souls: 22, family: 'spirit' },
  MODIFIER_VALUE_TECH_RADIUS_PERCENT: { souls: 22, family: 'spirit' },
  MODIFIER_VALUE_TECH_LIFESTEAL: { souls: 45, family: 'spirit' },
  MODIFIER_VALUE_TECH_RESIST_REDUCTION: { souls: 90, family: 'spirit' },
  MODIFIER_VALUE_HEALTH_MAX: { souls: 5, family: 'vitality' },
  MODIFIER_VALUE_BARRIER_HEALTH: { souls: 3, family: 'vitality' },
  MODIFIER_VALUE_OUT_OF_COMBAT_HEALTH_REGEN: { souls: 250, family: 'vitality' },
  MODIFIER_VALUE_HEALTH_REGEN_PER_SECOND: { souls: 250, family: 'vitality' },
  MODIFIER_VALUE_TECH_RESIST: { souls: 70, family: 'vitality' },
  MODIFIER_VALUE_BULLET_ARMOR_DAMAGE_RESIST: { souls: 70, family: 'vitality' },
  MODIFIER_VALUE_MELEE_RESIST: { souls: 20, family: 'vitality' },
  MODIFIER_VALUE_STATUS_RESISTANCE: { souls: 40, family: 'vitality' },
  MODIFIER_VALUE_HEAL_AMP_REGEN_PERCENT: { souls: 25, family: 'vitality' },
  MODIFIER_VALUE_HEAL_AMP_RECEIVE_PERCENT: { souls: 25, family: 'vitality' },
  MODIFIER_VALUE_MOVEMENT_SPEED_MAX: { souls: 500, family: 'utility' },
  MODIFIER_VALUE_SPRINT_SPEED_BONUS: { souls: 250, family: 'utility' },
  MODIFIER_VALUE_STAMINA: { souls: 500, family: 'utility' },
  MODIFIER_VALUE_STAMINA_REGEN_PER_SECOND_PERCENTAGE: { souls: 20, family: 'utility' },
  MODIFIER_VALUE_MOVEMENT_SLOW_RESISTANCE: { souls: 15, family: 'utility' },
};

/** A stat line is capped at this multiple of the item's cost so one odd unit cannot dominate. */
export const STAT_LINE_CAP = 1.2;
/** Souls of stat value per soul spent that count as a perfect statValue score. */
export const STAT_VALUE_FULL = 1.6;

/** How much each stat family counts for each archetype. */
export const FAMILY_WEIGHTS: Record<Archetype, Record<'gun' | 'spirit' | 'vitality' | 'utility', number>> = {
  gun: { gun: 1.0, spirit: 0.3, vitality: 0.6, utility: 0.5 },
  spirit: { gun: 0.3, spirit: 1.0, vitality: 0.6, utility: 0.5 },
  balanced: { gun: 0.7, spirit: 0.7, vitality: 0.7, utility: 0.6 },
};

/** How well an item's shop slot fits the archetype (kit component). */
export const SLOT_FIT: Record<Archetype, Record<Slot, number>> = {
  gun: { weapon: 1.0, vitality: 0.55, spirit: 0.3 },
  spirit: { weapon: 0.3, vitality: 0.55, spirit: 1.0 },
  balanced: { weapon: 0.7, vitality: 0.7, spirit: 0.7 },
};

/** Target share of build items per slot; the greedy pick is pulled toward it. */
export const SLOT_MIX: Record<Archetype, Record<Slot, number>> = {
  gun: { weapon: 0.5, vitality: 0.3, spirit: 0.2 },
  spirit: { weapon: 0.2, vitality: 0.3, spirit: 0.5 },
  balanced: { weapon: 0.34, vitality: 0.33, spirit: 0.33 },
};

/** Kit multipliers applied to tagged stats when the hero's kit calls for them. */
export const KIT_BOOSTS = {
  onHitFireRate: 1.5, // fire rate + ammo, hero has an on-hit build-up ability
  dotDuration: 1.4, // ability duration, hero deals damage over time
  dotSpiritPower: 1.15, // spirit power, hero deals damage over time
};

/** Game phases: which tiers may be bought, when, and how many items. */
export const PHASES: Record<Phase, { tiers: number[]; centerS: number; widthS: number; slots: number }> = {
  early: { tiers: [1, 2], centerS: 240, widthS: 600, slots: 5 },
  mid: { tiers: [2, 3], centerS: 840, widthS: 600, slots: 5 },
  late: { tiers: [3, 4], centerS: 1500, widthS: 600, slots: 4 },
};
export const PHASE_ORDER: Phase[] = ['early', 'mid', 'late'];
export const LATE_SLOTS_RANGE = { min: 3, max: 5 };

export const ABILITY_ORDER = {
  minShare: 0.01, // a sequence needs 1% of the sampled sequences' matches
  priorMatches: 1000, // shrinkage toward the hero's average for the win-rate pick
  upgradeApCost: [1, 2, 5], // ability points for upgrade tier 1, 2, 3
};
