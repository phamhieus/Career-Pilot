import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ButtonLink, cx } from './ui';

export interface CareerMapData {
  families: { slug: string; name: string }[];
  nodes: { slug: string; name: string; family: string }[];
  edges: { from: string; to: string; difficulty: number; typicalMonths: number; rationale: string; transferableSkills: string[] }[];
}

/** Family accent colours (no theme token per family); the last family uses the brand primary. */
const FAMILY_COLORS = ['#097fe8', '#f64932', '#e89d01', '#62aef0', '#b18164', '#0f8a7e', '#8b5cf6', '#ec4899', '#14b8a6', '#6b7280', 'var(--cp-primary)'];
const DIFF = ['', 'Adjacent', 'Moderate', 'Significant', 'Major', 'Pivot'];
const DIFF_COLOR = ['', '#0f8a7e', '#3b82f6', '#e89d01', '#f64932', '#b91c1c'];

const COLS = 4, NW_MAX = 250, NW_MIN = 180, GAP_MIN = 24, NH = 34, ROW = 44, HEAD = 26, ROW_GAP = 36, PAD = 20;
const faded = (color: string) => `color-mix(in srgb, ${color} 30%, transparent)`;

/**
 * Static career map: families laid out in four columns, roles stacked under each family label,
 * arrows drawn only for moves into or out of the selected role.
 */
