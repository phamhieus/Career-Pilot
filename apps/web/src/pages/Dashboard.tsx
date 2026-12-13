import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AudioLines, Check, Mic, Play } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { ButtonLink, cx, EmptyState, ErrorState, fmtDate, label, Loading, Meter, StatTile, ThemeToggle } from '../components/ui';
import { SearchTrigger } from '../components/GlobalSearch';
import { useOnboarding } from '../components/Guide';
import { api } from '../lib/api';
import { listRecordings } from '../lib/recordings';
import { useMe } from '../lib/hooks';
import type { MatchSummary, Task } from '../lib/types';

/** "React, accessibility · gap: testing"; falls back to the family and critical-gate state when nothing is recorded yet. */
const matchNote = (m: MatchSummary) => {
  const parts = [m.strengths?.length ? m.strengths.join(', ') : null, m.topGaps?.length ? `gap: ${m.topGaps.join(', ')}` : null].filter(Boolean);
  if (parts.length) return parts.join(' · ');
  return `${m.role.family} · ${m.criticalGate === 'blocked' ? 'critical gap' : m.criticalGate === 'needs_evidence' ? 'needs evidence' : 'critical skills met'}${m.gapCount ? ` · ${m.gapCount} gap${m.gapCount === 1 ? '' : 's'}` : ''}`;
};

interface DashboardData {
  profile: { completeness: { score: number; checks: { key: string; done: boolean; label: string }[] }; headline: string; skillCounts: { status: string; count: number }[] };
  matches: MatchSummary[];
  plan: { id: number; title: string; stats: { done: number; total: number; doneHours: number; pastDue: number }; projectedEndDate: string; feasible: boolean } | null;
  upcomingTasks: Task[];
  applications: { open: number; nextActions: { applicationId: number; title: string; company: string; action: { title: string; detail: string } }[] };
  interviews: { id: number; mode: string; roundType: string; status: string; answerMode?: string; durationMinutes?: number; roleName: string | null; score: number | null; createdAt: string }[];
  resumeCount: number;
}

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const capability = (m: MatchSummary) => m.dimensions.find((d) => d.key === 'capability')?.score ?? null;
const hours = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : `${+h.toFixed(1)} h`);

