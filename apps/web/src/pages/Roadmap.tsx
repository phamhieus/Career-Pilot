import { useQuery } from '@tanstack/react-query';
import { ClipboardCheck, ExternalLink, Lock, ShieldCheck, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { FocusBar, Logo } from '../components/Layout';
import { Button, ButtonLink, cx, ErrorState, Loading, Notice, SkillStatusPill } from '../components/ui';
import { api } from '../lib/api';
import { useAction, useMeta } from '../lib/hooks';
import type { ProfileResponse, Resource } from '../lib/types';

interface RNode {
  key: string; type: 'skill' | 'concept' | 'project' | 'assessment' | 'group'; label: string; group: string | null; skillSlug: string | null; description: string; learningOutcome: string;
  estimatedHours: number; practiceTask: string; verificationMethod: string; x: number; y: number; resources: Resource[];
  status: 'not_started' | 'learning' | 'assessment_required' | 'app_verified' | 'completed'; prerequisites: string[]; locked: boolean;
  requirement: { level: number; critical: boolean } | null; gap: boolean; evidence: { status: string; proficiency: number | null; reason: string } | null;
  tasks: { id: number; title: string; status: string; type: string }[];
}
interface RoadmapData { role: { slug: string; name: string }; roadmap: { title: string; description: string; curated: boolean }; planId: number | null; nodes: RNode[]; edges: { from: string; to: string }[] }

type Mark = 'done' | 'learning' | 'skip';
const markKey = (slug: string) => `careerpilot:roadmap:${slug}:marks`;
const readMarks = (slug: string): Record<string, Mark> => { try { return JSON.parse(localStorage.getItem(markKey(slug)) ?? '{}'); } catch { return {}; } };
/** App status wins when it proves progress; otherwise the learner's own mark (saved in this browser). */
const effective = (n: RNode, marks: Record<string, Mark>): Mark | null => (n.status === 'app_verified' || n.status === 'completed' ? 'done' : marks[n.key] ?? (n.status === 'learning' ? 'learning' : null));
const KIND = (n: RNode) => (n.type === 'concept' ? { glyph: '○', name: 'Concept' } : n.requirement ? { glyph: '●', name: 'Core topic' } : { glyph: '◇', name: 'Optional' });
const RES_TAG = (t: string) => (/video|course/i.test(t) ? { tag: 'VIDEO', cls: 'bg-accent-soft text-accent-ink' } : /doc|article|guide|book|read/i.test(t) ? { tag: 'DOCS', cls: 'bg-primary-soft text-primary-ink' } : { tag: 'LAB', cls: 'bg-success-soft text-success' });

interface Row { key: string; main: RNode; left: RNode[]; right: RNode[] }
/** Spine layout: one row per roadmap group — the main step sits on the spine, the rest branch left and right. */
function buildRows(d: RoadmapData): Row[] {
  const depth = new Map<string, number>();
  const byKey = new Map(d.nodes.map((n) => [n.key, n]));
  const dep = (k: string, seen = new Set<string>()): number => {
    if (depth.has(k)) return depth.get(k)!;
    if (seen.has(k)) return 0;
    seen.add(k);
    const v = Math.max(0, ...(byKey.get(k)?.prerequisites ?? []).filter((p) => byKey.has(p)).map((p) => dep(p, seen) + 1));
    depth.set(k, v);
    return v;
  };
  d.nodes.forEach((n) => dep(n.key));
  const buckets = new Map<string, RNode[]>();
  for (const n of [...d.nodes].sort((a, b) => depth.get(a.key)! - depth.get(b.key)! || a.y - b.y)) {
    const k = n.type === 'assessment' || n.type === 'project' ? `solo:${n.key}` : n.group ?? `solo:${n.key}`;
    buckets.set(k, [...(buckets.get(k) ?? []), n]);
  }
  const rows: Row[] = [];
  for (const [key, ns] of buckets) {
    const inGroup = new Set(ns.map((n) => n.key));
    const dependents = (n: RNode) => ns.filter((m) => m.prerequisites.includes(n.key)).length;
    const main = [...ns].sort((a, b) => Number(b.type === 'skill') - Number(a.type === 'skill') || Number(!!b.requirement?.critical) - Number(!!a.requirement?.critical) || dependents(b) - dependents(a) || depth.get(a.key)! - depth.get(b.key)!)[0];
    const rest = ns.filter((n) => n !== main && inGroup.has(n.key));
    rows.push({ key, main, left: rest.filter((_, i) => i % 2 === 0), right: rest.filter((_, i) => i % 2 === 1) });
  }
  return rows.sort((a, b) => Math.min(...[a.main, ...a.left, ...a.right].map((n) => depth.get(n.key)!)) - Math.min(...[b.main, ...b.left, ...b.right].map((n) => depth.get(n.key)!)));
}

function NodeBox({ n, main, mark, on, onPick }: { n: RNode; main?: boolean; mark: Mark | null; on: boolean; onPick: () => void }) {
  const cp = n.type === 'assessment';
  const base = main
    ? cp ? 'border-2 border-dashed border-primary bg-primary-soft text-primary-ink' : 'border-2 border-main-border bg-marigold text-[#16161d]'
    : 'border border-sub-border bg-surface text-ink';
  const state = mark === 'done' ? 'border-2 border-success bg-success-soft text-success line-through'
    : mark === 'learning' ? cx('border-[3px] border-primary', !main && 'bg-accent-soft text-accent-ink')
    : '';
  const k = KIND(n);
  return (
    <div className="relative">
      <button onClick={onPick} aria-pressed={on} title={n.locked ? 'Prerequisites not met yet' : undefined}
        className={cx('flex w-full cursor-pointer items-center justify-center px-3 text-center transition-shadow', main ? 'h-14 rounded-[12px] text-body font-bold' : 'h-11 rounded-[10px] text-body-sm font-semibold', base, state, mark === 'skip' && 'opacity-40', on && 'ring-4 ring-primary/35')}>
        <span className="truncate">{main && cp && <ClipboardCheck className="mr-2 inline size-4 align-[-3px]" aria-hidden />}{!main && <span className={cx('no-underline', k.glyph === '◇' ? 'text-muted' : 'text-primary')} aria-hidden>{k.glyph} </span>}{n.label}{n.status === 'app_verified' && <ShieldCheck className="ml-1 inline size-3.5 align-[-2px]" />}{n.locked && !mark && <Lock className="ml-1 inline size-3 align-[-1px] opacity-50" />}</span>
      </button>
    </div>
  );
}

const MAIN_H = 56, SUB_H = 44, GAP = 12, GUTTER = 120;
/** Dashed curves from the main step to each side topic; geometry mirrors the row's fixed box heights. */
function Branches({ row, side }: { row: Row; side: 'left' | 'right' }) {
  const stack = (k: number) => (k ? k * SUB_H + (k - 1) * GAP : 0);
  const n = row[side].length;
  if (!n) return null;
  const h = Math.max(MAIN_H, stack(row.left.length), stack(row.right.length));
  const m = h / 2;
  const top = (h - stack(n)) / 2;
  const [from, to] = side === 'left' ? [GUTTER, 0] : [0, GUTTER];
  return (
    <svg aria-hidden width={GUTTER} height={h} viewBox={`0 0 ${GUTTER} ${h}`} className={cx('pointer-events-none absolute top-0 hidden overflow-visible lg:block', side === 'left' ? 'left-[240px]' : 'right-[240px]')} fill="none" stroke="currentColor" strokeWidth={2} strokeDasharray="5 5" strokeLinecap="round">
      {row[side].map((_, i) => {
        const y = top + SUB_H / 2 + i * (SUB_H + GAP);
        return <path key={i} className="text-branch" d={`M ${from} ${m} C ${GUTTER / 2} ${m}, ${GUTTER / 2} ${y}, ${to} ${y}`} />;
      })}
    </svg>
  );
}

export default function Roadmap() {
  const { roleSlug } = useParams();
  const navigate = useNavigate();
  const meta = useMeta();
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api.get<ProfileResponse>('/profile') });
  const q = useQuery({ queryKey: ['roadmap', roleSlug], queryFn: () => api.get<RoadmapData>(`/roadmaps/${roleSlug}`) });
  const [selected, setSelected] = useState<string | null>(null);
  const [marks, setMarks] = useState<Record<string, Mark>>(() => readMarks(roleSlug ?? ''));
  const [copied, setCopied] = useState(false);
  useEffect(() => { setMarks(readMarks(roleSlug ?? '')); setSelected(null); }, [roleSlug]);
  const startAssessment = useAction((body: object) => api.post<{ id: number }>('/assessments/blueprints', body).then((bp) => api.post<{ id: number }>(`/assessments/blueprints/${bp.id}/attempts`)), [['assessments']], (a) => navigate(`/assessments/attempts/${a.id}`));
  const rows = useMemo(() => (q.data ? buildRows(q.data) : []), [q.data]);

  const p = profile.data?.profile;
  const pills = [...new Set([roleSlug, ...(p?.targetRoleSlugs ?? []), p?.currentRoleSlug, ...(meta.data?.roles.map((r) => r.slug) ?? [])].filter(Boolean) as string[])].slice(0, 6);
  const roleName = (slug: string) => meta.data?.roles.find((r) => r.slug === slug)?.name ?? slug;
  const setMark = (key: string, m: Mark | null) => {
    const next = { ...marks };
    if (m) next[key] = m; else delete next[key];
    setMarks(next);
    try { localStorage.setItem(markKey(roleSlug ?? ''), JSON.stringify(next)); } catch { /* storage unavailable */ }
  };
  const share = async () => { try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ } };

  const bar = (
    <FocusBar>
      <Link to="/dashboard" aria-label="CareerPilot home"><Logo /></Link>
      <nav aria-label="Roadmaps" className="flex flex-wrap gap-1.5">
        {pills.map((slug) => <Link key={slug} to={`/roadmap/${slug}`} aria-current={slug === roleSlug ? 'page' : undefined} className={cx('inline-flex h-9 items-center rounded-full px-3 text-body-sm', slug === roleSlug ? 'bg-primary-soft font-bold text-primary-ink' : 'font-semibold text-muted hover:text-ink')}>{roleName(slug)}</Link>)}
      </nav>
    </FocusBar>
  );
  if (q.isLoading) return <>{bar}<div className="p-8"><Loading rows={5} /></div></>;
  if (q.error) return <>{bar}<div className="p-8"><ErrorState error={q.error} retry={q.refetch} /></div></>;
  const d = q.data!;
  const sel = d.nodes.find((n) => n.key === selected) ?? null;
  const counted = d.nodes.map((n) => effective(n, marks));
  const doneCount = counted.filter((m) => m === 'done').length;
  const pct = Math.round((doneCount / Math.max(1, d.nodes.length)) * 100);
  const cur = sel ? marks[sel.key] ?? null : null;
  const planHref = d.planId ? `/learning/${d.planId}` : `/learning?role=${d.role.slug}`;
  const mainHours = Math.round(rows.reduce((a, r) => a + r.main.estimatedHours, 0));
  const weekly = p?.weeklyLearningHours ?? null;
  const months = weekly ? Math.max(1, Math.round(mainHours / weekly / 4.3)) : 0;

  return (
    <>
      {bar}
      <div className="mx-auto flex max-w-[1400px] flex-col gap-[18px] px-4 pt-7 pb-16 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex max-w-[760px] flex-col gap-1.5">
            <Link to={`/atlas/${d.role.slug}`} className="text-body-sm font-semibold text-primary-ink hover:underline">Roadmap · {d.roadmap.title}</Link>
            <h1 className="font-display text-[32px] leading-tight font-extrabold tracking-[-0.03em] md:text-[38px]">{d.role.name}</h1>
            <p className="text-body leading-normal text-muted">Follow the main path from top to bottom. Side topics deepen each step. Click any box to see resources and mark your progress.</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void share()}>{copied ? 'Link copied' : 'Share'}</Button>
            <ButtonLink to={planHref} variant="primary">{d.planId ? 'Open my learning plan' : 'Turn into learning plan'}</ButtonLink>
          </div>
        </div>
        {!d.roadmap.curated && <Notice tone="warn">This roadmap is auto-generated from the role’s skill matrix and the prerequisite graph; it has not been hand-curated yet.</Notice>}

        <section aria-label="Progress" className="card flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[18px] px-[18px] py-3.5">
          <span className="font-display text-[22px] font-extrabold">{pct}%</span>
          <div className="flex flex-[1_1_260px] flex-col gap-1.5">
            <span className="text-body-sm font-semibold">{doneCount} of {d.nodes.length} done · {counted.filter((m) => m === 'learning').length} learning · {counted.filter((m) => m === 'skip').length} skipped</span>
            <span className="block h-2 overflow-hidden rounded-full bg-surface-2"><span className="block h-2 bg-success transition-all duration-500" style={{ width: `${pct}%` }} /></span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-[13px] text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-[18px] rounded-[4px] bg-marigold" />Main path</span>
            <span><span className="text-primary">●</span> Core</span>
            <span><span className="text-primary">○</span> Concept</span>
            <span><span className="text-muted">◇</span> Optional</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-[18px] rounded-[4px] border-2 border-success bg-success-soft" />Done</span>
          </div>
        </section>

        <div className="flex flex-wrap items-start justify-center gap-6">
          <div className="min-w-0 flex-[1_1_760px] overflow-x-auto">
            <div role="group" aria-label={`${d.role.name} roadmap chart`} className="relative mx-auto flex w-full max-w-[1000px] flex-col items-stretch py-10 lg:w-[1000px]">
              <span aria-hidden className="absolute top-10 bottom-10 left-1/2 hidden w-[3px] -translate-x-1/2 rounded-full bg-primary lg:block" />
              <div className="relative z-[1] mx-auto mb-[94px] flex h-16 w-[280px] items-center justify-center rounded-[14px] bg-ink px-2 text-center font-display text-[20px] font-extrabold tracking-[-0.01em] text-canvas">{d.role.name}</div>
              {rows.map((r) => (
                <div key={r.key} className="relative z-[1] mb-[94px] grid grid-cols-1 items-center gap-3 lg:grid-cols-[240px_280px_240px] lg:justify-between lg:gap-0">
                  <Branches row={r} side="left" />
                  <Branches row={r} side="right" />
                  <div className="order-2 flex flex-col gap-3 lg:order-1">{r.left.map((n) => <NodeBox key={n.key} n={n} mark={effective(n, marks)} on={selected === n.key} onPick={() => setSelected(n.key)} />)}</div>
                  <div className="order-1 lg:order-2"><NodeBox n={r.main} main mark={effective(r.main, marks)} on={selected === r.main.key} onPick={() => setSelected(r.main.key)} /></div>
                  <div className="order-3 flex flex-col gap-3">{r.right.map((n) => <NodeBox key={n.key} n={n} mark={effective(n, marks)} on={selected === n.key} onPick={() => setSelected(n.key)} />)}</div>
                </div>
              ))}
              <div className="relative z-[1] grid grid-cols-1 items-center gap-3 lg:grid-cols-[240px_280px_240px] lg:justify-between lg:gap-0">
                <span className="order-2 text-[13px] leading-[18px] text-muted lg:order-1">Main path ≈ {mainHours} h{weekly ? ` at ${weekly} h/week, about ${months} month${months === 1 ? '' : 's'}` : ''}.</span>
                <div className="order-1 mx-auto flex h-14 w-[280px] items-center justify-center rounded-full bg-success px-3 text-center font-display text-[15px] leading-tight font-extrabold text-white lg:order-2 dark:text-canvas">Ready to apply for {d.role.name} roles</div>
              </div>
            </div>
          </div>

          {sel && (
            <aside aria-label="Topic details" className="card sticky top-24 flex min-w-[280px] flex-[0_1_340px] flex-col gap-4 rounded-[24px] p-[22px] shadow-[0_12px_32px_rgba(22,22,29,.08)] dark:shadow-[0_12px_32px_rgba(0,0,0,.35)]">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-surface-2 px-2.5 py-1 text-caption font-bold text-muted">{sel.type === 'assessment' ? 'Checkpoint' : sel.type === 'project' ? 'Project' : KIND(sel).name}</span>
                <span className="text-caption text-muted">~{Math.round(sel.estimatedHours)} h</span>
                {sel.requirement?.critical && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-caption font-bold text-accent-ink">Critical</span>}
                <button onClick={() => setSelected(null)} aria-label="Close details" className="ml-auto inline-flex size-9 cursor-pointer items-center justify-center rounded-[10px] text-muted hover:text-ink"><X className="size-5" /></button>
              </div>
              <h2 className="font-display text-[22px] font-extrabold tracking-[-0.015em]">{sel.label}</h2>
              <p className="leading-[1.55] text-muted">{sel.description}</p>
              <div className="flex flex-col gap-1.5">
                <div role="radiogroup" aria-label="Your progress" className="grid grid-cols-4 gap-1.5">
                  {([['done', 'Done'], ['learning', 'Learning'], ['skip', 'Skip'], [null, 'Reset']] as [Mark | null, string][]).map(([v, l]) => {
                    const on = cur === v;
                    const tone = v === 'done' ? 'border-success bg-success-soft text-success' : v === 'learning' ? 'border-primary-ink bg-primary-soft text-primary-ink' : 'border-ink bg-surface-2';
                    return <button key={l} role="radio" aria-checked={on} onClick={() => setMark(sel.key, v)} className={cx('h-10 cursor-pointer rounded-[10px] border text-[13px] font-semibold', on ? tone : 'border-line bg-surface')}>{l}</button>;
                  })}
                </div>
                <span className="text-caption text-muted">{sel.status === 'app_verified' ? 'Verified by an assessment — counts as done.' : sel.status === 'completed' ? 'Completed in your learning plan — counts as done.' : 'Your own mark, saved in this browser. Passing an assessment verifies it.'}</span>
              </div>
              <div className="flex flex-col gap-2">
                <span className="font-bold">Learn first</span>
                {sel.prerequisites.length === 0 ? <span className="text-body-sm text-muted">Nothing, start here</span> : (
                  <div className="flex flex-wrap gap-1.5">{sel.prerequisites.map((k) => <button key={k} onClick={() => setSelected(k)} className="h-[34px] cursor-pointer rounded-full border border-line bg-canvas px-3 text-[13px] font-semibold">{d.nodes.find((n) => n.key === k)?.label ?? k}</button>)}</div>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <span className="font-bold">{sel.resources.some((r) => !r.free) ? 'Resources' : 'Free resources'}</span>
                {sel.resources.length === 0 && <span className="text-body-sm text-muted">No curated resource yet for this topic.</span>}
                {sel.resources.map((r) => {
                  const t = RES_TAG(r.type);
                  return (
                    <a key={r.id} href={r.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 rounded-[12px] bg-canvas px-3 py-2.5 hover:bg-surface-2">
                      <span className={cx('shrink-0 rounded-[6px] px-2 py-[3px] text-[11px] font-extrabold', t.cls)}>{t.tag}</span>
                      <span className="min-w-0 flex-1 text-body-sm font-semibold">{r.title}{!r.free && <span className="ml-1 font-normal text-muted">· paid</span>}</span>
                      <ExternalLink className="size-3.5 shrink-0 text-muted" />
                    </a>
                  );
                })}
              </div>
              <details className="text-body-sm">
                <summary className="cursor-pointer font-semibold">Outcome, practice & verification</summary>
                <div className="mt-2 flex flex-col gap-2 text-ink-2"><p><b className="text-ink">Outcome:</b> {sel.learningOutcome}</p><p><b className="text-ink">Practice:</b> {sel.practiceTask}</p><p><b className="text-ink">Verification:</b> {sel.verificationMethod}</p>{sel.evidence && <p className="flex items-center gap-2"><SkillStatusPill status={sel.evidence.status} />{sel.evidence.reason}</p>}</div>
              </details>
              {(sel.type === 'skill' || sel.type === 'assessment') && (
                <Button variant="outline" loading={startAssessment.isPending} icon={<ClipboardCheck className="size-4" />} onClick={() => startAssessment.mutate(sel.type === 'skill' ? { skillSlugs: [sel.skillSlug], level: sel.requirement?.level ?? 3 } : { roleSlug: d.role.slug, roadmapNodeKey: sel.key })}>{sel.type === 'skill' ? 'Assess this skill' : 'Start checkpoint'}</Button>
              )}
              {startAssessment.error && <p className="text-body-sm text-vermillion">{(startAssessment.error as Error).message}</p>}
              <ButtonLink to={planHref} variant="primary" className="h-[46px] rounded-[14px]">{d.planId ? 'Open in my learning plan' : 'Add to my learning plan'}</ButtonLink>
            </aside>
          )}
        </div>
      </div>
    </>
  );
}