export function AtlasMap({ data, selected, onSelect, current, targets, query, summaries }: {
  data: CareerMapData; selected: string | null; onSelect: (slug: string) => void; current: string | null; targets: string[]; query: string; summaries: Record<string, string>;
}) {
  // Columns stretch to the card's width; only below the minimum width (phones) does the map scroll sideways.
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(0);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setBoxW(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cols = Math.max(1, Math.min(COLS, data.families.length));
  const avail = Math.max(cols * NW_MIN + (cols - 1) * GAP_MIN, (boxW || 1100) - 2 * PAD);
  const NW = Math.min(NW_MAX, Math.floor((avail - (cols - 1) * GAP_MIN) / cols));
  const COLW = cols > 1 ? (avail - NW) / (cols - 1) : 0;

  const famIndex = new Map(data.families.map((f, i) => [f.slug, i]));
  const byFamily = data.families.map((f) => data.nodes.filter((n) => n.family === f.slug));
  const rowCount = Math.ceil(data.families.length / COLS);
  const rowTop: number[] = [];
  let y = 0;
  for (let r = 0; r < rowCount; r++) {
    rowTop.push(y);
    const tallest = Math.max(0, ...byFamily.slice(r * COLS, r * COLS + COLS).map((x) => x.length));
    y += HEAD + tallest * ROW + ROW_GAP;
  }
  const height = y - ROW_GAP;
  const width = (cols - 1) * COLW + NW;
  const pos: Record<string, { x: number; y: number }> = {};
  byFamily.forEach((roles, i) => roles.forEach((r, j) => { pos[r.slug] = { x: (i % COLS) * COLW, y: rowTop[Math.floor(i / COLS)] + HEAD + j * ROW }; }));

  const near = new Set(data.edges.filter((e) => e.from === selected || e.to === selected).flatMap((e) => [e.from, e.to]));
  const q = query.trim().toLowerCase();
  const edges = data.edges.filter((e) => (e.from === selected || e.to === selected) && pos[e.from] && pos[e.to]).map((e) => {
    const a = pos[e.from], b = pos[e.to];
    const sx = a.x + NW / 2, sy = a.y + NH / 2, tx = b.x + NW / 2, ty = b.y + NH / 2;
    const dx = tx - sx, dy = ty - sy;
    const k = Math.min(dx ? NW / 2 / Math.abs(dx) : Infinity, dy ? (NH / 2 + 3) / Math.abs(dy) : Infinity, 0.5);
    return { id: `${e.from}-${e.to}`, x1: sx + dx * k, y1: sy + dy * k, x2: tx - dx * k, y2: ty - dy * k, d: e.difficulty };
  });

  const sel = data.nodes.find((n) => n.slug === selected) ?? null;
  const name = (s: string) => data.nodes.find((n) => n.slug === s)?.name ?? s;
  const out = data.edges.filter((e) => e.from === sel?.slug);
  const inc = data.edges.filter((e) => e.to === sel?.slug);

  return (
    <>
      <div ref={boxRef} className="overflow-auto rounded-[20px] border border-line bg-surface">
        <div role="group" aria-label="Career map" className="relative" style={{ width, height, margin: PAD }}>
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="pointer-events-none absolute top-0 left-0 overflow-visible">
            <defs>{DIFF_COLOR.map((c, i) => i > 0 && <marker key={i} id={`atlas-arr-${i}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill={c} /></marker>)}</defs>
            {edges.map((e) => <line key={e.id} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} stroke={DIFF_COLOR[e.d]} strokeWidth={2} markerEnd={`url(#atlas-arr-${e.d})`} />)}
          </svg>
          {data.families.map((f, i) => (
            <span key={f.slug} className="absolute text-[11px] font-bold tracking-[0.06em] uppercase" style={{ left: (i % COLS) * COLW, top: rowTop[Math.floor(i / COLS)], width: NW, color: FAMILY_COLORS[i % FAMILY_COLORS.length] }}>{f.name}</span>
          ))}
          {data.nodes.map((n) => {
            const p = pos[n.slug];
            if (!p) return null;
            const on = n.slug === selected;
            const dim = (selected && !near.has(n.slug) && !on) || (q && !n.name.toLowerCase().includes(q));
            const tag = n.slug === current ? ' · you' : targets.includes(n.slug) ? ' · target' : '';
            const famColor = FAMILY_COLORS[(famIndex.get(n.family) ?? 0) % FAMILY_COLORS.length];
            // Dimmed roles keep a solid background so arrows pass behind their names instead of through them.
            return (
              <button key={n.slug} type="button" onClick={() => onSelect(n.slug)} aria-pressed={on}
                className={cx('absolute box-border h-[34px] cursor-pointer truncate rounded-full bg-surface px-3 text-left text-[13px] transition-colors duration-200', on ? 'border-2 border-primary bg-primary-soft font-bold text-ink' : 'border font-medium hover:border-primary/50', !on && (dim ? 'border-line/50 text-ink/30' : 'border-line text-ink'))}
                style={{ left: p.x, top: p.y, width: NW, borderLeft: `4px solid ${dim ? faded(famColor) : famColor}` }}>
                {n.name}{tag}
              </button>
            );
          })}
        </div>
      </div>

      {sel && (
        <section aria-label="Moves from the selected role" className="card flex flex-col gap-4 rounded-[20px] px-6 py-[22px]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-[13px] font-semibold text-muted">{data.families.find((f) => f.slug === sel.family)?.name}</span>
              <h2 className="font-display text-[24px] font-extrabold"><Link to={`/atlas/${sel.slug}`} className="hover:text-primary-ink">{sel.name}</Link></h2>
              {summaries[sel.slug] && <span className="text-muted">{summaries[sel.slug]}</span>}
            </div>
            <ButtonLink to={`/matching?role=${sel.slug}`} variant="primary">See my match</ButtonLink>
          </div>
          <div className="flex flex-col gap-2.5">
            <h3 className="text-body font-bold">Can move to</h3>
            {out.length === 0 && <span className="text-muted">No mapped moves from this role yet.</span>}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(300px,100%),1fr))] gap-2.5">
              {out.map((e) => (
                <button key={e.to} type="button" onClick={() => onSelect(e.to)} className="flex cursor-pointer flex-col gap-1.5 rounded-[14px] border border-line bg-canvas p-3.5 text-left text-body-sm text-ink hover:border-primary/50">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[15px] font-bold">{name(e.to)}</span>
                    <span className="inline-flex items-center gap-1.5 text-caption font-bold text-muted"><span className="size-2.5 rounded-full" style={{ background: DIFF_COLOR[e.difficulty] }} />{DIFF[e.difficulty]} · ~{e.typicalMonths} mo</span>
                  </span>
                  <span className="leading-normal text-muted">{e.rationale}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-body font-bold">Common ways in</h3>
            <div className="flex flex-wrap gap-1.5">
              {inc.map((e) => <button key={e.from} type="button" onClick={() => onSelect(e.from)} className="h-[34px] cursor-pointer rounded-full bg-surface-2 px-3 text-[13px] font-semibold text-ink hover:bg-line">{name(e.from)}</button>)}
              {inc.length === 0 && <span className="text-muted">Often an entry‑level role.</span>}
            </div>
          </div>
        </section>
      )}
    </>
  );
}

export function DifficultyLegend() {
  return (
    <div className="flex flex-wrap gap-3.5 text-[13px] text-muted">
      {[1, 2, 3, 4, 5].map((d) => <span key={d} className="inline-flex items-center gap-1.5"><span className="h-[3px] w-[22px] rounded-sm" style={{ background: DIFF_COLOR[d] }} />{DIFF[d]}</span>)}
    </div>
  );
}

export function FamilyDot({ index }: { index: number }) {
  return <span className="size-2.5 self-center rounded-full" style={{ background: FAMILY_COLORS[index % FAMILY_COLORS.length] }} />;
}
