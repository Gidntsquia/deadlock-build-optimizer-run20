// Reads the hero's kit and stat growth from the assets data.
import type { Hero, KitProfile } from '../types.ts';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const ON_HIT_KEY = /BuildUp|PerBullet|PerShot|OnHit|BulletProc|WeaponHit/i;
const DOT_KEY = /^(DPS|Dps)$|Burn|Dot|Bleed|DamagePerSecond/;

export function kitProfile(hero: Hero): KitProfile {
  const notes: string[] = [];

  // Spirit affinity: how strongly the four abilities scale with spirit power.
  let scaleSum = 0;
  let onHit = false;
  let dot = false;
  for (const a of hero.abilities) {
    let best = 0;
    for (const [key, p] of Object.entries(a.props)) {
      if (p.scale && p.scale > best && (p.scaleType === 'ETechPower' || p.scaleType === null)) best = p.scale;
      if (ON_HIT_KEY.test(key)) onHit = true;
      if (DOT_KEY.test(key)) dot = true;
    }
    scaleSum += Math.min(best, 2);
  }
  const growthBonus = clamp(hero.growth.spirit_power / 2, 0, 1) * 0.15;
  const spiritAffinity = clamp(scaleSum / Math.max(1, hero.abilities.length) / 1.2 + growthBonus, 0.2, 1);

  // Gun affinity: bullet DPS at level 20 (base + per-level growth), from weapon data.
  const perShot = (hero.base.bullet_damage + 20 * hero.growth.bullet_damage) * Math.max(1, hero.base.bullets);
  const dps20 = hero.base.cycle_time > 0 ? perShot / hero.base.cycle_time : 0;
  const gunAffinity = clamp(dps20 / 110, 0.2, 1);

  notes.push(`Gun DPS at level 20 ≈ ${dps20.toFixed(0)} (gun affinity ${gunAffinity.toFixed(2)})`);
  notes.push(
    `Mean ability spirit scaling ${(scaleSum / Math.max(1, hero.abilities.length)).toFixed(2)}, +${hero.growth.spirit_power} spirit power per level (spirit affinity ${spiritAffinity.toFixed(2)})`,
  );
  if (onHit) notes.push('Has an ability that builds up on weapon hits: fire rate and ammo are worth more');
  if (dot) notes.push('Deals damage over time: ability duration and spirit power are worth more');

  return { gunAffinity, spiritAffinity, onHit, damageOverTime: dot, notes };
}
