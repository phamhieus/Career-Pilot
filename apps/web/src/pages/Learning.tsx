import { useQuery } from '@tanstack/react-query';
import { ArrowRight, GraduationCap, Map as MapIcon, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { Button, Card, cx, EmptyState, ErrorState, Field, fmtDate, Input, Loading, PageHeader, Select } from '../components/ui';
import { api } from '../lib/api';
import { useAction, useMeta } from '../lib/hooks';
import type { ProfileResponse } from '../lib/types';
import { formatFromStyle, LearningFormatPicker, LEARNING_FORMATS, type LearningFormat } from '../components/LearningFormatPicker';
import { isClosed, type PlanDetail } from '../components/learningPlanModel';

interface PlanRow { plan: { id: number; title: string; status: string; learningFormat?: LearningFormat; weeklyHours: number; startDate: string; deadline: string | null; projectedEndDate: string; totalHours: number; feasible: boolean; createdAt: string }; roleName: string; roleSlug: string }

const STATUS: Record<string, { label: string; cls: string; cta: string }> = {
  active: { label: 'In progress', cls: 'bg-accent-soft text-accent-ink', cta: 'Continue' },
  archived: { label: 'Archived', cls: 'bg-surface-2 text-muted', cta: 'Review' },
  completed: { label: 'Completed', cls: 'bg-success-soft text-success', cta: 'Review' },
};

export default function Learning() {
  const meta = useMeta();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [pickedFormat, setLearningFormat] = useState<LearningFormat | null>(null);
  const [filter, setFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api.get<ProfileResponse>('/profile') });
  const plans = useQuery({ queryKey: ['learning'], queryFn: () => api.get<PlanRow[]>('/learning') });
  const [form, setForm] = useState<{ roleSlug: string; weeklyHours: string; deadline: string; studyDaysPerWeek: string } | null>(null);
  const p = profile.data?.profile;
  const learningFormat: LearningFormat = pickedFormat ?? formatFromStyle(p?.learningStyle) ?? 'docs';
  const f = form ?? { roleSlug: params.get('role') ?? p?.targetRoleSlugs[0] ?? '', weeklyHours: p?.weeklyLearningHours?.toString() ?? '8', deadline: p?.deadline ?? '', studyDaysPerWeek: String(p?.studyDaysPerWeek ?? 5) };
  const create = useAction(() => api.post<{ id: number }>('/learning', { roleSlug: f.roleSlug, learningFormat, weeklyHours: Number(f.weeklyHours), deadline: f.deadline || null, studyDaysPerWeek: Number(f.studyDaysPerWeek) }), [['learning'], ['dashboard'], ['roadmap']], (r) => navigate(`/learning/${r.id}`));
  const active = plans.data?.find((x) => x.plan.status === 'active');
  const activePlanId = active?.plan.id.toString();
  const activePlan = useQuery({ queryKey: ['learning', activePlanId], enabled: !!activePlanId, queryFn: () => api.get<PlanDetail>(`/learning/${activePlanId}`) });
  // The nav item opens the plan itself; this list + form is reached via "Learning plans" / "Adjust plan" (?new=1) or a role link.
  if (active && !params.has('new') && !params.has('role')) return <Navigate to={`/learning/${active.plan.id}`} replace />;

  const rows = plans.data ?? [];
  const formOpen = showForm || rows.length === 0 || params.has('role');
  const openForm = () => { setShowForm(true); requestAnimationFrame(() => document.getElementById('new-plan')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); };
  const term = search.trim().toLowerCase();
  const visible = rows.filter(({ plan, roleName }) => (filter === 'all' || (filter === 'active' ? plan.status === 'active' : plan.status !== 'active')) && (!term || `${plan.title} ${roleName}`.toLowerCase().includes(term)));
  const counts = { all: rows.length, active: rows.filter((r) => r.plan.status === 'active').length, archived: rows.filter((r) => r.plan.status !== 'active').length };

  // "Continue where you left off" uses the active plan's live progress.
  const ad = activePlan.data;
  const adWeeks = ad ? [...new Set(ad.tasks.map((t) => t.weekIndex))].sort((a, b) => a - b) : [];
  const adCurrent = ad ? ad.tasks.filter((t) => !isClosed(t)).sort((a, b) => a.weekIndex - b.weekIndex)[0] : undefined;
  const adPct = ad ? Math.round((ad.stats.done / Math.max(1, ad.stats.total)) * 100) : 0;

  return (
    <>
      <PageHeader eyebrow="Grow" title="Learning plans" subtitle="Pick a plan to study. Plans are ordered by prerequisites and priority, sized to your weekly hours, and revised when you pass or miss things."
        actions={<Button variant="primary" icon={<Plus className="size-[18px]" />} onClick={openForm}>New plan</Button>} />

      <div className="flex flex-col gap-6">
        {active && (
          <section aria-label="Continue learning" className="flex flex-wrap items-center gap-x-7 gap-y-5 rounded-[24px] bg-hero px-7 py-6 text-hero-ink">
            <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-2.5">
              <span className="text-[13px] font-semibold tracking-[.06em] text-hero-muted uppercase">Continue where you left off</span>
              <span className="font-display text-[22px] font-bold">{active.roleName} · {adWeeks.length ? `${adWeeks.length}‑week plan` : active.plan.title}</span>
              {ad && <span className="text-hero-muted">{adCurrent ? `Week ${adCurrent.weekIndex + 1} of ${adWeeks.length} · next up: ${adCurrent.title}` : 'Every task is done.'} · {ad.stats.done} of {ad.stats.total} tasks</span>}
              <span className="block h-2 overflow-hidden rounded-full bg-hero-track"><span className="block h-2 rounded-full bg-marigold" style={{ width: `${adPct}%` }} /></span>
            </div>
            <Link to={`/learning/${active.plan.id}`} className="inline-flex h-12 items-center gap-2 rounded-[14px] bg-hero-btn px-[22px] text-body font-bold text-hero-btn-ink hover:brightness-[0.97]">Continue plan<ArrowRight className="size-[18px]" /></Link>
          </section>
        )}

        {rows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" aria-label="Filter plans" className="flex flex-wrap gap-1.5">
              {([['all', 'All'], ['active', 'In progress'], ['archived', 'Archived']] as const).map(([v, l]) => (
                <button key={v} role="tab" aria-selected={filter === v} onClick={() => setFilter(v)} className={cx('h-10 cursor-pointer rounded-full border px-3.5 text-body-sm font-semibold', filter === v ? 'border-primary bg-primary-soft text-primary-ink' : 'border-line bg-surface text-ink hover:border-primary/50')}>{l} · {counts[v]}</button>
              ))}
            </div>
            <label className="flex h-11 min-w-0 flex-[0_1_280px] items-center gap-2.5 rounded-[12px] border border-line bg-surface px-3.5 text-muted focus-within:border-primary">
              <Search className="size-[18px] shrink-0" /><span className="sr-only">Search plans</span>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search plans or roles…" className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none" />
            </label>
          </div>
        )}

        {plans.isLoading && <Loading />}
        {plans.error && <ErrorState error={plans.error} retry={plans.refetch} />}
        {rows.length === 0 && plans.isSuccess && <EmptyState icon={<GraduationCap className="size-5" />} title="No plans yet">Choose a target role below. Skills you have already verified are skipped automatically.</EmptyState>}

        {rows.length > 0 && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-4">
            {visible.map(({ plan, roleName }) => {
              const st = STATUS[plan.status] ?? { label: plan.status, cls: 'bg-surface-2 text-muted', cta: 'Open' };
              const fmt = LEARNING_FORMATS.find((x) => x.value === plan.learningFormat);
              const isActive = plan.id === active?.plan.id;
              return (
                <Link key={plan.id} to={`/learning/${plan.id}`} className="flex flex-col gap-3 rounded-[20px] border border-line bg-surface p-5 transition-colors hover:border-primary/40">
                  <span className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft py-1 pr-2.5 pl-2 text-caption font-bold text-primary-ink"><MapIcon className="size-3.5" />Role plan</span>
                    <span className={cx('rounded-full px-2.5 py-1 text-caption font-bold', st.cls)}>{st.label}</span>
                  </span>
                  <span className="flex flex-col gap-1">
                    <span className="font-display text-[17px] font-bold">{plan.title}</span>
                    <span className="text-[13px] text-muted">Generated for {roleName} · {plan.weeklyHours} h a week · {Math.round(plan.totalHours)} h total</span>
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    {fmt && <span className="rounded-full bg-surface-2 px-2 py-[3px] text-caption font-semibold">{fmt.label}</span>}
                    <span className="rounded-full bg-surface-2 px-2 py-[3px] text-caption font-semibold">Ends {fmtDate(plan.projectedEndDate)}</span>
                    {!plan.feasible && <span className="rounded-full bg-rec-soft px-2 py-[3px] text-caption font-bold text-vermillion">deadline at risk</span>}
                  </span>
                  {isActive && ad && (
                    <span className="flex flex-col gap-1.5">
                      <span className="block h-1.5 overflow-hidden rounded-full bg-surface-2"><span className="block h-1.5 rounded-full bg-marigold" style={{ width: `${adPct}%` }} /></span>
                      <span className="text-caption text-muted">{adCurrent ? `Week ${adCurrent.weekIndex + 1} of ${adWeeks.length} · ` : ''}{ad.stats.done} of {ad.stats.total} tasks · {Math.round(ad.stats.doneHours)} of {Math.round(ad.plan.totalHours)} h</span>
                    </span>
                  )}
                  <span className="mt-auto inline-flex items-center gap-1.5 pt-1 text-body-sm font-bold text-primary-ink">{st.cta}<ArrowRight className="size-4" /></span>
                </Link>
              );
            })}
            {!formOpen && (
              <div className="flex flex-col gap-2.5 rounded-[20px] border-2 border-dashed border-line p-5">
                <span className="font-display text-[17px] font-bold">Add a plan</span>
                <span className="text-[13px] leading-normal text-muted">Generate one for a target role. Skills you have already verified are skipped.</span>
                <button onClick={openForm} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[12px] border border-line bg-surface px-3.5 text-left text-body-sm font-semibold hover:border-primary/50"><MapIcon className="size-4" />Generate for a target role</button>
              </div>
            )}
            {visible.length === 0 && <p className="text-body-sm text-muted">No plans match.</p>}
          </div>
        )}

        {formOpen && (
          <Card id="new-plan" className="scroll-mt-6 rounded-[24px]">
            <h2 className="mb-1 font-display text-[19px] font-bold">{active ? 'Change goal / new plan' : 'Create a plan'}</h2>
            {active ? <p className="mb-4 text-caption text-muted">Creating a new plan archives “{active.plan.title}”. Verified skills stay on your profile and are skipped in the new plan.</p>
              : <p className="mb-4 text-caption text-muted">Ordered by prerequisites and priority, sized to your weekly hours, revised when you pass or miss things.</p>}
            <div className="grid gap-6 md:grid-cols-2">
              <div className="flex flex-col gap-4">
                <Field label="Target role"><Select value={f.roleSlug} onChange={(e) => setForm({ ...f, roleSlug: e.target.value })}><option value="">—</option>{meta.data?.roles.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}</Select></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Hours / week"><Input type="number" min={1} max={80} value={f.weeklyHours} onChange={(e) => setForm({ ...f, weeklyHours: e.target.value })} /></Field>
                  <Field label="Study days / week"><Input type="number" min={1} max={7} value={f.studyDaysPerWeek} onChange={(e) => setForm({ ...f, studyDaysPerWeek: e.target.value })} /></Field>
                </div>
                <Field label="Deadline (optional)"><Input type="date" value={f.deadline} onChange={(e) => setForm({ ...f, deadline: e.target.value })} /></Field>
              </div>
              <LearningFormatPicker value={learningFormat} onChange={setLearningFormat} />
            </div>
            {create.error && <p className="mt-4 text-body-sm text-vermillion">{(create.error as Error).message}</p>}
            <Button variant="primary" className="mt-5" disabled={!f.roleSlug} loading={create.isPending} onClick={() => create.mutate(undefined)}>Generate plan</Button>
          </Card>
        )}
      </div>
    </>
  );
}
