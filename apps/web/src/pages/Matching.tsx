import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ChevronDown, CircleHelp } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button, ButtonLink, cx, ErrorState, Loading, Notice, PageHeader, Select } from '../components/ui';
import { CapabilityExplanation, SkillComparison, TransferableSkills } from '../components/MatchExplanation';
import { api, qs } from '../lib/api';
import { useAction } from '../lib/hooks';
import type { MatchSummary, ProfileResponse, RequirementRow, RoleMatch } from '../lib/types';

const DIM_COLOR: Record<string, string> = { capability: 'bg-primary', interest: 'bg-marigold', growth: 'bg-success', market: 'bg-info' };
const score = (dims: { key: string; score: number | null }[], key = 'capability') => dims.find((d) => d.key === key)?.score ?? null;
const tone = (v: number | null) => (v == null ? 'bg-surface-2 text-muted' : v >= 80 ? 'bg-success-soft text-success' : v >= 70 ? 'bg-primary-soft text-primary-ink' : 'bg-accent-soft text-accent-ink');
const toneInk = (v: number | null) => (v == null ? 'text-muted' : v >= 80 ? 'text-success' : v >= 70 ? 'text-primary-ink' : 'text-accent-ink');

export default function Matching() {
  const [params, setParams] = useSearchParams();
  const role = params.get('role');
  const initialLevel = params.get('level');
  const [level, setLevel] = useState(initialLevel === 'junior' || initialLevel === 'senior' ? initialLevel : 'middle');
  const [includeDemo, setIncludeDemo] = useState(false);
  const [more, setMore] = useState(false);
  const list = useQuery({ queryKey: ['matching', includeDemo], queryFn: () => api.get<MatchSummary[]>(`/matching${qs({ includeDemo })}`) });
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api.get<ProfileResponse>('/profile') });
  const targets = profile.data?.profile.targetRoleSlugs ?? [];
  const sorted = [...(list.data ?? [])].sort((a, b) => (score(b.dimensions) ?? -1) - (score(a.dimensions) ?? -1));
  const active = role ?? sorted[0]?.role.slug ?? null;

  return (
    <>
      <PageHeader eyebrow="Discover" title="Roles that fit you" subtitle="Four scores, computed separately, so you can see exactly why a role ranks where it does."
        actions={
          <label className="flex flex-col gap-1 text-caption font-semibold text-muted">Target level
            <Select className="w-32" value={level} onChange={(e) => setLevel(e.target.value)}><option value="junior">Junior</option><option value="middle">Mid</option><option value="senior">Senior</option></Select>
          </label>
        } />
      {list.isLoading && <Loading rows={6} />}
      {list.error && <ErrorState error={list.error} retry={list.refetch} />}
      {list.data && (
        <div className="flex flex-wrap items-start gap-5">
          <section aria-label="Matches" className="flex min-w-0 flex-[1_1_340px] flex-col gap-2.5">
            {sorted.map((m) => {
              const on = active === m.role.slug;
              const cap = score(m.dimensions);
              return (
                <button key={m.role.slug} onClick={() => setParams({ role: m.role.slug })} aria-pressed={on} className={cx('flex cursor-pointer items-center gap-3.5 rounded-[18px] border-2 p-4 text-left text-[15px]', on ? 'border-primary bg-primary-soft' : 'border-line bg-surface hover:border-primary/40')}>
                  <span className={cx('inline-flex size-14 shrink-0 items-center justify-center rounded-[16px] font-display text-[20px] font-extrabold', tone(cap))}>{cap ?? '?'}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-body font-bold">{m.role.name}</span>
                      {targets.includes(m.role.slug) && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-extrabold text-accent-ink">TARGET</span>}
                      {m.criticalGate === 'blocked' && <AlertTriangle className="size-3.5 text-vermillion" aria-label="critical gap" />}
                    </span>
                    <span className="grid grid-cols-4 gap-1.5" aria-hidden>
                      {m.dimensions.map((d) => <span key={d.key} title={`${d.label}: ${d.score ?? 'unknown'}`} className="block h-[5px] rounded-full bg-surface-2"><span className={cx('block h-[5px] rounded-full', DIM_COLOR[d.key])} style={{ width: `${d.score ?? 0}%` }} /></span>)}
                    </span>
                    <span className="text-[13px] text-muted">{m.role.family}</span>
                  </span>
                </button>
              );
            })}
            <label className="mt-1 inline-flex items-center gap-2 px-1 text-[13px] text-muted"><input type="checkbox" checked={includeDemo} onChange={(e) => setIncludeDemo(e.target.checked)} className="accent-primary" />Include demo postings in market signals</label>
          </section>
          {active && <RoleMatchDetail key={`${active}:${level}`} slug={active} level={level} includeDemo={includeDemo} targets={targets} more={more} setMore={setMore} />}
        </div>
      )}
    </>
  );
}

