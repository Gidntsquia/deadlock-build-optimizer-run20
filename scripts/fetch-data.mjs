// Downloads every snapshot the app needs. After one run the app works offline.
// Usage: npm run fetch-data
import { mkdir, writeFile, readFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const IMG = path.join(ROOT, 'public', 'img');
const API = 'https://api.deadlock-api.com';
// The spec's assets.deadlock-api.com host no longer resolves (NXDOMAIN, checked
// 2026-12-10). The same asset data is served under /v1/assets on the main API.
const ASSETS = `${API}/v1/assets`;

const ZERGGGY = 35187362;
const DEATHY = 87624911; // 'Deathy' from /v1/players/steam-search, 900+ Lash matches
const ZERGGGY_SAMPLE = 30;
// Players the builds are checked against. Validation only, never a generator input.
const VALIDATION_SAMPLES = [
  { account: ZERGGGY, heroId: 1, file: 'zergggy/infernus' },
  { account: DEATHY, heroId: 31, file: 'validation/deathy-lash' },
  { account: ZERGGGY, heroId: 63, file: 'validation/zergggy-mina' },
];
const WINDOW_DAYS = 30; // analytics window, keeps stats on the current patch
const PAUSE_MS = 250; // pause between API calls
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJSON(url, tries = 6) {
  for (let i = 0; i < tries; i++) {
    let res;
    try {
      res = await fetch(url, { headers: { accept: 'application/json' } });
    } catch (e) {
      if (i === tries - 1) throw e;
      await sleep(2000 * (i + 1));
      continue;
    }
    if (res.ok) {
      const remaining = Number(res.headers.get('ratelimit-remaining'));
      const limit = Number(res.headers.get('ratelimit-limit'));
      const json = await res.json();
      // If under 10% of the rate budget is left, wait for the window to reset.
      if (limit > 0 && remaining / limit < 0.1) {
        const reset = Number(res.headers.get('ratelimit-reset')) || 30;
        console.log(`  rate budget low, sleeping ${reset}s`);
        await sleep(reset * 1000);
      } else {
        await sleep(PAUSE_MS);
      }
      return json;
    }
    if (res.status === 429 || res.status >= 500) {
      const wait = (Number(res.headers.get('retry-after')) || 5 * (i + 1)) * 1000;
      console.log(`  ${res.status} on ${url}, retrying in ${wait / 1000}s`);
      await sleep(wait);
      continue;
    }
    throw new Error(`${res.status} ${res.statusText} for ${url}`);
  }
  throw new Error(`gave up on ${url}`);
}

async function save(rel, obj) {
  const file = path.join(DATA, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(obj));
}

const exists = (f) => access(f).then(() => true, () => false);

// Download images to public/img so the app shows them offline.
const imageJobs = [];
function localImage(url, dir, name) {
  if (!url || !/^https?:\/\/[^"]+\.(webp|png|jpg|svg)$/.test(url)) return null;
  const ext = path.extname(new URL(url).pathname) || '.webp';
  const rel = `img/${dir}/${name}${ext}`;
  imageJobs.push({ url, file: path.join(ROOT, 'public', rel) });
  return rel;
}
async function downloadImages() {
  let done = 0, failed = 0;
  const queue = [...imageJobs];
  async function worker() {
    for (;;) {
      const job = queue.shift();
      if (!job) return;
      if (await exists(job.file)) { done++; continue; }
      try {
        const res = await fetch(job.url);
        if (!res.ok) throw new Error(String(res.status));
        await mkdir(path.dirname(job.file), { recursive: true });
        await writeFile(job.file, Buffer.from(await res.arrayBuffer()));
        done++;
      } catch (e) {
        failed++;
        console.log(`  image failed: ${job.url} (${e.message})`);
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(`images: ${done} ok, ${failed} failed`);
}

const nonZero = (v) => v !== undefined && v !== null && !['0', '0.0', '', 'None'].includes(String(v));
const stripHtml = (s) =>
  String(s ?? '')
    .replace(/<svg[\s\S]*?<\/svg>/g, '')
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\s*\n\s*\n\s*/g, '¶')
    .replace(/\s+/g, ' ')
    .replace(/¶/g, '\n\n')
    .trim();

function trimItem(raw, idByClass) {
  const referenced = new Set();
  const sections = (raw.tooltip_sections ?? []).map((s) => ({
    type: s.section_type ?? null,
    attributes: (s.section_attributes ?? []).map((a) => {
      const props = (k) => {
        const list = (a[k] ?? []).map((p) => (typeof p === 'string' ? p : p?.name)).filter(Boolean);
        list.forEach((p) => referenced.add(p));
        return list;
      };
      return {
        text: a.loc_string ? stripHtml(a.loc_string) : null,
        properties: props('properties'),
        important: [...props('important_properties'), ...props('important_properties_with_icon')],
        elevated: props('elevated_properties'),
      };
    }),
  }));
  const properties = {};
  for (const [key, p] of Object.entries(raw.properties ?? {})) {
    const provided = p.provided_property_type && nonZero(p.value);
    if (!referenced.has(key) && !provided) continue;
    properties[key] = {
      value: p.value ?? null,
      label: p.label ?? null,
      prefix: p.prefix ?? null,
      postfix: p.postfix ?? null,
      type: p.provided_property_type ?? null,
      css: p.css_class ?? null,
      scale: p.scale_function?.stat_scale ?? null,
    };
  }
  return {
    id: raw.id,
    name: raw.name,
    class_name: raw.class_name,
    cost: raw.cost,
    tier: raw.item_tier,
    slot: raw.item_slot_type,
    shopable: !!raw.shopable,
    active: !!raw.is_active_item,
    activation: raw.activation ?? null,
    image: localImage(raw.shop_image_webp ?? raw.image_webp ?? raw.shop_image ?? raw.image, 'items', raw.id),
    description: stripHtml(raw.description?.desc ?? ''),
    components: (raw.component_items ?? []).map((c) => idByClass.get(c)).filter(Boolean),
    properties,
    sections,
  };
}

function trimAbility(raw) {
  const props = {};
  for (const [key, p] of Object.entries(raw.properties ?? {})) {
    if (!nonZero(p.value) || String(p.value) === '-1') continue;
    props[key] = {
      value: p.value,
      label: p.label ?? null,
      scale: p.scale_function?.stat_scale ?? null,
      scaleType: p.scale_function?.specific_stat_scale_type ?? null,
      scaleClass: p.scale_function?.class_name ?? null,
    };
  }
  return {
    id: raw.id,
    name: raw.name,
    class_name: raw.class_name,
    type: raw.ability_type ?? null,
    image: localImage(raw.image_webp ?? raw.image, 'abilities', raw.id),
    description: stripHtml(raw.description?.desc ?? ''),
    props,
  };
}

const isRealMatch = (m) => m.game_mode === 1 && (m.match_mode === 1 || m.match_mode === 4);

// Saves <file>-matches.json (all matches on the hero) and <file>-purchases.json
// (item purchases of the most recent real matchmaking matches) for each sample.
async function fetchValidationSamples(itemIds, onlyMissing = false) {
  const sampled = {};
  const histories = new Map();
  for (const { account, heroId, file } of VALIDATION_SAMPLES) {
    if (onlyMissing) {
      // Keep a sample that is already on disk, so its numbers do not move.
      try {
        sampled[file] = JSON.parse(await readFile(path.join(DATA, `${file}-purchases.json`), 'utf8')).length;
        console.log(`validation sample ${file}: kept (${sampled[file]} matches)`);
        continue;
      } catch {}
    }
    console.log(`validation sample ${file} (account ${account}, hero ${heroId})…`);
    if (!histories.has(account)) histories.set(account, await getJSON(`${API}/v1/players/${account}/match-history`));
    const onHero = histories
      .get(account)
      .filter((m) => m.hero_id === heroId)
      .sort((a, b) => b.start_time - a.start_time)
      .map((m) => ({
        match_id: m.match_id,
        start_time: m.start_time,
        game_mode: m.game_mode,
        match_mode: m.match_mode,
        duration_s: m.match_duration_s,
        net_worth: m.net_worth,
        won: m.match_result === m.player_team,
        real: isRealMatch(m),
      }));
    await save(`${file}-matches.json`, onHero);
    console.log(`  ${onHero.length} matches, ${onHero.filter((m) => m.real).length} real matchmaking`);

    const purchases = [];
    for (const m of onHero.filter((x) => x.real)) {
      if (purchases.length >= ZERGGGY_SAMPLE) break;
      let meta;
      try {
        meta = await getJSON(`${API}/v1/matches/${m.match_id}/metadata`);
      } catch (e) {
        console.log(`  match ${m.match_id} skipped: ${e.message}`);
        continue;
      }
      const info = meta.match_info ?? meta;
      const p = (info.players ?? []).find((x) => x.account_id === account);
      if (!p || p.hero_id !== heroId) continue;
      const bought = (p.items ?? [])
        .filter((i) => itemIds.has(i.item_id))
        .map((i) => ({ item_id: i.item_id, game_time_s: i.game_time_s, sold_time_s: i.sold_time_s ?? 0 }))
        .sort((a, b) => a.game_time_s - b.game_time_s);
      if (bought.length === 0) continue;
      purchases.push({
        match_id: m.match_id,
        start_time: m.start_time,
        match_mode: m.match_mode,
        duration_s: info.duration_s ?? m.duration_s,
        won: p.team === info.winning_team,
        net_worth: p.net_worth,
        items: bought,
      });
    }
    await save(`${file}-purchases.json`, purchases);
    console.log(`  purchases for ${purchases.length} matches`);
    sampled[file] = purchases.length;
  }
  return sampled;
}

// `node scripts/fetch-data.mjs --validation-only` fetches only the player
// samples that are not on disk yet and leaves the item, hero and analytics snapshots untouched.
async function validationOnly() {
  const items = JSON.parse(await readFile(path.join(DATA, 'items.json'), 'utf8'));
  const sampled = await fetchValidationSamples(new Set(items.map((i) => i.id)), true);
  const meta = JSON.parse(await readFile(path.join(DATA, 'meta.json'), 'utf8'));
  await save('meta.json', { ...meta, validation_sampled: sampled, validation_fetched_at: new Date().toISOString() });
}

async function main() {
  await mkdir(DATA, { recursive: true });
  await mkdir(IMG, { recursive: true });

  console.log('item catalog…');
  const rawItems = await getJSON(`${ASSETS}/items/by-type/upgrade`);
  const idByClass = new Map(rawItems.map((i) => [i.class_name, i.id]));
  const items = rawItems.map((i) => trimItem(i, idByClass));
  await save('items.json', items);
  const itemIds = new Set(items.map((i) => i.id));
  console.log(`  ${items.length} items (${items.filter((i) => i.shopable).length} currently shopable)`);

  console.log('heroes + abilities…');
  const rawHeroes = await getJSON(`${ASSETS}/heroes`);
  const rawAbilities = await getJSON(`${ASSETS}/items/by-type/ability`);
  const rawWeapons = await getJSON(`${ASSETS}/items/by-type/weapon`);
  const byClass = new Map([...rawAbilities, ...rawWeapons].map((a) => [a.class_name, a]));
  const active = rawHeroes
    .filter((h) => h.player_selectable && !h.disabled && !h.in_development)
    .sort((a, b) => a.name.localeCompare(b.name));
  const heroes = active.map((h) => {
    const weapon = byClass.get(h.items?.weapon_primary)?.weapon_info ?? {};
    const abilities = ['signature1', 'signature2', 'signature3', 'signature4']
      .map((k) => byClass.get(h.items?.[k]))
      .filter(Boolean)
      .map(trimAbility);
    const start = h.starting_stats ?? {};
    const lvl = h.standard_level_up_upgrades ?? {};
    return {
      id: h.id,
      name: h.name,
      class_name: h.class_name,
      hero_type: h.hero_type ?? null,
      gun_tag: h.gun_tag ?? null,
      color: h.colors?.style_hex ?? null,
      icon: localImage(h.images?.icon_image_small_webp ?? h.images?.icon_image_small, 'heroes', h.id),
      base: {
        health: start.max_health?.value ?? 0,
        bullet_damage: weapon.bullet_damage ?? 0,
        bullets: weapon.bullets ?? 1,
        cycle_time: weapon.cycle_time ?? 0,
        clip_size: weapon.clip_size ?? 0,
      },
      growth: {
        bullet_damage: lvl.MODIFIER_VALUE_BASE_BULLET_DAMAGE_FROM_LEVEL ?? 0,
        health: lvl.MODIFIER_VALUE_BASE_HEALTH_FROM_LEVEL ?? 0,
        spirit_power: lvl.MODIFIER_VALUE_TECH_POWER ?? 0,
        melee: lvl.MODIFIER_VALUE_BASE_MELEE_DAMAGE_FROM_LEVEL ?? 0,
      },
      cost_bonuses: Object.fromEntries(
        Object.entries(h.cost_bonuses ?? {}).map(([slot, list]) => [
          slot,
          (list ?? []).map((b) => ({ threshold: b.gold_threshold, bonus: b.bonus })),
        ]),
      ),
      abilities,
    };
  });
  await save('heroes.json', heroes);
  console.log(`  ${heroes.length} active heroes`);

  // Round the window start to a UTC day so repeated runs hit the API's cache.
  const day = 86400;
  const minTs = Math.floor(Date.now() / 1000 / day) * day - WINDOW_DAYS * day;
  console.log(`per-hero analytics (last ${WINDOW_DAYS} days)…`);
  for (const h of heroes) {
    const q = `hero_id=${h.id}&min_unix_timestamp=${minTs}`;
    const itemStats = await getJSON(`${API}/v1/analytics/item-stats?${q}`);
    const orders = await getJSON(`${API}/v1/analytics/ability-order-stats?${q}&min_matches=30`);
    const pairs = await getJSON(`${API}/v1/analytics/item-permutation-stats?${q}&comb_size=2&min_matches=50`);
    await save(`analytics/${h.id}.json`, {
      hero_id: h.id,
      window_days: WINDOW_DAYS,
      min_unix_timestamp: minTs,
      // item-stats: one row per item
      itemStats: itemStats
        .filter((s) => itemIds.has(s.item_id))
        .map((s) => ({
          item_id: s.item_id,
          wins: s.wins,
          losses: s.losses,
          matches: s.matches,
          players: s.players,
          avg_buy_time_s: Math.round(s.avg_buy_time_s),
          avg_sell_time_s: Math.round(s.avg_sell_time_s ?? 0),
          sold: s.sold ?? 0,
        }))
        .sort((a, b) => a.item_id - b.item_id),
      // ability-order-stats: the 80 most played level-up sequences
      abilityOrders: orders
        .sort((a, b) => b.matches - a.matches || a.abilities.join().localeCompare(b.abilities.join()))
        .slice(0, 80)
        .map((o) => ({ abilities: o.abilities, wins: o.wins, losses: o.losses, matches: o.matches })),
      // item-permutation-stats (pairs): the 1000 most played pairs as [a, b, wins, matches]
      itemPairs: pairs
        .sort((a, b) => b.matches - a.matches || a.item_ids.join().localeCompare(b.item_ids.join()))
        .slice(0, 1000)
        .map((p) => [p.item_ids[0], p.item_ids[1], p.wins, p.matches]),
    });
    console.log(`  ${h.name}: ${itemStats.length} items, ${orders.length} orders, ${pairs.length} pairs`);
  }

  const sampled = await fetchValidationSamples(itemIds);

  await save('meta.json', {
    fetched_at: new Date().toISOString(),
    window_days: WINDOW_DAYS,
    min_unix_timestamp: minTs,
    heroes: heroes.length,
    items: items.length,
    zergggy_sampled: sampled['zergggy/infernus'],
    validation_sampled: sampled,
  });

  console.log('images…');
  await downloadImages();
  console.log('done');
}

(process.argv.includes('--validation-only') ? validationOnly() : main()).catch((e) => {
  console.error(e);
  process.exit(1);
});
