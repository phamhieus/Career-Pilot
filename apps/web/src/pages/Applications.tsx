import { useQuery } from '@tanstack/react-query';
import { BookOpenCheck, Columns3, FlaskConical, Table } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button, ButtonLink, Card, cx, DemoBadge, EmptyState, ErrorState, Field, fmtDate, label, Loading, Modal, Notice, PageHeader, Pill, Select, Stat, StatTile, Textarea } from '../components/ui';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { OUTCOMES } from '../lib/types';

export interface AppRow { id: number; stage: string; outcome: string | null; appliedAt: string | null; source: string; updatedAt: string; followUpAt: string | null; resumeLabel: string | null; roundCount: number; jobSnapshot: { title: string; company: string; isDemo: boolean; url: string | null }; nextAction: { title: string } | null }
interface Analytics { total: number; demoJobs: number; byStage: { stage: string; count: number }[]; byOutcome: { outcome: string; count: number }[]; funnel: { stage: string; count: number }[]; responseRate: number | null; medianDaysToResponse: number | null; bySource: { source: string; count: number }[] }

export function useStageChange(onDone?: () => void) {
  return useAction(({ id, stage, outcome, note }: { id: number; stage: string; outcome?: string | null; note?: string }) => api.post(`/applications/${id}/stage`, { stage, outcome: outcome ?? null, note }), [['applications'], ['application'], ['dashboard']], onDone);
}

export function CloseModal({ target, onClose }: { target: { id: number } | null; onClose: () => void }) {
  const [outcome, setOutcome] = useState<string>('rejected');
  const [note, setNote] = useState('');
  const change = useStageChange(onClose);
  return (
    <Modal open={!!target} onClose={onClose} title="Close application">
      <div className="flex flex-col gap-4">
        <Field label="Outcome"><Select value={outcome} onChange={(e) => setOutcome(e.target.value)}>{OUTCOMES.map((o) => <option key={o} value={o}>{label(o)}</option>)}</Select></Field>
        <Field label="Note (optional)"><Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {change.error && <p className="text-body-sm text-vermillion">{(change.error as Error).message}</p>}
        <div className="flex justify-end"><Button variant="primary" loading={change.isPending} onClick={() => target && change.mutate({ id: target.id, stage: 'closed', outcome, note })}>Close application</Button></div>
      </div>
    </Modal>
  );
}

const COLUMNS = [
  { title: 'Saved', stages: ['saved'], dot: 'bg-muted', move: { label: 'Applied', stage: 'applied' } },
  { title: 'Applied', stages: ['applied'], dot: 'bg-primary', move: { label: 'Interview', stage: 'interview' } },
  { title: 'Interviewing', stages: ['screening', 'assessment', 'interview'], dot: 'bg-marigold', move: { label: 'Offer', stage: 'offer' } },
  { title: 'Offer', stages: ['offer'], dot: 'bg-success', move: null },
] as const;
const dayMonth = (d: string | null) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');
const when = (a: AppRow) => (a.stage === 'saved' ? `saved ${dayMonth(a.updatedAt)}` : a.appliedAt ? `${a.stage === 'applied' ? 'applied' : label(a.stage).toLowerCase()} ${dayMonth(a.appliedAt)}` : label(a.stage));
const needsFollowUp = (a: AppRow) => a.stage !== 'closed' && !!a.followUpAt && new Date(a.followUpAt) <= new Date();
const moveBtn = 'ml-auto h-[34px] shrink-0 cursor-pointer rounded-[10px] border border-line bg-surface px-3 text-[13px] font-semibold hover:border-primary/50';