const GATE_ICON = { clear: <CheckCircle2 className="size-5 text-success" />, needs_evidence: <CircleHelp className="size-5 text-accent-ink" />, blocked: <AlertTriangle className="size-5 text-vermillion" /> };
const gapTag = (r: RequirementRow) => (r.critical ? { tag: 'CRITICAL', cls: 'bg-accent-soft text-accent-ink' } : r.normalizedWeight >= 0.08 ? { tag: 'IMPORTANT', cls: 'bg-primary-soft text-primary-ink' } : { tag: 'NICE', cls: 'bg-surface-2 text-muted' });

function RoleMatchDetail({ slug, level, includeDemo, targets, more, setMore }: { slug: string; level: string; includeDemo: boolean; targets: string[]; more: boolean; setMore: (v: boolean) => void }) {
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['matching', slug, level, includeDemo], queryFn: () => api.get<RoleMatch>(`/matching/${slug}${qs({ level, includeDemo })}`) });
  const assess = useAction((skillSlugs: string[]) => api.post<{ id: number }>('/assessments/blueprints', { skillSlugs, roleSlug: slug }).then((bp) => api.post<{ id: number }>(`/assessments/blueprints/${bp.id}/attempts`)), [], (a) => navigate(`/assessments/attempts/${a.id}`));
  const target = useAction(() => api.patch('/profile', { targetRoleSlugs: [slug, ...targets.filter((t) => t !== slug)].slice(0, 5) }), [['profile'], ['matching'], ['dashboard'], ['onboarding']], () => navigate(`/learning?role=${slug}`));
  if (q.isLoading) return <div className="flex-[999_1_460px]"><Loading rows={4} /></div>;
  if (q.error) return <div className="flex-[999_1_460px]"><ErrorState error={q.error} retry={q.refetch} /></div>;
  const m = q.data!;
  const cap = score(m.dimensions);
  const have = m.requirements.filter((r) => r.gate === 'met');
  const gaps = m.requirements.filter((r) => r.gate !== 'met').sort((a, b) => Number(b.critical) - Number(a.critical) || b.normalizedWeight - a.normalizedWeight).slice(0, 6);
  const unverifiedCritical = m.requirements.filter((r) => r.critical && r.gate !== 'met').map((r) => r.skillSlug).slice(0, 3);

  return (
    <section aria-label="Match details" className="card flex min-w-0 flex-[999_1_460px] flex-col gap-[22px] rounded-[24px] p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-muted">{m.role.family}</span>
          <h2 className="font-display text-[28px] font-extrabold tracking-[-0.02em]"><Link to={`/atlas/${m.role.slug}`} className="hover:text-primary-ink">{m.role.name}</Link></h2>
          <span className="inline-flex items-start gap-1.5 text-muted"><span className="mt-0.5 shrink-0">{GATE_ICON[m.criticalGate.status]}</span><span><b className="font-semibold text-ink">Critical skill gate: {m.criticalGate.status.replace('_', ' ')}</b> · {m.criticalGate.message}</span></span>
        </div>
        <div className="flex flex-col items-end">
          <span className={cx('font-display text-[44px] leading-none font-extrabold', toneInk(cap))}>{cap ?? '?'}</span>
          <span className="text-[13px] text-muted">capability</span>
        </div>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
        {m.dimensions.map((d) => (
          <div key={d.key} className="flex flex-col gap-2 rounded-[16px] bg-canvas p-4">
            <div className="flex justify-between font-semibold"><span>{d.label}</span><span className="tabular-nums">{d.score ?? '—'}</span></div>
            <span className="block h-2 rounded-full bg-surface-2"><span className={cx('block h-2 rounded-full', DIM_COLOR[d.key])} style={{ width: `${d.score ?? 0}%` }} /></span>
            <span className="text-[13px] leading-[1.45] text-muted">{d.score == null ? 'Not enough evidence yet' : d.explanation[0] ?? `${d.confidence} confidence`}</span>
          </div>
        ))}
      </div>

      {have.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <h3 className="text-body font-bold">Skills you already have</h3>
          <div className="flex flex-wrap gap-2">{have.map((r) => <span key={r.skillSlug} className="rounded-full bg-success-soft px-3 py-1.5 text-body-sm font-semibold text-success">✓ {r.skillName}</span>)}</div>
        </div>
      )}
      {gaps.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <h3 className="text-body font-bold">Gaps to close</h3>
          {gaps.map((r) => {
            const g = gapTag(r);
            return (
              <div key={r.skillSlug} className="flex items-center gap-3 rounded-[14px] border border-line px-3.5 py-3">
                <span className={cx('rounded-full px-2 py-[3px] text-[11px] font-extrabold', g.cls)}>{g.tag}</span>
                <span className="flex-1 font-semibold">{r.skillName}{r.gate === 'claimed' && <span className="ml-2 text-[13px] font-normal text-muted">claimed, not verified</span>}</span>
                {r.estimatedGapHours > 0 && <span className="text-[13px] text-muted">~{Math.round(r.estimatedGapHours)} h</span>}
              </div>
            );
          })}
        </div>
      )}
      {assess.error && <Notice tone="warn">{(assess.error as Error).message}</Notice>}
      {target.error && <Notice tone="warn">{(target.error as Error).message}</Notice>}

      <div className="flex flex-wrap gap-2.5">
        <Button variant="primary" className="h-12 rounded-[14px] px-5" loading={target.isPending} onClick={() => target.mutate(undefined)}>Make this my target &amp; plan</Button>
        <ButtonLink to={`/jobs?role=${m.role.slug}`} variant="outline" className="h-12 rounded-[14px]">See jobs</ButtonLink>
        {unverifiedCritical.length > 0 && <Button variant="text" className="h-12" loading={assess.isPending} onClick={() => assess.mutate(unverifiedCritical)}>Assess critical skills</Button>}
        <ButtonLink to={`/roadmap/${m.role.slug}`} variant="text" className="h-12">Skill roadmap</ButtonLink>
      </div>

      <div className="border-t border-line pt-4">
        <button onClick={() => setMore(!more)} aria-expanded={more} className="inline-flex cursor-pointer items-center gap-1 font-semibold text-primary-ink"><ChevronDown className={cx('size-4 transition-transform', !more && '-rotate-90')} />{more ? 'Hide' : 'Show'} full breakdown</button>
        {more && (
          <div className="mt-4">
            <CapabilityExplanation match={m} />
            {m.transferableFrom && <Notice className="mb-6">From your current role: {m.transferableFrom.rationale} Typical transition ~{m.transferableFrom.typicalMonths} months.</Notice>}
            <TransferableSkills match={m} />
            <SkillComparison match={m} onAssess={(slugs) => assess.mutate(slugs)} assessing={assess.isPending} />
            <p className="text-caption text-muted">{m.disclaimer}</p>
          </div>
        )}
      </div>
    </section>
  );
}
