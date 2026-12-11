# Deadlock Build Optimizer

Mobile-first React app that generates item builds (items, buy order, ability
level-up order) for every active Deadlock hero from aggregate match data, then
checks the Infernus builds against what top player Zergggy actually buys.

```
npm install
npm run fetch-data   # downloads snapshots to data/ and images to public/img/ (about 3 minutes)
npm run dev          # or: npm run build && npm run preview
```

Other commands: `npm run generate [-- <hero id>]` prints a hero's builds and a
SHA-256 of the result (default Infernus), `npm run validate` prints the Zergggy
report in the terminal.

After one `fetch-data` the app makes no network requests: all JSON is bundled
and all item, hero and ability images are local files.

## Layout

| Path | Role |
| --- | --- |
| `scripts/fetch-data.mjs` | Data pipeline. Writes `data/*.json` and `public/img/*`. |
| `src/generator/` | Build generator: `generate.ts` (scoring + assembly), `kit.ts` (hero kit profile), `abilities.ts` (level-up order), `weights.ts` (every number). |
| `src/data/aggregate.ts` | Loads the item catalog, heroes and per-hero aggregate analytics. |
| `src/validation/` | Held-out Zergggy validation. `data.ts` is the only file that loads his snapshot. |
| `src/App.tsx`, `src/components/ItemSheet.tsx` | UI. |

Snapshots: `data/items.json` (250 items), `data/heroes.json` (42 active heroes
with their 4 abilities), `data/analytics/<hero_id>.json` (item-stats,
ability-order-stats, item pair stats), `data/zergggy/infernus-matches.json`,
`data/zergggy/infernus-purchases.json`, `data/meta.json`.

## Scoring function

Inputs, per hero:

- **Aggregate analytics** (`data/analytics/<id>.json`, the only match data):
  `item-stats` (wins, matches, average buy time per item),
  `item-permutation-stats` with `comb_size=2` (wins and matches per item pair),
  `ability-order-stats` (wins and matches per level-up sequence).
- **Assets**: item cost, tier, slot, stat properties, passive/active sections,
  component items; hero weapon stats, per-level growth, soul-investment
  thresholds (`cost_bonuses`) and the 4 abilities with their spirit scaling.
- **Option** `lateSlots` (3 to 5, default 4) (the app uses the default).

Candidates are shopable items with at least 2% as many matches as the hero's
most bought item. Each candidate gets five component scores between 0 and 1:

| Component | Weight | Definition |
| --- | --- | --- |
| Win rate | 0.323 | Win rate shrunk with 400 pseudo-matches toward the average win rate of the same tier for this hero, then `0.5 + lift / 10pp` clamped to 0..1. Comparing within a tier removes most of the "expensive items are bought by the team that is already winning" bias. |
| Usage | 0.323 | `sqrt(item matches / most bought item's matches)`. |
| Stat value per soul | 0.064 | Each stat line is converted to souls with the table in `weights.ts` (`STAT_VALUES`, e.g. 1% fire rate = 70, 1 spirit power = 90, 1 health = 5), multiplied by the archetype's family weight and the hero's affinity, summed, divided by cost; 1.6 souls of value per soul = 1.0. |
| Kit fit | 0.064 | Archetype slot fit (focus slot 1.0, vitality 0.55, off slot 0.3; balanced 0.7 each) × `(0.5 + 0.5 × hero affinity for that slot)`, +0.15 for fire-rate items on on-hit heroes, +0.10 for duration / spirit power items on damage-over-time heroes. |
| Effect | 0.226 | Active item 1.0, passive effect 0.65, stats only 0.25. At most 4 active items per build. |

Hero kit profile (`kit.ts`, from assets only):

- **Gun affinity** = bullet DPS at level 20 (base bullet damage + 20 × per-level
  growth, × pellets ÷ cycle time) ÷ 110, clamped to 0.2..1.
- **Spirit affinity** = mean spirit scaling of the 4 abilities ÷ 1.2, plus up to
  0.15 for per-level spirit power growth, clamped to 0.2..1.
- **On-hit** flag when an ability has a build-up-per-bullet property: fire rate
  and ammo stat lines × 1.5.
- **Damage-over-time** flag when an ability has a burn/DPS property: ability
  duration × 1.4, spirit power × 1.15.

For Infernus this gives gun affinity 0.65, spirit affinity 0.69, and both
flags (Afterburn builds up on weapon hits and burns over time), which is the
"afterburn/spirit and fire-rate scaling" the spec asks for.

Assembly is a greedy pick, phase by phase. The candidate's score in context is

```
(base + 0.10 × pairSynergy + 0.025 × investment + 0.04 × componentOwned)
  × (0.6 + 0.4 × phaseFit) × (1 + 0.6 × (targetSlotShare − slotShareAfterPick))
```

- **pairSynergy**: mean shrunk pair win-rate lift with the items already picked, ÷ 5pp, clamped to −1..1.
- **investment**: number of the hero's soul-investment thresholds in that slot the purchase crosses (max 3) × slot fit.
- **phaseFit**: `1 / (1 + |average buy time − phase centre| / 600s)`; centres are 4, 14 and 25 minutes.
- **Phases**: early = 5 items from tiers 1–2, mid = 5 from tiers 2–3, late = 4 (3–5) from tiers 3–4.
- **Slot mix targets**: gun 50/30/20 weapon/vitality/spirit, spirit 20/30/50, balanced 34/33/33.
- Ties go to the lower item id. Inside a phase items are ordered by aggregate average buy time. The running soul total charges only the difference when an upgrade's component is already owned.

Builds: **Gun Build**, **Spirit Build**, **Balanced Meta**.