/** Journey ring from the design: marigold arc on the hero track, "done/total" in the middle. */
function HeroRing({ value, total }: { value: number; total: number }) {
  const c = 2 * Math.PI * 40;
  return (
    <svg width="96" height="96" viewBox="0 0 96 96" role="img" aria-label={`Journey progress ${value} of ${total}`} className="shrink-0">
      <circle cx="48" cy="48" r="40" fill="none" stroke="var(--cp-hero-track)" strokeWidth="10" />
      <circle cx="48" cy="48" r="40" fill="none" stroke="var(--cp-marigold)" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(c * value) / Math.max(1, total)} ${c}`} transform="rotate(-90 48 48)" className="transition-all duration-500" />
      <text x="48" y="54" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontWeight="800" fontSize="20" fill="var(--cp-hero-ink)">{value}/{total}</text>
    </svg>
  );
}

export default function Dashboard() {
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<DashboardData>('/dashboard') });
  const ob = useOnboarding();
  // Recordings live only in this browser; the play badge shows only when one exists here.
  const recs = useQuery({ queryKey: ['recordings'], queryFn: listRecordings, staleTime: 0 });
  const recordedIds = new Set((recs.data ?? []).map((r) => r.sessionId));
  const [later, setLater] = useState(false);
  // Ticked tasks stay visible (struck through) until the next visit, like the design's checklist.
  const [done, setDone] = useState<Record<number, boolean>>({});
  if (q.isLoading) return <Loading rows={5} />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} />;
  const d = q.data!;
  const firstName = me.data?.displayName.split(' ')[0];
  const openChecks = d.profile.completeness.checks.filter((c) => !c.done);
  const best = [...d.matches].sort((a, b) => (capability(b) ?? -1) - (capability(a) ?? -1))[0];
  const step = ob.data?.steps.find((s) => s.n === ob.data!.current);

  const toggle = async (t: Task) => {
    const next = !done[t.id];
    setDone((s) => ({ ...s, [t.id]: next }));
    try {
      await api.patch(`/learning/tasks/${t.id}`, { status: next ? 'done' : 'todo' });
      qc.invalidateQueries({ queryKey: ['learning'] });
    } catch {
      setDone((s) => ({ ...s, [t.id]: !next }));
    }
  };
  // "This week" mixes one profile quick win, scheduled learning sessions and application follow-ups (max 4 rows).
  const quickWin = openChecks[0];
  const tasks = d.upcomingTasks.slice(0, quickWin ? 3 : 4);
  const followUps = d.applications.nextActions.slice(0, Math.max(0, 4 - tasks.length - (quickWin ? 1 : 0)));

  return (
    <div className="flex flex-col gap-7">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-body-sm text-muted">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <h1 className="font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.025em] md:text-[36px]">{greeting()}{firstName ? `, ${firstName}` : ''}.</h1>
          <p className="text-body text-muted">{d.profile.headline || 'Start by building your profile — everything else builds on it.'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SearchTrigger className="hidden w-[320px] lg:flex" />
          <ButtonLink to="/matching" variant="outline">View all matches</ButtonLink>
          <ThemeToggle className="hidden lg:inline-flex" />
        </div>
      </header>

      {!later && ob.data && (
        <section aria-label="Next step" className="flex flex-wrap items-center gap-7 rounded-[24px] bg-hero px-8 py-7 text-hero-ink">
          <HeroRing value={ob.data.completed} total={ob.data.total} />
          <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-2">
            <span className="text-[13px] font-semibold tracking-[.06em] text-hero-muted uppercase">Your next step</span>
            <h2 className="font-display text-[26px] leading-tight font-bold tracking-[-0.015em]">{step ? step.title : 'Practise a 15‑minute voice interview'}</h2>
            <p className="text-body leading-normal text-hero-muted">{step ? step.why : 'Answer out loud like a real call. We record it so you can replay each answer with feedback on structure, clarity and evidence.'}</p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link to={step ? step.href : '/interviews/new'} className="inline-flex h-12 items-center gap-2.5 rounded-[14px] bg-hero-btn px-[22px] text-body font-bold text-hero-btn-ink hover:brightness-105">
              {(!step || step.href.startsWith('/interviews')) && <Mic className="size-[18px]" strokeWidth={2.2} />}{step ? step.cta : 'Start voice interview'}
            </Link>
            <button onClick={() => setLater(true)} className="inline-flex h-12 cursor-pointer items-center rounded-[14px] px-4 font-semibold text-hero-muted hover:text-hero-ink">Later</button>
          </div>
        </section>
      )}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <StatTile label="Best match" value={capability(best ?? ({} as MatchSummary)) != null && best ? `${capability(best)}%` : '—'} hint={best ? `${best.role.name} · capability` : 'Explore roles to see matches'}>
          <Meter value={best ? capability(best) ?? 0 : 0} className="my-1" />
        </StatTile>
        <StatTile label="Learning plan" value={d.plan ? `${d.plan.stats.done}/${d.plan.stats.total}` : '—'} hint={d.plan ? (d.plan.stats.pastDue ? `${d.plan.stats.pastDue} past due` : `On track for ${fmtDate(d.plan.projectedEndDate)}`) : <Link to="/learning" className="hover:text-ink">Create a plan</Link>}>
          <Meter value={d.plan ? (d.plan.stats.done / Math.max(1, d.plan.stats.total)) * 100 : 0} color="bg-marigold" className="my-1" />
        </StatTile>
        <StatTile label="Applications" value={d.applications.open} hint={d.applications.nextActions.length ? `${d.applications.nextActions.length} need${d.applications.nextActions.length === 1 ? 's' : ''} a follow-up` : 'Nothing pending'}>
          <Meter value={Math.min(100, d.applications.open * 10)} color="bg-success" className="my-1" />
        </StatTile>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <section className="card flex flex-col gap-3.5 rounded-[20px] p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[19px] font-bold">This week</h2>
            {d.plan ? <span className="text-[13px] text-muted">{tasks.filter((t) => done[t.id]).length} of {tasks.length} done</span> : null}
          </div>
          {quickWin && (
            <Link to="/profile" className="flex min-h-14 items-center gap-3.5 rounded-[14px] border border-line bg-surface px-3 py-2 text-[15px]">
              <span className="size-6 shrink-0 rounded-[8px] border-2 border-muted" aria-hidden />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5"><span className="font-semibold">Complete your profile: {quickWin.label.toLowerCase()}</span><span className="text-[13px] text-muted">Profile · {d.profile.completeness.score}% complete{openChecks.length > 1 ? ` · ${openChecks.length - 1} more quick win${openChecks.length === 2 ? '' : 's'}` : ''}</span></span>
            </Link>
          )}
          {!d.plan && <EmptyState title="No learning plan yet" action={<ButtonLink to="/learning" variant="ghost">Create a plan</ButtonLink>}>A plan respects prerequisites, your weekly hours and deadline.</EmptyState>}
          {d.plan && tasks.length === 0 && <p className="text-body-sm text-muted">No sessions scheduled in the next days. <Link to={`/learning/${d.plan.id}`} className="font-semibold text-primary-ink">Open plan</Link></p>}
          {tasks.map((t) => {
            const on = !!done[t.id];
            return (
              <button key={t.id} onClick={() => toggle(t)} aria-pressed={on} className={cx('flex min-h-14 cursor-pointer items-center gap-3.5 rounded-[14px] border border-line px-3 py-2 text-left text-[15px]', on ? 'bg-surface-2' : 'bg-surface')}>
                <span className={cx('inline-flex size-6 shrink-0 items-center justify-center rounded-[8px] border-2 text-white', on ? 'border-primary bg-primary' : 'border-muted')}>{on && <Check className="size-3.5" strokeWidth={3.5} />}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={cx('font-semibold', on && 'line-through')}>{t.title}</span>
                  <span className="text-[13px] text-muted">{label(t.type)} · {d.plan!.title}{t.scheduledDate ? ` · ${fmtDate(t.scheduledDate)}` : ''}</span>
                </span>
                <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-caption font-semibold text-muted">{hours(t.estimatedHours)}</span>
              </button>
            );
          })}
          {followUps.map((a) => (
            <Link key={a.applicationId} to={`/applications/${a.applicationId}`} className="flex min-h-14 items-center gap-3.5 rounded-[14px] border border-line bg-surface px-3 py-2 text-[15px]">
              <span className="size-6 shrink-0 rounded-[8px] border-2 border-muted" aria-hidden />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5"><span className="font-semibold">{a.action.title}</span><span className="text-[13px] text-muted">Applications · {a.title} · {a.company}</span></span>
            </Link>
          ))}
        </section>

        <div className="flex flex-col gap-5">
          <section className="card flex flex-col gap-3.5 rounded-[20px] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-[19px] font-bold">Recent interviews</h2>
              <Link to="/interviews" className="text-body-sm font-semibold text-primary-ink">See all</Link>
            </div>
            {d.interviews.length === 0 && <p className="text-body-sm text-muted">No interviews yet. <Link to="/interviews/new" className="font-semibold text-primary-ink">Practise one</Link></p>}
            {d.interviews.map((s) => {
              const voice = s.answerMode === 'voice' || s.answerMode === 'video';
              const recorded = recordedIds.has(s.id);
              return (
                <Link key={s.id} to={`/interviews/${s.id}`} className="flex items-center gap-3.5 rounded-[14px] bg-surface-2 p-3">
                  <span className={cx('inline-flex h-12 w-[72px] shrink-0 items-center justify-center rounded-[10px]', recorded ? 'bg-stage text-white' : 'bg-primary-soft text-primary-ink')}>{recorded ? <Play className="size-[18px] fill-current" /> : <AudioLines className="size-[18px]" />}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate font-semibold">{s.roleName ?? label(s.mode)} · {label(s.roundType)} round</span>
                    <span className="text-[13px] text-muted">{s.answerMode === 'video' ? 'Video' : voice ? 'Voice' : 'Text'}{recorded ? ' · recorded' : ''}{s.durationMinutes ? ` · ${s.durationMinutes} min` : ''} · {fmtDate(s.createdAt)}</span>
                  </span>
                  {s.score != null ? <span className={cx('font-display text-[20px] font-extrabold', s.score >= 70 ? 'text-success' : 'text-accent-ink')}>{s.score}</span> : <span className="text-caption text-muted">{label(s.status)}</span>}
                </Link>
              );
            })}
          </section>

          <section className="card flex flex-col gap-4 rounded-[20px] p-6">
            <h2 className="font-display text-[19px] font-bold">Top role matches</h2>
            {d.matches.length === 0 && <p className="text-body-sm text-muted">No roles yet. <Link to="/atlas" className="font-semibold text-primary-ink">Browse the atlas</Link></p>}
            {d.matches.slice(0, 3).map((m) => {
              const cap = capability(m);
              return (
                <Link key={m.role.slug} to={`/matching?role=${m.role.slug}`} className="flex flex-col gap-2">
                  <span className="flex justify-between font-semibold"><span>{m.role.name}</span><span className="text-primary-ink">{cap != null ? `${cap}%` : '?'}</span></span>
                  <Meter value={cap ?? 0} className="h-2" />
                  <span className="text-[13px] text-muted">{matchNote(m)}</span>
                </Link>
              );
            })}
          </section>
        </div>
      </div>
    </div>
  );
}
