import { useEffect, useMemo, useState } from 'react';
import userJson from '../data/user.json';
import { ItemSheet } from './components/ItemSheet.tsx';
import { heroes, items, loadAnalytics, meta } from './data/aggregate.ts';
import { generateBuilds } from './generator/generate.ts';
import { PHASE_ORDER } from './generator/weights.ts';
import { personalInsight } from './personal.ts';
import type { AbilityPlan, Build, BuildItem, Hero, HeroAnalytics, Item, Phase, UserSnapshot } from './types.ts';
import { img, pct, souls } from './util.ts';
import { VALIDATION_HERO_ID, zergggyMatches } from './validation/data.ts';
import { computeCoreSet, validateBuild, CORE_THRESHOLD, type BuildValidation, type CoreSet } from './validation/zergggy.ts';

const user = userJson as unknown as UserSnapshot;
const DEFAULT_HERO = 1; // Infernus
const PHASE_LABEL: Record<Phase, string> = { early: 'Early Game', mid: 'Mid Game', late: 'Late Game' };
const itemById = new Map(items.map((i) => [i.id, i]));

function CoreBadge({ core }: { core: boolean | undefined }) {
  if (core === undefined) return null;
  return (
    <span className={core ? 'badge core' : 'badge notcore'} data-testid="core-badge">
      {core ? 'Zergggy core' : 'Not core'}
    </span>
  );
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

function ItemRow({ b, core, onOpen }: { b: BuildItem; core: boolean | undefined; onOpen: (i: Item) => void }) {
  return (
    <li>
      <button className={`shop-card slot-${b.item.slot}`} onClick={() => onOpen(b.item)} data-testid="build-item" data-item-id={b.item.id}>
        <span className="shop-art">
          <img src={img(b.item.image)} alt="" width={56} height={56} loading="lazy" />
          <span className="tier-tab" aria-label={`Tier ${b.item.tier}`}>{ROMAN[b.item.tier] ?? b.item.tier}</span>
          {b.item.active && <span className="active-tag">ACTIVE</span>}
        </span>
        <span className="shop-name">{b.item.name}</span>
        <span className="shop-cost">
          <span className="cost" data-testid="item-cost">{souls(b.item.cost)}</span>
          {b.paid !== b.item.cost && <span className="paid">pay {souls(b.paid)}</span>}
          <span className="running" data-testid="running-total">Σ {souls(b.runningSouls)}</span>
        </span>
        <CoreBadge core={core} />
      </button>
    </li>
  );
}

function AbilityOrder({ hero, plan }: { hero: Hero; plan: AbilityPlan }) {
  const name = (id: number) => hero.abilities.find((a) => a.id === id)?.name ?? String(id);
  return (
    <section className="card" data-testid="ability-order">
      <h3>Ability Point Order</h3>
      <div className="ap-grid">
        {hero.abilities.map((a) => (
          <div className="ap-row" key={a.id}>
            <span className="ap-icon">{a.image && <img src={img(a.image)} alt="" width={30} height={30} />}</span>
            <div className="ap-main">
              <span className="ap-name" data-testid="ability-name">{a.name}</span>
              <div className="ap-track">
                {plan.steps.map((s) => (
                  <span
                    key={s.step}
                    className={s.abilityId === a.id ? `ap-chip ${s.kind}${s.inferred ? ' inferred' : ''}` : 'ap-gap'}
                    title={s.abilityId === a.id ? `Step ${s.step}: ${s.kind === 'unlock' ? 'unlock' : `upgrade tier ${s.tier} (${s.apCost} AP)`}` : undefined}
                  >
                    {s.abilityId === a.id ? (s.kind === 'unlock' ? '◆' : s.apCost) : ''}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
      <p className="legend">Steps run left to right. Purple ◆ = unlock. 1 / 2 / 5 = ability points spent on upgrade tier 1 / 2 / 3.</p>
      <dl className="orders">
        <dt>Unlock order</dt>
        <dd data-testid="unlock-order">{plan.unlockOrder.map(name).join(' → ')}</dd>
        <dt>Max (tier 3) order</dt>
        <dd data-testid="max-order">{plan.maxOrder.map(name).join(' → ')}</dd>
      </dl>
      <ol className="steps" data-testid="ability-steps">
        {plan.steps.map((s) => (
          <li key={s.step} className={s.inferred ? 'inferred' : ''}>
            <b>{s.step}.</b> {name(s.abilityId)} <i>{s.kind === 'unlock' ? 'unlock' : `T${s.tier}`}</i>
          </li>
        ))}
      </ol>
      <p className="legend">
        Source: {plan.source.rule}
        {plan.source.matches > 0 && ` (${souls(plan.source.matches)} matches, ${pct(plan.source.winRate, 1)} won)`}. Faded steps
        complete the sampled sequence.
      </p>
    </section>
  );
}

function ValidationReport({ builds, validations, core, onOpen }: { builds: Build[]; validations: BuildValidation[]; core: CoreSet; onOpen: (i: Item) => void }) {
  return (
    <section className="card" data-testid="validation-report">
      <h3>How well did the generator do?</h3>
      <p className="legend">
        Held-out check, computed after the builds were generated. Zergggy's last {core.sampledMatches} matchmaking Infernus matches
        ({core.wins} wins) give his core set: {core.core.length} items in ≥{CORE_THRESHOLD * 100}% of matches (wins weighted 1.5×).
        His {core.experiments.length} rarer items are experiments and are ignored. His data is never an input to the builds.
      </p>
      <table className="vtable">
        <thead>
          <tr><th>Build</th><th>Core items</th><th>Order</th><th>Agreement</th></tr>
        </thead>
        <tbody>
          {builds.map((b, i) => (
            <tr key={b.id}>
              <td>{b.name}</td>
              <td>{validations[i].shared}/{Math.min(b.items.length, core.core.length)}</td>
              <td>{validations[i].orderAgreement === null ? 'n/a' : pct(validations[i].orderAgreement!)}</td>
              <td><b>{validations[i].agreement}%</b></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="legend">Agreement = 70% item overlap + 30% buy-order agreement on the shared items.</p>
      <h4>Zergggy's core set, in his buy order</h4>
      <div className="chips">
        {core.core.map((c) => {
          const item = itemById.get(c.itemId);
          if (!item) return null;
          return (
            <button key={c.itemId} className={`chip slot-${item.slot}`} onClick={() => onOpen(item)}>
              <img src={img(item.image)} alt="" width={24} height={24} loading="lazy" />
              {item.name} <small>{pct(c.weightedFrequency)}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function HeroPicker({ current, onPick, onClose }: { current: number; onPick: (id: number) => void; onClose: () => void }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Choose hero" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <div className="sheet-title"><h2>Choose a hero</h2></div>
          <button className="close" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="sheet-body hero-grid" data-testid="hero-grid">
          {heroes.map((h) => (
            <button key={h.id} className={h.id === current ? 'hero-tile current' : 'hero-tile'} onClick={() => onPick(h.id)} data-hero-id={h.id}>
              {h.icon && <img src={img(h.icon)} alt="" width={48} height={48} loading="lazy" />}
              <span>{h.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [heroId, setHeroId] = useState(DEFAULT_HERO);
  const [analytics, setAnalytics] = useState<HeroAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buildIdx, setBuildIdx] = useState(0);
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const [picking, setPicking] = useState(false);
  const [personalize, setPersonalize] = useState(true);

  const hero = heroes.find((h) => h.id === heroId)!;

  useEffect(() => {
    let live = true;
    setAnalytics(null);
    setError(null);
    loadAnalytics(heroId).then(
      (a) => live && setAnalytics(a),
      (e) => live && setError(String(e.message ?? e)),
    );
    return () => { live = false; };
  }, [heroId]);

  const insight = useMemo(() => personalInsight(user, hero.id, hero.name), [hero]);
  const result = useMemo(
    () => (analytics && analytics.hero_id === hero.id ? generateBuilds(hero, items, analytics, { lateSlots: personalize ? insight?.lateSlots : undefined }) : null),
    [hero, analytics, personalize, insight],
  );

  // Validation step: runs on the finished builds, Infernus only.
  const core = useMemo(() => computeCoreSet(zergggyMatches), []);
  const validations = useMemo(
    () => (result && hero.id === VALIDATION_HERO_ID ? result.builds.map((b) => validateBuild(b, core)) : null),
    [result, hero, core],
  );

  const build = result?.builds[Math.min(buildIdx, (result?.builds.length ?? 1) - 1)];
  const validation = validations && build ? validations[result!.builds.indexOf(build)] : null;

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>Deadlock Build Optimizer</h1>
          <p className="sub">Builds from aggregate match data · snapshot {meta.fetched_at.slice(0, 10)}</p>
        </div>
        <button className="hero-button" onClick={() => setPicking(true)} data-testid="hero-picker">
          {hero.icon && <img src={img(hero.icon)} alt="" width={36} height={36} />}
          <span data-testid="hero-name">{hero.name}</span>
          <span aria-hidden>▾</span>
        </button>
      </header>

      {error && <p className="card error">{error}</p>}
      {!result && !error && <p className="card">Loading {hero.name}…</p>}

      {result && build && (
        <main>
          <div className="shop">
          <div className="tabs" role="tablist">
            {result.builds.map((b, i) => (
              <button key={b.id} role="tab" aria-selected={b === build} className={b === build ? 'tab active' : 'tab'} onClick={() => setBuildIdx(i)} data-testid="build-tab">
                <span className="tab-name">{b.name}</span>
                {validations && <span className="tab-score">{validations[i].agreement}% match</span>}
              </button>
            ))}
          </div>

          <section className="summary">
            <h2><span aria-hidden>♥ </span><span data-testid="build-name">{build.name}</span><small> · {hero.name}</small></h2>
            <p>{build.tagline}</p>
            <div className="summary-stats">
              <div><b>{build.items.length}</b><span>items</span></div>
              <div><b>{souls(build.totalSouls)}</b><span>souls</span></div>
              {validation ? (
                <div data-testid="agreement"><b>{validation.agreement}%</b><span>Zergggy agreement</span></div>
              ) : (
                <div><b>n/a</b><span>validation is Infernus-only</span></div>
              )}
            </div>
          </section>

          {PHASE_ORDER.map((phase) => {
            const list = build.items.filter((b) => b.phase === phase);
            if (list.length === 0) return null;
            return (
              <section className="phase" key={phase} data-testid={`phase-${phase}`}>
                <h3>
                  {PHASE_LABEL[phase]}
                  <span className="phase-total">to {souls(list[list.length - 1].runningSouls)} souls</span>
                </h3>
                <ol className="item-list">
                  {list.map((b) => (
                    <ItemRow key={b.item.id} b={b} core={validation ? validation.coreFlags[b.item.id] : undefined} onOpen={setOpenItem} />
                  ))}
                </ol>
              </section>
            );
          })}
          <p className="legend pad">
            Tap an item for its details. More than 12 items are listed: sell the cheapest early items when your 12 slots fill up. "pay" shows the price after the
            component you already own.
          </p>

          </div>

          {insight && (
            <section className="card insight" data-testid="insight">
              <label className="toggle">
                <input type="checkbox" checked={personalize} onChange={(e) => setPersonalize(e.target.checked)} />
                <span>Fit to my match length</span>
              </label>
              <p>{insight.text}{!personalize && ' (Off: using the standard 4 late-game items.)'}</p>
            </section>
          )}

          <AbilityOrder hero={hero} plan={build.abilityPlan} />

          {validations ? (
            <ValidationReport builds={result.builds} validations={validations} core={core} onOpen={setOpenItem} />
          ) : (
            <section className="card"><h3>Validation</h3><p className="legend">The Zergggy held-out check covers Infernus only.</p></section>
          )}

          <section className="card">
            <h3>Why these items</h3>
            <ul className="notes">{result.kit.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            <p className="legend">
              Score = 30% win rate (vs. same-tier items) + 20% pick rate + 20% stat value per soul + 20% kit fit + 10% effects, then
              pair synergy, soul-investment thresholds, game phase and slot mix. Details in the README.
            </p>
          </section>
        </main>
      )}

      {picking && <HeroPicker current={heroId} onClose={() => setPicking(false)} onPick={(id) => { setHeroId(id); setBuildIdx(0); setPicking(false); }} />}
      {openItem && (
        <ItemSheet
          item={openItem}
          onClose={() => setOpenItem(null)}
          extra={(() => {
            const b = build?.items.find((x) => x.item.id === openItem.id);
            if (!b) return null;
            return (
              <p className="score-line">
                In this build: {pct(b.winRate, 1)} win · {pct(b.usage)} pick · score {b.score.total.toFixed(2)} · win {b.score.winRate.toFixed(2)} · pick {b.score.usage.toFixed(2)} · stats{' '}
                {b.score.statValue.toFixed(2)} · kit {b.score.kit.toFixed(2)} · effect {b.score.effect.toFixed(2)}
              </p>
            );
          })()}
        />
      )}
    </div>
  );
}