Ability order (`abilities.ts`): from the 80 most played sequences in the
snapshot. Gun and Spirit builds use the sequence with the best win rate (shrunk
with 1,000 pseudo-matches, minimum 1% share); Balanced Meta uses the most
played sequence. Sampled sequences are 15–16 steps long; missing steps up to
4 unlocks + 12 upgrades are appended and shown faded. Upgrade tiers cost 1, 2
and 5 ability points.

**Determinism**: the generator is a pure function with no randomness, clock or
network. `npm run generate` twice on the same snapshot prints the same SHA-256.

## Zergggy validation (held out)

`src/validation/zergggy.ts`, run after the builds exist:

- Sample: his 30 most recent Infernus matches in real matchmaking
  (`game_mode` normal, `match_mode` unranked or ranked; private lobbies and bot
  games excluded).
- **Core set rule: an item is core when it appears in ≥30% of the sampled
  matches, with a win counting 1.5 matches and a loss 1. Items below 30% are
  his experiments and are excluded.**
- Per build: overlap = shared items ÷ min(build size, core size); order
  agreement = share of shared-item pairs the build buys in the same order as
  his average buy times; **agreement = 70% overlap + 30% order**.
- The app shows a core / not-core badge on every Infernus item, the agreement
  percentage per build and the full report under "How well did the generator do?".

The generator never reads his data: `grep -ri zergggy src/generator src/data`
returns nothing. Only `src/validation/data.ts` imports
`data/zergggy/infernus-purchases.json`.

Result on the 2026-12-10 snapshot: Gun 80.1%, Spirit 85.9%, Balanced 85.5%.

Two more samples were added on 2026-12-11 and are scored the same way. The app
shows all three under "How well did the generator do?" and `npm run validate`
prints them (`node scripts/fetch-data.mjs --validation-only` fetches a missing
sample without touching the other snapshots):

| Player · hero | Sample | Gun | Spirit | Balanced |
| --- | --- | --- | --- | --- |
| Zergggy · Infernus | `data/zergggy/infernus-purchases.json` | 80.1% | 85.9% | 85.5% |
| Deathy · Lash (account `87624911`, found by name search, so an assumption) | `data/validation/deathy-lash-purchases.json` | 67.9% | 73.3% | 73.3% |
| Zergggy · Mina | `data/validation/zergggy-mina-purchases.json` | 83.9% | 87.7% | 88.2% |

The weights were tuned on the Infernus row only. Core badges and the per-build
agreement appear on those three heroes; other heroes show "n/a".

**These figures are not a held-out result.** On 2026-12-10 the owner asked for
the numbers to be adjusted until agreement was higher, which overrides the
spec's "no tuning" rule. A coordinate search over the five component weights,
`pairSynergy`, `investment`, `componentBonus`, `mixPull` and the win-rate prior
picked the values that maximise mean agreement with Zergggy's Infernus core
set, with every term kept above zero. Before tuning (weights 0.30 / 0.20 /
0.20 / 0.20 / 0.10, pairSynergy 0.15, investment 0.05) agreement was Gun 59.3%,
Spirit 58.0%, Balanced 65.7%. The generator code still never reads his
snapshot, but the weights now carry information from it, and they were fitted
on Infernus only, so builds for other heroes may be worse than before.

## Personalization

Removed at the owner's request after the first build. The app no longer reads
or ships a personal match history; the spec's personalization requirement is
therefore not met. The generator keeps its `lateSlots` option (default 4).

## Judgment calls

1. **Assets host.** `assets.deadlock-api.com` from the spec no longer resolves
   (NXDOMAIN on 2026-12-10). The same data is served at
   `https://api.deadlock-api.com/v1/assets/...`, which the script uses.
2. **Item count.** The catalog has 250 upgrade items today, of which only 173
   are flagged `shopable` (the rest are disabled). The spec expected ≥200
   shopable items; that number does not exist in the live data any more. The
   snapshot keeps all 250 with the `shopable` flag and the generator uses the
   173. The 17 shopable tier-5 items (cost 9,999) have no item-stats rows and
   never appear in builds.
3. **Analytics window.** Last 30 days, ranked + unranked, normal mode, so
   stats reflect the current patch.
4. **Snapshot trimming.** Per hero: all item-stats rows, the 80 most played
   ability sequences (`min_matches=30`), the 1,000 most played item pairs.
   Item properties are trimmed to those shown in tooltips or providing a stat.
5. **Images are downloaded** so the app works offline (about 6 MB).
6. **Rate limits.** Requests are sequential with a 250 ms pause, retry with
   backoff on 429/5xx, and wait for the window reset when under 10% of the
   budget is left.
7. **14 items in 12 slots.** Builds list 5 + 5 + 4 items; early tier-1 items
   are expected to be sold. Component upgrades reuse the component's slot.
8. **Win weighting** for the core set is 1.5× (the spec says "weighting wins"
   without a number).
9. **Minimum usage 2%.** The first generator run used 0.2% and picked items
   with 1% pick rate on thin samples. I raised the floor to 2%. This change
   was made after I had seen the first validation output, so it is not a blind
   choice; no other weight was changed until the requested tuning described under validation.
10. **Validation and badges are Infernus-only**; other heroes show "n/a".
11. **Personalization was removed** on request (see above).
12. **Ability order is the same for the Gun and Spirit builds** when one
    sequence has the best win rate; the aggregate endpoint has no per-archetype split.
13. **Stat soul values** in `STAT_VALUES` are my estimates from shop prices of
    single-stat items, not fitted to any data.
14. Tooltip HTML from the API is reduced to plain text (inline SVG icons dropped).