export default function Applications() {
  const q = useQuery({ queryKey: ['applications'], queryFn: () => api.get<AppRow[]>('/applications') });
  const an = useQuery({ queryKey: ['applications', 'analytics'], queryFn: () => api.get<Analytics>('/applications/analytics') });
  const sample = useAction(() => api.post<{ inserted: number; total: number; candidateName: string }>('/applications/sample'), [['applications'], ['dashboard'], ['onboarding']]);
  const [dragging, setDragging] = useState<number | null>(null);
  const [closing, setClosing] = useState<{ id: number } | null>(null);
  const [showStats, setShowStats] = useState(false);
  const change = useStageChange();
  const drop = (stage: string) => {
    if (dragging == null) return;
    const app = q.data?.find((a) => a.id === dragging);
    setDragging(null);
    if (!app || app.stage === stage) return;
    change.mutate({ id: app.id, stage });
  };
  const [view, setView] = useState<'board' | 'table'>('board');
  const closed = q.data?.filter((a) => a.stage === 'closed') ?? [];
  const open = q.data?.filter((a) => a.stage !== 'closed') ?? [];
  const hasDemo = q.data?.some((a) => a.source === 'Demo — Dinh Dieu');

  return (
    <>
      <PageHeader eyebrow="Apply" title="Applications" subtitle="You apply yourself. We keep the exact CV you sent, the timeline and the next follow‑up." actions={<ButtonLink to="/jobs" variant="primary">+ Track application</ButtonLink>} />
      {(sample.data || hasDemo) && <Notice tone="demo" className="mb-4">Fictional application tracker for <b>Dinh Dieu</b>: {sample.data?.total ?? 10} demo applications across every stage, with interview rounds, follow-up reminders and sample outcomes. Your profile and CVs are kept as they are. Existing applications are preserved.</Notice>}
      {sample.error && <Notice tone="warn" className="mb-4">{(sample.error as Error).message}</Notice>}
      {change.error && <p className="mb-3 text-body-sm text-vermillion">{(change.error as Error).message}</p>}
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} retry={q.refetch} />}
      {q.data && (
        <div className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3.5">
          <StatTile label="Tracked" value={q.data.length} />
          <StatTile label="Response rate" value={an.data?.responseRate != null ? `${an.data.responseRate}%` : '—'} />
          <StatTile label="Median days to reply" value={an.data?.medianDaysToResponse != null ? Math.round(an.data.medianDaysToResponse) : '—'} />
          <StatTile tone="accent" label="Needs a follow‑up" value={q.data.filter(needsFollowUp).length} />
        </div>
      )}
      {q.data?.length === 0 && (
        <EmptyState icon={<BookOpenCheck className="size-5" />} title="Nothing tracked yet" action={<div className="flex flex-wrap justify-center gap-2"><ButtonLink to="/jobs" variant="ghost">Browse jobs</ButtonLink><Button variant="outline" icon={<FlaskConical className="size-4" />} loading={sample.isPending} onClick={() => sample.mutate(undefined)}>Load demo tracker — Dinh Dieu</Button></div>}>Save a job from its detail page to start tracking.</EmptyState>
      )}
      {q.data && q.data.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="View" className="inline-flex rounded-[12px] bg-surface-2 p-1">
            {([['board', 'Board', Columns3], ['table', 'Table', Table]] as const).map(([v, l, Icon]) => (
              <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={cx('inline-flex h-[38px] cursor-pointer items-center gap-2 rounded-[9px] px-3.5 text-body-sm font-semibold', view === v ? 'bg-surface text-ink' : 'text-muted hover:text-ink')}><Icon className="size-4" />{l}</button>
            ))}
          </div>
          <span className="text-[13px] text-muted">{open.length} application{open.length === 1 ? '' : 's'} · move a card to the next stage when something happens</span>
        </div>
      )}
      {q.data && q.data.length > 0 && view === 'table' && (
        <div className="card overflow-x-auto rounded-[20px]">
          <table className="w-full min-w-[860px] border-collapse text-body-sm">
            <thead>
              <tr className="text-left text-[13px] text-muted">
                <th scope="col" className="border-b border-line px-[18px] py-3.5 font-semibold">Role</th>
                <th scope="col" className="border-b border-line px-3 py-3.5 font-semibold">Stage</th>
                <th scope="col" className="border-b border-line px-3 py-3.5 font-semibold">Last update</th>
                <th scope="col" className="border-b border-line px-3 py-3.5 font-semibold">CV sent</th>
                <th scope="col" className="border-b border-line px-3 py-3.5 font-semibold">Next step</th>
                <th scope="col" className="border-b border-line px-[18px] py-3.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {COLUMNS.flatMap((col) => q.data!.filter((a) => (col.stages as readonly string[]).includes(a.stage)).map((a) => {
                const warn = needsFollowUp(a);
                return (
                  <tr key={a.id} className={cx(warn && 'bg-accent-soft')}>
                    <td className="border-b border-line px-[18px] py-3.5"><span className="flex flex-col gap-0.5"><Link to={`/applications/${a.id}`} className="font-bold hover:text-primary-ink">{a.jobSnapshot.title}</Link><span className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted">{a.jobSnapshot.company}{a.jobSnapshot.isDemo && <DemoBadge />}</span></span></td>
                    <td className="border-b border-line px-3 py-3.5"><span className="inline-flex items-center gap-2 rounded-full bg-surface-2 px-2.5 py-1 text-[13px] font-semibold whitespace-nowrap"><span className={cx('size-2 rounded-full', col.dot)} />{col.title === 'Interviewing' ? label(a.stage) : col.title}</span></td>
                    <td className="border-b border-line px-3 py-3.5 whitespace-nowrap text-muted">{when(a)}</td>
                    <td className="border-b border-line px-3 py-3.5 text-muted">{a.resumeLabel ?? '—'}</td>
                    <td className={cx('border-b border-line px-3 py-3.5', warn ? 'font-bold text-accent-ink' : 'text-muted')}>{a.nextAction?.title ?? '—'}</td>
                    <td className="border-b border-line px-[18px] py-2.5 text-right whitespace-nowrap">
                      {col.move
                        ? <button onClick={() => change.mutate({ id: a.id, stage: col.move!.stage })} className={moveBtn}>{col.move.label} →</button>
                        : <button onClick={() => setClosing({ id: a.id })} className={moveBtn}>Close…</button>}
                    </td>
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
      )}
      {q.data && q.data.length > 0 && view === 'board' && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] items-start gap-3.5">
          {COLUMNS.map((col) => {
            const items = q.data!.filter((a) => (col.stages as readonly string[]).includes(a.stage));
            return (
              <section key={col.title} aria-label={col.title} onDragOver={(e) => e.preventDefault()} onDrop={() => drop(col.stages[col.stages.length - 1])} className={cx('flex min-h-[420px] flex-col gap-2.5 rounded-[20px] bg-surface-2 p-3.5', dragging != null && 'outline-2 outline-dashed outline-primary/30')}>
                <div className="flex items-center gap-2 px-1.5 py-1">
                  <span className={cx('size-2.5 rounded-full', col.dot)} />
                  <span className="font-bold">{col.title}</span>
                  <span className="ml-auto text-[13px] font-bold text-muted">{items.length}</span>
                </div>
                {items.map((a) => {
                  const warn = needsFollowUp(a);
                  return (
                    <article key={a.id} draggable onDragStart={() => setDragging(a.id)} onDragEnd={() => setDragging(null)} className={cx('flex cursor-grab flex-col gap-2 rounded-[16px] border bg-surface p-3.5 active:cursor-grabbing', warn ? 'border-marigold' : 'border-line')}>
                      <Link to={`/applications/${a.id}`} className="font-bold hover:text-primary-ink">{a.jobSnapshot.title}</Link>
                      <span className="text-[13px] text-muted">{a.jobSnapshot.company} · {when(a)}</span>
                      {(a.jobSnapshot.isDemo || a.roundCount > 0) && <div className="flex flex-wrap gap-1">{a.jobSnapshot.isDemo && <DemoBadge />}{a.roundCount > 0 && <Pill>{a.roundCount} round(s)</Pill>}</div>}
                      {a.nextAction && <span className={cx('rounded-[10px] px-2.5 py-2 text-[13px] leading-[1.4] font-semibold', warn ? 'bg-accent-soft text-accent-ink' : 'bg-canvas text-muted')}>{a.nextAction.title}</span>}
                      <div className="mt-0.5 flex items-center gap-2">
                        <span className="truncate text-caption text-muted">{a.resumeLabel ?? 'No CV attached'}</span>
                        {col.move
                          ? <button onClick={() => change.mutate({ id: a.id, stage: col.move!.stage })} className={moveBtn}>{col.move.label} →</button>
                          : <button onClick={() => setClosing({ id: a.id })} className={moveBtn}>Close…</button>}
                      </div>
                    </article>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}
      {closed.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 font-display text-[19px] font-bold">Closed</h2>
          <div className="card divide-y divide-line">
            {closed.map((a) => (
              <Link key={a.id} to={`/applications/${a.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-surface-2">
                <span className="flex-1 font-semibold">{a.jobSnapshot.title} <span className="font-normal text-muted">· {a.jobSnapshot.company}</span></span>
                {a.outcome && <Pill tone={a.outcome === 'accepted' ? 'green' : 'red'}>{label(a.outcome)}</Pill>}
                <span className="text-caption text-muted">{fmtDate(a.updatedAt)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {q.data && q.data.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Button variant="text" onClick={() => setShowStats(!showStats)} aria-expanded={showStats}>{showStats ? 'Hide' : 'Show'} funnel & sources</Button>
          <Button variant="text" icon={<FlaskConical className="size-4" />} loading={sample.isPending} onClick={() => sample.mutate(undefined)}>Load demo tracker — Dinh Dieu</Button>
        </div>
      )}
      {showStats && <div className="mt-4"><AnalyticsView /></div>}
      <CloseModal target={closing} onClose={() => setClosing(null)} />
    </>
  );
}

function AnalyticsView() {
  const q = useQuery({ queryKey: ['applications', 'analytics'], queryFn: () => api.get<Analytics>('/applications/analytics') });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const a = q.data!;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Card><Stat label="Tracked" value={a.total} hint={a.demoJobs ? `${a.demoJobs} on demo jobs` : undefined} /></Card>
        <Card><Stat label="Response rate" value={a.responseRate != null ? `${a.responseRate}%` : '—'} hint="reached screening or later" /></Card>
        <Card><Stat label="Median days to response" value={a.medianDaysToResponse != null ? a.medianDaysToResponse.toFixed(1) : '—'} /></Card>
        <Card><Stat label="Offers" value={a.funnel.find((f) => f.stage === 'offer')?.count ?? 0} /></Card>
      </div>
      <Card>
        <div className="mb-2 text-body-sm font-medium">Funnel</div>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={a.funnel.map((f) => ({ name: label(f.stage), value: f.count }))} margin={{ left: -16 }}>
            <CartesianGrid vertical={false} stroke="var(--cp-line)" />
            <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--cp-muted)' }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--cp-muted)' }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={{ background: 'var(--cp-surface)', border: '1px solid var(--cp-line)', borderRadius: 8, fontSize: 12 }} cursor={{ fill: 'rgba(0,117,222,0.06)' }} />
            <Bar dataKey="value" name="Applications" fill="var(--cp-primary)" radius={[4, 4, 0, 0]} maxBarSize={40} />
          </BarChart>
        </ResponsiveContainer>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card><div className="mb-2 text-body-sm font-medium">Outcomes</div><div className="flex flex-wrap gap-2">{a.byOutcome.map((o) => <Pill key={o.outcome}>{label(o.outcome)}: {o.count}</Pill>)}</div></Card>
        <Card><div className="mb-2 text-body-sm font-medium">By source</div><div className="flex flex-wrap gap-2">{a.bySource.map((o) => <Pill key={o.source}>{o.source}: {o.count}</Pill>)}</div></Card>
      </div>
    </div>
  );
}
