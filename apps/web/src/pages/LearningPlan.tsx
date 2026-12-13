import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, CalendarClock, Check, ClipboardCheck, ExternalLink, History, Play, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Button, ButtonLink, cx, ErrorState, fmtDate, label, Loading, Notice, Pill, ThemeToggle } from '../components/ui';
import { api } from '../lib/api';
import { useAction, useMeta } from '../lib/hooks';
import type { Task } from '../lib/types';
import { LearningFormatPicker, LEARNING_FORMATS, type LearningFormat } from '../components/LearningFormatPicker';
import { YouTubeLearningPlayer } from '../components/YouTubeLearningPlayer';
import { LearningSession } from '../components/LearningSession';
import { fmtHours, isClosed, KIND, SESSION_STATE, sessionName, sessionStates, shortDate, taskKind, weekRange, weekSessions, type LearningOption, type PlanDetail } from '../components/learningPlanModel';

const card = 'card rounded-[24px]';

export default function LearningPlan() {
  const { planId } = useParams();
  const navigate = useNavigate();
  const meta = useMeta();
  const [params, setParams] = useSearchParams();
  const q = useQuery({ queryKey: ['learning', planId], queryFn: () => api.get<PlanDetail>(`/learning/${planId}`) });
  const inv = [['learning'], ['dashboard'], ['roadmap']];
  const setStatus = useAction(({ id, status }: { id: number; status: string }) => api.patch(`/learning/tasks/${id}`, { status }), inv);
  const reschedule = useAction(() => api.post<{ missed: number }>(`/learning/${planId}/reschedule-missed`), inv);
  const replan = useAction(() => api.post(`/learning/${planId}/replan`), inv);
  const changeFormat = useAction((learningFormat: LearningFormat) => api.patch(`/learning/${planId}/format`, { learningFormat }), inv);
  const addSkills = useAction((slugs: string[]) => api.post(`/learning/${planId}/extra-skills`, { skillSlugs: slugs }), inv);
  const assess = useAction((slug: string) => api.post<{ id: number }>('/assessments/blueprints', { skillSlugs: [slug] }).then((bp) => api.post<{ id: number }>(`/assessments/blueprints/${bp.id}/attempts`)), [], (a) => navigate(`/assessments/attempts/${a.id}`));
  const [openTask, setOpenTask] = useState<number | null>(null);
  if (q.isLoading) return <div className="py-8"><Loading rows={5} /></div>;
  if (q.error) return <div className="py-8"><ErrorState error={q.error} retry={q.refetch} /></div>;
  const d = q.data!;
  const archived = d.plan.status !== 'active';
  const res = (ids: number[]) => d.resources.filter((r) => ids.includes(r.id));
  const skillName = (slug: string | null) => (slug ? meta.data?.skills.find((s) => s.slug === slug)?.name ?? label(slug) : null);
  const kindOf = (t: Task) => KIND[taskKind(t, d.resources, d.plan.learningFormat)];
  const toggle = (t: Task) => setStatus.mutate({ id: t.id, status: t.status === 'done' ? 'todo' : 'done' });

  const weeks = new Map<number, Task[]>();
  for (const t of d.tasks) weeks.set(t.weekIndex, [...(weeks.get(t.weekIndex) ?? []), t]);
  const weekList = [...weeks.entries()].sort((a, b) => a[0] - b[0]);
  const totalWeeks = weekList.length ? weekList[weekList.length - 1][0] + 1 : 0;
  const currentWeek = weekList.find(([, ts]) => ts.some((t) => !isClosed(t)))?.[0] ?? totalWeeks - 1;
  const weekTheme = (ts: Task[]) => d.milestones.find((m) => ts.some((t) => m.nodeKeys.includes(t.nodeKey)))?.title.replace(/^Milestone \d+:\s*/, '') ?? skillName(ts.find((t) => t.skillSlug)?.skillSlug ?? null) ?? 'Mixed practice';

  // URL state: ?week=N selects a week in the overview; ?item=<taskId> opens that item's study session.
  const itemId = Number(params.get('item')) || null;
  const itemTask = itemId ? d.tasks.find((t) => t.id === itemId) : undefined;
  const weekParam = params.get('week');
  const selWeek = itemTask?.weekIndex ?? (weekParam !== null && weeks.has(Number(weekParam)) ? Number(weekParam) : currentWeek);
  const go = (next: { week?: number; item?: number | null }) => {
    const p = new URLSearchParams(params);
    if (next.week !== undefined) p.set('week', String(next.week));
    if (next.item) p.set('item', String(next.item)); else p.delete('item');
    setParams(p);
    window.scrollTo({ top: 0 });
  };
  const selTasks = weeks.get(selWeek) ?? [];
  const sessions = weekSessions(selTasks);
  const states = sessionStates(sessions);

  if (itemTask) {
    return <LearningSession d={d} week={selWeek} theme={weekTheme(selTasks)} sessions={sessions} taskId={itemTask.id} onPick={(id) => go({ item: id })} onClose={() => go({ week: selWeek, item: null })}
      onToggle={toggle} onAssess={(slug) => assess.mutate(slug)} assessing={assess.isPending} archived={archived} skillName={skillName} />;
  }

  const horizon = new Date(); horizon.setDate(horizon.getDate() + 14);
  const nearTerm = d.tasks.filter((t) => t.scheduledDate && new Date(t.scheduledDate) <= horizon && t.status !== 'skipped' && (t.status !== 'done' || t.weekIndex >= currentWeek)).sort((a, b) => a.scheduledDate!.localeCompare(b.scheduledDate!)).slice(0, 8);

  // "Ready to verify" nudge: the skill with most finished tasks whose assessment is still open.
  const bySkill = new Map<string, Task[]>();
  for (const t of d.tasks) if (t.skillSlug) bySkill.set(t.skillSlug, [...(bySkill.get(t.skillSlug) ?? []), t]);
  const ready = [...bySkill.entries()].map(([slug, ts]) => ({ slug, done: ts.filter((t) => t.type !== 'assessment' && t.status === 'done').length, total: ts.filter((t) => t.type !== 'assessment').length, open: ts.some((t) => t.type === 'assessment' && t.status !== 'done') }))
    .filter((s) => s.open && s.done > 0 && s.done >= s.total - 1).sort((a, b) => b.done - a.done)[0];

  const status = d.stats.pastDue > 0 ? { text: `${d.stats.pastDue} past due`, cls: 'bg-accent-soft text-accent-ink' } : d.plan.feasible ? { text: 'On track', cls: 'bg-success-soft text-success' } : { text: 'Deadline at risk', cls: 'bg-rec-soft text-vermillion' };
  const pct = Math.round((d.stats.done / Math.max(1, d.stats.total)) * 100);

  // Resume: the first open item of the current week. "Resume" only once that session has progress; otherwise "Start".
  const curSessions = weekSessions(weeks.get(currentWeek) ?? []);
  const resume = curSessions.flatMap((s) => s.tasks.filter((t) => !isClosed(t)).map((t) => ({ t, s })))[0];
  const resumeStarted = !!resume && resume.s.tasks.some(isClosed);

  const details = (t: Task) => (
    <div className="flex flex-col gap-2 px-3.5 pb-3.5 pl-[92px] text-body-sm">
      {t.detail && <div className="text-ink-2">{t.detail}</div>}
      {res(t.resourceIds).length > 0 && <div className="flex flex-wrap gap-x-3">{res(t.resourceIds).map((r) => <a key={r.id} href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-caption font-semibold text-primary-ink hover:underline"><BookOpen className="size-3" />{r.title}<ExternalLink className="size-2.5" /></a>)}</div>}
      {t.type !== 'assessment' && d.learningOptions.find((o) => o.nodeKey === t.nodeKey) && <TaskLearningOptions key={`${t.id}:${d.plan.learningFormat}`} options={d.learningOptions.find((o) => o.nodeKey === t.nodeKey)!} preferred={d.plan.learningFormat} storageKey={`careerpilot:learning:${planId}:series:${t.nodeKey}`} />}
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" className="min-h-9" onClick={() => go({ item: t.id })} icon={<Play className="size-4" />}>Open session</Button>
        {t.type === 'assessment' && t.skillSlug && t.status !== 'done' && !archived && <Button variant="ghost" className="min-h-9" onClick={() => assess.mutate(t.skillSlug!)} icon={<ClipboardCheck className="size-4" />}>Start assessment</Button>}
        {t.type === 'assessment' && !t.skillSlug && t.status !== 'done' && <ButtonLink to={`/roadmap/${d.role.slug}`} variant="ghost" className="min-h-9">Checkpoint</ButtonLink>}
        {t.status === 'todo' && !archived && <Button variant="text" className="min-h-9 text-muted" onClick={() => setStatus.mutate({ id: t.id, status: 'skipped' })}>Skip</Button>}
      </div>
    </div>
  );

  const checkbox = (t: Task, round = false) => {
    const done = t.status === 'done';
    return <button aria-pressed={done} aria-label={done ? 'Mark as not done' : 'Mark as done'} disabled={archived} onClick={() => toggle(t)}
      className={cx('inline-flex shrink-0 cursor-pointer items-center justify-center border-2 text-white disabled:cursor-not-allowed', round ? 'size-[18px] rounded-full' : 'size-6 rounded-[8px]', done ? (round ? 'border-success bg-success' : 'border-primary bg-primary') : 'border-muted')}>{done && <Check className={round ? 'size-2.5' : 'size-3.5'} strokeWidth={round ? 4 : 3.5} />}</button>;
  };

  const taskRow = (t: Task) => {
    const done = t.status === 'done';
    const k = kindOf(t);
    const open = openTask === t.id;
    return (
      <div key={t.id} className={cx('rounded-[16px] border border-line', done || t.status === 'skipped' ? 'bg-canvas' : 'bg-surface')}>
        <div className="flex min-h-16 items-center gap-3.5 px-3.5 py-2.5 text-[15px]">
          {checkbox(t)}
          <span className={cx('inline-flex size-10 shrink-0 items-center justify-center rounded-[12px]', k.cls)}><k.Icon className="size-[18px]" /></span>
          <button onClick={() => setOpenTask(open ? null : t.id)} aria-expanded={open} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 text-left">
            <span className={cx('font-semibold', (done || t.status === 'skipped') && 'line-through')}>{t.title}{t.status === 'missed' && <span className="ml-2 rounded-full bg-rec-soft px-2 py-0.5 text-caption font-bold text-vermillion no-underline">missed</span>}</span>
            <span className="text-[13px] text-muted">{[k.label, skillName(t.skillSlug), t.scheduledDate && new Date(t.scheduledDate).toLocaleDateString(undefined, { weekday: 'short' })].filter(Boolean).join(' · ')}</span>
          </button>
          <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-caption font-bold text-muted">{fmtHours(t.estimatedHours)}</span>
        </div>
        {open && details(t)}
      </div>
    );
  };

  const selRange = weekRange(d.plan.startDate, selWeek);
  const selSkills = [...new Set(selTasks.map((t) => skillName(t.skillSlug)).filter(Boolean))] as string[];
  const selHours = selTasks.reduce((a, t) => a + t.estimatedHours, 0);
  const selDone = selTasks.filter(isClosed).length;

  return (
    <>
      <header className="mb-6 sticky top-0 z-30 -mx-4 flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-line bg-surface px-4 py-2.5 md:-mx-8 md:px-8">
        <Link to="/learning?new=1" className="inline-flex min-h-11 items-center gap-2 font-semibold text-muted hover:text-ink"><ArrowLeft className="size-[18px]" />Learning plans</Link>
        <span aria-hidden className="hidden h-7 w-px bg-line sm:block" />
        <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-0.5">
          <h1 className="font-display text-[22px] leading-tight font-extrabold tracking-[-0.02em]">{totalWeeks ? `Your ${totalWeeks}‑week learning plan` : d.plan.title}</h1>
          <span className="text-[13px] text-muted"><Link to={`/matching?role=${d.role.slug}`} className="font-semibold hover:text-ink">{d.role.name}</Link> · about {d.plan.weeklyHours} h a week over {d.plan.studyDaysPerWeek} days · re‑planned when you pass an assessment</span>
        </div>
        <span className={cx('rounded-full px-3 py-1.5 text-[13px] font-bold', status.cls)} title={d.plan.feasibilityNote}>{status.text}</span>
        <div className="flex flex-wrap items-center gap-2">
          {!archived && <Button variant="text" icon={<RefreshCw className="size-4" />} loading={replan.isPending} onClick={() => replan.mutate(undefined)}>Recalculate</Button>}
          <ButtonLink to="/learning?new=1" variant="outline">Adjust plan</ButtonLink>
          <ThemeToggle />
        </div>
      </header>

      <div className="mb-6 flex flex-col gap-4 empty:hidden">
        {archived && <Notice tone="warn">This plan is archived (goal changed). History is kept for reference.</Notice>}
        {!d.plan.feasible && <Notice tone="warn"><b>Deadline at risk.</b> {d.plan.feasibilityNote}</Notice>}
        {d.stats.pastDue > 0 && !archived && (
          <div className="flex flex-wrap items-center gap-3 rounded-[20px] bg-accent-soft px-5 py-4 text-accent-ink">
            <CalendarClock className="size-5" /><div className="flex-1 text-body-sm"><b>{d.stats.pastDue} session(s) are past due.</b> Reschedule from today without exceeding your weekly hours.</div>
            <Button variant="primary" loading={reschedule.isPending} onClick={() => reschedule.mutate(undefined)}>Reschedule missed</Button>
          </div>
        )}
        {d.jobSuggestions.length > 0 && !archived && (
          <Notice>
            <div className="mb-2 font-medium">Tracked jobs require skills this plan doesn’t cover:</div>
            <ul className="mb-2">{d.jobSuggestions.map((s) => <li key={s.skillSlug}><b>{s.skillName}</b> — {s.jobs.join('; ')}</li>)}</ul>
            <Button variant="ghost" loading={addSkills.isPending} onClick={() => addSkills.mutate(d.jobSuggestions.map((s) => s.skillSlug))}>Add them to the plan</Button>
          </Notice>
        )}
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <nav aria-label="Weeks" className="flex max-h-[420px] min-w-0 flex-[1_1_250px] flex-col gap-0.5 overflow-y-auto lg:sticky lg:top-6 lg:max-h-[calc(100vh-48px)] lg:border-r lg:border-line lg:pr-3.5">
          <div className="flex flex-col gap-2 px-2 pb-3">
            <span className="text-caption font-semibold tracking-[.06em] text-muted uppercase">Plan content</span>
            <span className="block h-2 overflow-hidden rounded-full bg-surface-2"><span className="block h-2 rounded-full bg-marigold" style={{ width: `${pct}%` }} /></span>
            <span className="text-[13px] text-muted"><span>{d.stats.done} of {d.stats.total} tasks</span> · {Math.round(d.stats.doneHours)} of {Math.round(d.plan.totalHours)} h studied</span>
            <span className="text-[13px] text-muted">Projected finish {new Date(d.plan.projectedEndDate).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
          </div>
          {weekList.map(([w, ts]) => {
            const allDone = ts.every(isClosed);
            const isNow = w === currentWeek && !allDone;
            const on = w === selWeek;
            const metaText = allDone ? `Done · ${ts.length} items` : isNow ? `Current · ${ts.filter(isClosed).length} of ${ts.length} done` : `${ts.length} item${ts.length === 1 ? "" : "s"} · ${fmtHours(ts.reduce((s, t) => s + t.estimatedHours, 0))}`;
            return (
              <button key={w} onClick={() => go({ week: w })} aria-current={on ? 'page' : undefined} className={cx('flex min-h-[52px] shrink-0 cursor-pointer items-center gap-3 rounded-[12px] px-2.5 py-1.5 text-left', on ? 'bg-primary-soft' : 'hover:bg-surface-2')}>
                <span className={cx('inline-flex size-[30px] shrink-0 items-center justify-center rounded-[9px] text-[13px] font-extrabold', allDone ? 'bg-success-soft text-success' : isNow ? 'bg-primary text-white' : 'bg-surface-2 text-muted')}>{allDone ? '✓' : w + 1}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5"><span className={cx('line-clamp-2 text-body-sm', on ? 'font-bold' : 'font-semibold')} title={weekTheme(ts)}>Week {w + 1} · {weekTheme(ts)}</span><span className="text-caption text-muted">{metaText}</span></span>
              </button>
            );
          })}
        </nav>

        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-[22px]">
          {resume && !archived && (
            <section aria-label="Resume" className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-[20px] bg-hero px-6 py-5 text-hero-ink">
              <span className="inline-flex size-[52px] shrink-0 items-center justify-center rounded-[14px] bg-white/15"><Play className="size-[22px] fill-current" /></span>
              <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-1">
                <span className="text-[13px] font-semibold text-hero-muted">{resumeStarted ? 'Pick up where you left off' : 'Up next'} · Week {currentWeek + 1} · Session {resume.s.n}</span>
                <span className="font-display text-[19px] font-bold">{resume.t.title}</span>
                <span className="text-body-sm text-hero-muted">{kindOf(resume.t).label} · {fmtHours(resume.t.estimatedHours)}</span>
              </div>
              <button onClick={() => go({ item: resume.t.id })} className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-[14px] bg-hero-btn px-[22px] text-body font-bold text-hero-btn-ink hover:brightness-[0.97]">{resumeStarted ? 'Resume' : 'Start'}</button>
            </section>
          )}

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-muted">{selRange.text}{selRange.isNow ? ' · this week' : selWeek < currentWeek ? ' · completed' : selWeek > currentWeek ? ' · coming up' : ''}</span>
            <h2 className="font-display text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em]">Week {selWeek + 1} · {weekTheme(selTasks)}</h2>
            {selSkills.length > 0 && <p className="max-w-[720px] text-body leading-[1.55] text-muted">Covers {selSkills.length > 1 ? `${selSkills.slice(0, -1).join(', ')} and ${selSkills[selSkills.length - 1]}` : selSkills[0]}.</p>}
          </div>

          <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
            {[[String(sessions.length), 'sessions'], [String(selTasks.length), 'items'], [fmtHours(selHours), 'planned'], [`${selDone} of ${selTasks.length}`, 'items done']].map(([v, l]) => (
              <div key={l} className="flex flex-col gap-0.5 rounded-[16px] border border-line bg-surface px-4 py-3.5"><span className="font-display text-[22px] font-extrabold">{v}</span><span className="text-[13px] text-muted">{l}</span></div>
            ))}
          </div>

          <section aria-label="Sessions" className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="font-display text-[19px] font-bold">Sessions in this week</h2>
              <span className="text-[13px] text-muted">Do them in order, whenever suits you. Each one is about one sitting.{sessions.some((s) => !s.date) && ' Daily dates are set two weeks ahead; later items get theirs as you get closer.'}</span>
            </div>
            {sessions.map((s, si) => {
              const st = states[si];
              const S = SESSION_STATE[st];
              const primary = st === 'progress' || st === 'next';
              const hrs = s.tasks.reduce((a, t) => a + t.estimatedHours, 0);
              const first = s.tasks.find((t) => !isClosed(t)) ?? s.tasks[0];
              return (
                <div key={s.key} className={cx('flex flex-col gap-3 rounded-[18px] bg-surface px-[18px] py-4', primary ? 'border-2 border-primary' : 'border border-line')}>
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
                    <span className={cx('inline-flex size-[52px] shrink-0 flex-col items-center justify-center rounded-[14px] leading-[1.1]', st === 'done' ? 'bg-success-soft text-success' : primary ? 'bg-primary text-white' : 'bg-surface-2 text-ink')}>
                      <span className="text-[11px] font-bold uppercase">Session</span><span className="font-display text-[19px] font-extrabold">{s.n}</span>
                    </span>
                    <span className="flex min-w-0 flex-[1_1_200px] flex-col gap-0.5">
                      <span className="font-bold">{sessionName(s)}</span>
                      <span className="text-[13px] text-muted">{[s.date ? shortDate(s.date) : 'Not scheduled yet', `${s.tasks.length} item${s.tasks.length > 1 ? 's' : ''}`, fmtHours(hrs)].join(' · ')}</span>
                    </span>
                    <span className={cx('rounded-full px-2.5 py-1 text-caption font-bold', S.cls)}>{S.label}</span>
                    <button onClick={() => go({ item: first.id })} className={cx('inline-flex h-[42px] cursor-pointer items-center rounded-[12px] border px-4 text-body-sm font-bold', primary ? 'border-primary bg-primary text-white hover:brightness-110' : 'border-line bg-surface text-ink hover:border-primary/50')}>{S.cta}<span className="sr-only"> session {s.n}</span></button>
                  </div>
                  <div className="flex flex-col gap-0.5 sm:pl-[66px]">
                    {s.tasks.map((t) => {
                      const k = kindOf(t);
                      return (
                        <div key={t.id} className="flex min-h-9 items-center gap-2.5">
                          {checkbox(t, true)}
                          <span className={cx('inline-flex shrink-0 items-center gap-[5px] rounded-full py-0.5 pr-2 pl-1.5 text-[11px] font-bold', k.cls)}><k.Icon className="size-3" />{k.label}</span>
                          <button onClick={() => go({ item: t.id })} className={cx('min-w-0 flex-1 cursor-pointer text-left text-body-sm hover:underline', isClosed(t) && 'text-muted line-through')}>{t.title}</button>
                          <span className="shrink-0 text-[13px] text-muted">{fmtHours(t.estimatedHours)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </section>

          <div className="mt-2 flex flex-wrap items-start gap-5">
            <section aria-label="Next two weeks" className={cx(card, 'flex min-w-0 flex-[999_1_420px] flex-col gap-2.5 p-6')}>
              <div className="mb-1 flex items-center justify-between gap-2">
                <h2 className="font-display text-[19px] font-bold">Next two weeks</h2>
                <span className="text-[13px] text-muted">Tick a task to mark it done</span>
              </div>
              {nearTerm.length === 0 ? <p className="text-body-sm text-muted">No sessions scheduled in the near term.</p> : nearTerm.map(taskRow)}
            </section>

            <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
              <section aria-label="Continue watching" className={cx(card, 'overflow-hidden p-[18px]')}>
                <span className="mb-2 block text-[13px] font-semibold text-muted">Your YouTube course series</span>
                <YouTubeLearningPlayer key={planId} sources={d.videoSeries} storageKey={`careerpilot:learning:${planId}:series:main`} label={d.role.name} />
              </section>
              {ready && !archived && (
                <section className="flex flex-col gap-2 rounded-[24px] bg-accent-soft p-5">
                  <span className="font-display text-[17px] font-bold text-accent-ink">Ready to verify {skillName(ready.slug)}?</span>
                  <span className="leading-normal">You finished {ready.done} of {ready.total} {skillName(ready.slug)} tasks. A short assessment turns it from evidence into verified and lifts your match.</span>
                  <Button variant="outline" loading={assess.isPending} onClick={() => assess.mutate(ready.slug)} className="mt-1 min-h-[42px] self-start border-accent-ink bg-transparent font-bold text-accent-ink">Take assessment</Button>
                </section>
              )}
              <section className={cx(card, 'p-5')}>
                <LearningFormatPicker value={d.plan.learningFormat} onChange={(format) => changeFormat.mutate(format)} disabled={archived || changeFormat.isPending} />
                <p className="mt-3 text-caption text-muted">Changing this preference reschedules remaining work. Completed history is kept.</p>
                {changeFormat.error && <p role="alert" className="mt-2 text-caption text-vermillion">{(changeFormat.error as Error).message}</p>}
              </section>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <section className={cx(card, 'p-6')}>
              <h2 className="mb-4 font-display text-[19px] font-bold">Milestones</h2>
              <ol className="relative flex flex-col gap-4 border-l-2 border-line pl-5">
                {d.milestones.map((m) => <li key={m.id} className="relative"><span className={cx('absolute top-1 -left-[28px] size-3.5 rounded-full', m.status === 'done' ? 'bg-success' : 'border-2 border-primary bg-surface')} /><div className="font-semibold">{m.title}</div><div className="text-[13px] text-muted">target {fmtDate(m.targetDate)}</div></li>)}
              </ol>
            </section>
            <section className={cx(card, 'p-6')}>
              <h2 className="mb-4 flex items-center gap-2 font-display text-[19px] font-bold"><History className="size-4" />Revisions</h2>
              <div className="flex flex-col gap-3">
                {d.revisions.length === 0 && <p className="text-body-sm text-muted">No revisions yet.</p>}
                {d.revisions.map((r) => <div key={r.id} className="rounded-[14px] bg-canvas p-4"><div className="flex items-center justify-between gap-2"><Pill tone={r.reason.includes('failed') || r.reason.includes('missed') ? 'yellow' : r.reason.includes('passed') ? 'green' : 'neutral'}>{r.reason.replace(/_/g, ' ')}</Pill><span className="text-caption text-muted">{fmtDate(r.createdAt)}</span></div><p className="mt-2 text-body-sm text-ink-2">{r.summary}</p></div>)}
              </div>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}

function TaskLearningOptions({ options, preferred, storageKey }: { options: LearningOption; preferred: LearningFormat; storageKey: string }) {
  const [format, setFormat] = useState(preferred);
  const [open, setOpen] = useState(false);
  return <details className="rounded-[12px] border border-line p-2.5" onToggle={(e) => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer text-caption font-semibold text-primary-ink">Choose learning material: documents, project or YouTube</summary>
    <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={`Learning material for ${options.label}`}>
      {LEARNING_FORMATS.map(({ value, label, icon: Icon }) => <button key={value} type="button" aria-pressed={format === value} onClick={() => setFormat(value)} className={cx('inline-flex min-h-8 items-center gap-1 rounded-full border px-3 text-caption font-semibold', format === value ? 'border-primary bg-primary-soft text-primary-ink' : 'border-line')}><Icon className="size-3.5" />{label}</button>)}
    </div>
    <div className="mt-3 text-body-sm text-ink-2">
      {format === 'docs' && (options.docs.length ? <ul className="flex flex-col gap-2">{options.docs.map((r) => <li key={r.id}><a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">{r.title}<ExternalLink className="size-3" /></a><div className="text-caption text-muted">{r.provider} · {r.type}{!r.free && ' · Paid'}</div></li>)}</ul> : <p className="text-caption text-muted">No document is linked to this topic yet. Try the project or YouTube option.</p>)}
      {format === 'project' && <><div className="mb-1 font-medium">Practical brief</div><p className="whitespace-pre-wrap">{options.projectBrief || `Apply ${options.label} in a small, demonstrable piece of work. Explain your approach and validate the result.`}</p><p className="mt-2 text-caption text-muted">Keep the deliverable, your decisions and validation results as evidence. Previewing this option does not add study hours to your plan.</p></>}
      {format === 'youtube' && open && <>
        <YouTubeLearningPlayer sources={[...options.series, ...options.videos.map((r) => ({ ...r, id: `resource-${r.id}` }))]} storageKey={storageKey} label={options.label} />
        <a href={options.youtubeSearchUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">Find {options.label} lessons on YouTube<ExternalLink className="size-3" /></a>
        <p className="mt-2 text-caption text-muted">Choose the lessons relevant to this task from the series, then complete the practical work. You can also browse YouTube and paste another playlist into the player above.</p>
      </>}
    </div>
  </details>;
}
