import { ArrowLeft, ArrowRight, Check, ClipboardCheck, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import type { Task } from '../lib/types';
import { Button, ButtonLink, cx, ThemeToggle } from './ui';
import { fmtHours, isClosed, KIND, shortDate, taskKind, type PlanDetail, type PlanSession } from './learningPlanModel';
import { YouTubeLearningPlayer } from './YouTubeLearningPlayer';

/**
 * One study session inside a plan week: the week's sessions on the left, the current item in the middle,
 * with the material for its format, a completion toggle and previous / next navigation.
 */
export function LearningSession({ d, week, theme, sessions, taskId, onPick, onClose, onToggle, onAssess, assessing, archived, skillName }: {
  d: PlanDetail; week: number; theme: string; sessions: PlanSession[]; taskId: number;
  onPick: (id: number) => void; onClose: () => void; onToggle: (t: Task) => void; onAssess: (slug: string) => void; assessing: boolean; archived: boolean;
  skillName: (slug: string | null) => string | null;
}) {
  const items = sessions.flatMap((s) => s.tasks);
  const idx = Math.max(0, items.findIndex((t) => t.id === taskId));
  const cur = items[idx];
  const session = sessions.find((s) => s.tasks.includes(cur))!;
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries(sessions.map((s) => [s.key, true])));
  const kind = taskKind(cur, d.resources, d.plan.learningFormat);
  const K = KIND[kind];
  const done = cur.status === 'done';
  const sDone = session.tasks.filter(isClosed).length;
  const sHours = session.tasks.reduce((a, t) => a + t.estimatedHours, 0);
  const weekDone = items.filter(isClosed).length;
  const option = d.learningOptions.find((o) => o.nodeKey === cur.nodeKey);
  const linked = d.resources.filter((r) => cur.resourceIds.includes(r.id));
  const reading = linked.length ? linked : option?.docs ?? [];
  const source = [skillName(cur.skillSlug), reading[0]?.provider].filter(Boolean).join(' · ');

  return (
    <div className="flex flex-col">
      <header className="mb-5 sticky top-0 z-30 -mx-4 flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-line bg-surface px-4 py-2.5 md:-mx-8 md:px-8">
        <button onClick={onClose} className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-muted hover:text-ink"><ArrowLeft className="size-[18px]" />Week {week + 1} overview</button>
        <span aria-hidden className="hidden h-7 w-px bg-line sm:block" />
        <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-0.5">
          <span className="font-display text-[17px] font-bold">Session {session.n} of {sessions.length}</span>
          <span className="text-[13px] text-muted">Week {week + 1} · {theme} · {d.role.name}</span>
        </div>
        <div className="flex flex-[0_1_240px] items-center gap-2.5">
          <span className="block h-2 flex-1 overflow-hidden rounded-full bg-surface-2"><span className="block h-2 rounded-full bg-marigold" style={{ width: `${Math.round((sDone / session.tasks.length) * 100)}%` }} /></span>
          <span className="text-body-sm font-bold whitespace-nowrap">{sDone} of {session.tasks.length} done · {fmtHours(sHours)}</span>
        </div>
        <ThemeToggle />
      </header>

      <div className="flex flex-wrap items-start gap-6">
        <nav aria-label="Sessions this week" className="flex max-h-[360px] min-w-0 flex-[1_1_260px] flex-col gap-1 overflow-y-auto lg:max-h-none lg:border-r lg:border-line lg:pr-4">
          <div className="flex flex-col gap-1 px-2 pb-2.5">
            <span className="text-caption font-semibold tracking-[.06em] text-muted uppercase">Week {week + 1} · sessions</span>
            <span className="font-semibold">{weekDone} of {items.length} items done this week</span>
          </div>
          {sessions.map((s) => {
            const n = s.tasks.filter(isClosed).length;
            const all = n === s.tasks.length;
            const here = s === session;
            const isOpen = !!open[s.key];
            return (
              <div key={s.key} className="flex shrink-0 flex-col">
                <button onClick={() => setOpen({ ...open, [s.key]: !isOpen })} aria-expanded={isOpen} className="flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[12px] px-2 py-1.5 text-left">
                  <span className={cx('inline-flex size-[30px] shrink-0 items-center justify-center rounded-[9px] text-[13px] font-extrabold', all ? 'bg-success-soft text-success' : here ? 'bg-primary text-white' : 'bg-surface-2 text-muted')}>{all ? '✓' : s.n}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5"><span className="text-body-sm font-bold">Session {s.n}{s.date && <span className="font-normal text-muted"> · {shortDate(s.date)}</span>}</span><span className="text-caption text-muted">{all ? 'Done' : `${n} of ${s.tasks.length} done`} · {fmtHours(s.tasks.reduce((a, t) => a + t.estimatedHours, 0))}</span></span>
                  <span aria-hidden className="text-[18px] text-muted">{isOpen ? '−' : '+'}</span>
                </button>
                {isOpen && (
                  <div className="flex flex-col gap-0.5 pt-0.5 pb-2.5 pl-5">
                    {s.tasks.map((t) => {
                      const on = t.id === cur.id;
                      const tk = KIND[taskKind(t, d.resources, d.plan.learningFormat)];
                      const closed = isClosed(t);
                      return (
                        <button key={t.id} onClick={() => onPick(t.id)} aria-current={on ? 'step' : undefined} className={cx('flex min-h-12 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-left text-body-sm', on ? 'bg-primary-soft' : 'hover:bg-surface-2')}>
                          <span className={cx('inline-flex size-[18px] shrink-0 items-center justify-center rounded-full border-2 text-white', closed ? 'border-success bg-success' : on ? 'border-primary' : 'border-muted')}>{closed && <Check className="size-2.5" strokeWidth={4} />}</span>
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5"><span className={on ? 'font-bold' : 'font-medium'}>{t.title}</span><span className="inline-flex items-center gap-1.5 text-caption text-muted"><tk.Icon className="size-3" />{tk.label} · {fmtHours(t.estimatedHours)}</span></span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-[18px]">
          <span className="text-[13px] font-semibold text-muted">Week {week + 1} · {theme} · Session {session.n}{session.date && ` · ${shortDate(session.date)}`}</span>

          {kind === 'video' && (
            <div className="card rounded-[18px] p-4">
              {option && (option.series.length + option.videos.length > 0)
                ? <YouTubeLearningPlayer key={cur.id} sources={[...option.series, ...option.videos.map((r) => ({ ...r, id: `resource-${r.id}` }))]} storageKey={`careerpilot:learning:${d.plan.id}:series:${cur.nodeKey}`} label={option.label} />
                : <p className="text-body-sm text-muted">No lesson is linked to this topic yet.</p>}
              {option && <a href={option.youtubeSearchUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-body-sm font-semibold text-primary-ink hover:underline">Find {option.label} lessons on YouTube<ExternalLink className="size-3" /></a>}
            </div>
          )}

          {(kind === 'web' || kind === 'docs' || kind === 'review') && (
            <>
              {reading.length > 0 ? (
                <div className="flex flex-col gap-3">
                  {reading.map((r) => (
                    <div key={r.id} className="overflow-hidden rounded-[18px] border border-line bg-surface">
                      <div className="flex items-center gap-2.5 border-b border-line bg-surface-2 px-3.5 py-2.5">
                        <span className="flex h-[34px] min-w-0 flex-1 items-center overflow-hidden rounded-[8px] bg-canvas px-3 text-[13px] whitespace-nowrap text-muted">{r.url}</span>
                        <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-3 text-[13px] font-semibold hover:border-primary/50">Open site<ExternalLink className="size-3.5" /></a>
                      </div>
                      <div className="flex flex-col gap-1 px-5 py-4">
                        <span className="font-semibold">{r.title}</span>
                        <span className="text-[13px] text-muted">{[r.provider, r.type, r.estimatedHours ? `about ${fmtHours(r.estimatedHours)}` : null, r.free ? null : 'Paid'].filter(Boolean).join(' · ')}</span>
                      </div>
                    </div>
                  ))}
                  <span className="text-[13px] text-muted">You read this on the source site. Come back and mark it done; the plan checks it off and moves you on.</span>
                </div>
              ) : <div className="card rounded-[18px] p-5 text-body-sm text-muted">No reading is linked to this topic yet.{option && <> <a href={option.youtubeSearchUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary-ink hover:underline">Find {option.label} lessons on YouTube</a>.</>}</div>}
              {cur.detail && <p className="text-body-sm text-ink-2">{cur.detail}</p>}
            </>
          )}

          {kind === 'practice' && (
            <div className="card flex flex-col gap-3.5 rounded-[18px] p-6">
              <span className="text-[13px] font-bold tracking-[.06em] text-muted uppercase">What to build</span>
              <p className="leading-[1.6] whitespace-pre-wrap">{cur.detail || option?.projectBrief || `Apply ${option?.label ?? 'this topic'} in a small, demonstrable piece of work.`}</p>
              <ol className="flex list-decimal flex-col gap-1.5 pl-5 leading-normal">
                <li>Build it in your own repo or a sandbox.</li>
                <li>Check it against the brief and fix what is missing.</li>
                <li>Keep the deliverable and your decisions as evidence for your profile.</li>
              </ol>
            </div>
          )}

          {kind === 'assessment' && (
            <div className="card flex flex-col gap-4 rounded-[18px] p-6">
              {cur.detail && <p className="leading-normal">{cur.detail}</p>}
              <span className="rounded-[12px] bg-canvas px-3.5 py-3 text-body-sm leading-normal text-muted">A short quiz plus a practical task. Passing verifies the skill on your profile and re‑plans the weeks ahead; if you don’t pass yet, review work is added for you.</span>
              {!archived && !done && (cur.skillSlug
                ? <Button variant="primary" className="self-start" loading={assessing} icon={<ClipboardCheck className="size-4" />} onClick={() => onAssess(cur.skillSlug!)}>Start assessment</Button>
                : <ButtonLink to={`/roadmap/${d.role.slug}`} variant="primary" className="self-start">Open checkpoint on the roadmap</ButtonLink>)}
            </div>
          )}

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-[1_1_360px] flex-col gap-2">
              <h1 className="font-display text-[26px] leading-tight font-extrabold tracking-[-0.02em]">{cur.title}</h1>
              <span className="flex flex-wrap items-center gap-2 text-body-sm text-muted">
                <span className={cx('inline-flex items-center gap-1.5 rounded-full py-[3px] pr-2.5 pl-2 text-caption font-bold', K.cls)}><K.Icon className="size-[13px]" />{K.label}</span>
                {[source, fmtHours(cur.estimatedHours)].filter(Boolean).join(' · ')}
              </span>
            </div>
            <button onClick={() => onToggle(cur)} disabled={archived} aria-pressed={done} className={cx('inline-flex h-11 cursor-pointer items-center gap-2 rounded-[12px] border px-4 text-[15px] font-bold disabled:cursor-not-allowed disabled:opacity-50', done ? 'border-success-soft bg-success-soft text-success' : 'border-line bg-surface text-ink hover:border-primary/50')}>
              <Check className="size-4" strokeWidth={2.6} />{done ? 'Completed' : 'Mark as completed'}
            </button>
          </div>

          <div className="flex flex-wrap justify-between gap-2.5 border-t border-line pt-2">
            <Button variant="outline" disabled={idx === 0} onClick={() => onPick(items[idx - 1].id)} icon={<ArrowLeft className="size-4" />}>Previous</Button>
            <Button variant="primary" disabled={idx >= items.length - 1} onClick={() => onPick(items[idx + 1].id)}>Next item<ArrowRight className="size-4" /></Button>
          </div>
        </div>
      </div>
    </div>
  );
}
