import { useEffect } from 'react';
import type { Item, ItemProperty } from '../types.ts';
import { img } from '../util.ts';

function formatValue(p: ItemProperty): string {
  const raw = p.value;
  const num = Number(raw);
  let value = raw === null ? '' : String(raw);
  if (Number.isFinite(num) && raw !== null && raw !== '') value = String(Math.round(num * 100) / 100);
  let prefix = p.prefix ?? '';
  if (prefix.includes('{s:sign}')) prefix = prefix.replace('{s:sign}', num > 0 ? '+' : '');
  return `${prefix}${value}${p.postfix ?? ''}`;
}

const SECTION_TITLES: Record<string, string> = { innate: 'Stats', passive: 'Passive', active: 'Active' };

function PropRow({ item, name, strong }: { item: Item; name: string; strong?: boolean }) {
  const p = item.properties[name];
  if (!p) return null;
  return (
    <li className={strong ? 'prop strong' : 'prop'}>
      <span className="prop-value">{formatValue(p)}</span>
      <span className="prop-label">{p.label ?? name}</span>
    </li>
  );
}

export function ItemSheet({ item, onClose, extra }: { item: Item; onClose: () => void; extra?: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const listed = new Set(item.sections.flatMap((s) => s.attributes.flatMap((a) => [...a.properties, ...a.important, ...a.elevated])));
  const unlisted = Object.keys(item.properties).filter((k) => !listed.has(k) && item.properties[k].label);
  const hasText = item.sections.some((s) => s.attributes.some((a) => a.text));

  return (
    <div className="sheet-backdrop" onClick={onClose} data-testid="item-sheet">
      <div className={`sheet slot-${item.slot}`} role="dialog" aria-modal="true" aria-label={item.name} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          {item.image && <img className="sheet-img" src={img(item.image)} alt={item.name} width={72} height={72} />}
          <div className="sheet-title">
            <h2>{item.name}</h2>
            <div className="sheet-meta">
              <span className="souls" data-testid="detail-cost">{item.cost.toLocaleString('en-US')} souls</span>
              <span className="pill" data-testid="detail-tier">Tier {item.tier}</span>
              <span className={`pill slot-pill slot-${item.slot}`} data-testid="detail-slot">{item.slot}</span>
              <span className="pill">{item.active ? 'Active' : 'Passive'}</span>
            </div>
          </div>
          <button className="close" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="sheet-body">
          {extra}
          {item.sections.map((s, i) => (
            <section key={i} className={`tip tip-${s.type ?? 'info'}`}>
              <h3>{SECTION_TITLES[s.type ?? ''] ?? 'Effect'}</h3>
              {s.attributes.map((a, j) => (
                <div key={j} className="tip-attr">
                  {a.text && <p>{a.text}</p>}
                  <ul>
                    {a.elevated.map((n) => <PropRow key={n} item={item} name={n} strong />)}
                    {a.important.map((n) => <PropRow key={n} item={item} name={n} strong />)}
                    {a.properties.map((n) => <PropRow key={n} item={item} name={n} />)}
                  </ul>
                </div>
              ))}
            </section>
          ))}
          {!hasText && item.description && <p className="tip-desc">{item.description}</p>}
          {unlisted.length > 0 && (
            <section className="tip">
              <h3>Other stats</h3>
              <ul>{unlisted.map((n) => <PropRow key={n} item={item} name={n} />)}</ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
