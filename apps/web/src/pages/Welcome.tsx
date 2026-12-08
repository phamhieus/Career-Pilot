import { ArrowRight, ChevronDown, Mic } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useOnboarding, type OnboardingStep } from '../components/Guide';
import { Button, cx, ErrorState, Loading, PageHeader } from '../components/ui';
import { api } from '../lib/api';
import { useAction, useMe } from '../lib/hooks';

const PHASE_WHY = [
  'Everything else is computed from this, so it comes first.',
  'See which tech roles fit you today and which could with some learning.',
  'A real posting makes your plan concrete.',
  'Close the gaps that matter most, then prove it.',
  'Send a tailored CV and keep every application in one place.',
];

/** Rough minutes per step, shown on steps not reached yet and summed for "setup left" (UI guidance, not tracked data). */
const STEP_MINUTES: Record<string, number> = {
  profile: 3, discovery: 10, roles: 5, matching: 4, roadmap: 5, job: 5, jobMatch: 2,
  plan: 2, practice: 30, progress: 5, mockInterview: 15, tailoredCv: 10, exportCv: 2, tracker: 2, track: 1,
};
const fmtMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

/** Small marigold progress ring from the side card. */
function Ring({ value, total }: { value: number; total: number }) {
  const c = 2 * Math.PI * 26;
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label={`${value} of ${total} steps done`} className="shrink-0">
      <circle cx="32" cy="32" r="26" fill="none" stroke="var(--cp-surface-2)" strokeWidth="8" />
      <circle cx="32" cy="32" r="26" fill="none" stroke="var(--cp-marigold)" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(c * value) / Math.max(1, total)} ${c}`} transform="rotate(-90 32 32)" />
    </svg>
  );
}

export default function Welcome() {
  const me = useMe();
  const q = useOnboarding();
  const [picked, setPicked] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const sample = useAction(() => api.post('/profile/sample'), [['profile'], ['onboarding'], ['dashboard'], ['matching']]);
  if (q.isLoading) return <Loading rows={5} />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} />;
  const d = q.data!;
  const name = me.data?.displayName.split(' ')[0];
  const current = d.steps.find((s) => s.n === d.current) ?? null;
  const currentPhase = Math.max(0, d.phases.findIndex((p) => p.key === current?.phase));
  const sel = picked ?? currentPhase;
  const phase = d.phases[sel];
  const steps = d.steps.filter((s) => s.phase === phase?.key);
  const left = d.total - d.completed;
  const minutesLeft = d.steps.filter((s) => !s.done).reduce((sum, s) => sum + (STEP_MINUTES[s.key] ?? 0), 0);
  const fresh = d.completed === 0; // just signed up: the "WelcomeNew" variant of the guide

  return (
    <>
      <PageHeader
        eyebrow={fresh ? 'Welcome to CareerPilot' : 'Getting started'}
        title={`Hi${name ? ` ${name}` : ''}, here’s your path into tech`}
        subtitle={fresh
          ? `${d.total} small steps in ${d.phases.length} phases. Start with your profile, because matches, plans and interviews are all computed from it. Steps tick themselves off when you finish them.`
          : `${d.total} small steps in ${d.phases.length} phases. Each page shows what to do there, and steps tick themselves off when you finish them.`}
      />

      <div role="tablist" aria-label="Phases" className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-2.5">
        {d.phases.map((p, i) => {
          const ps = d.steps.filter((s) => s.phase === p.key);
          const done = ps.filter((s) => s.done).length;
          const all = done === ps.length;
          const on = i === sel;
          return (
            <button key={p.key} role="tab" aria-selected={on} onClick={() => setPicked(i)} className={cx('flex cursor-pointer flex-col gap-2.5 rounded-[18px] border-2 p-4 text-left text-[15px]', on ? 'border-primary bg-primary-soft' : 'border-line bg-surface')}>
              <span className="flex items-center gap-2.5">
                <span className={cx('inline-flex size-[30px] items-center justify-center rounded-[10px] text-body-sm font-extrabold', all ? 'bg-success-soft text-success' : on ? 'bg-primary text-white' : 'bg-surface-2 text-muted')}>{all ? '✓' : i + 1}</span>
                <span className="text-caption font-bold text-muted">{done}/{ps.length}</span>
              </span>
              <span className="font-display text-body font-bold">{p.label}</span>
              <span className="block h-[5px] rounded-full bg-surface-2"><span className={cx('block h-[5px] rounded-full', all ? 'bg-success' : 'bg-marigold')} style={{ width: `${(done / Math.max(1, ps.length)) * 100}%` }} /></span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <section aria-label="Steps" className="card flex min-w-0 flex-[999_1_480px] flex-col gap-3 rounded-[24px] p-6">
          <div className="mb-1 flex flex-col gap-1">
            <h2 className="font-display text-[21px] font-bold">{phase?.label}</h2>
            <span className="text-muted">{PHASE_WHY[sel]}</span>
          </div>
          {steps.map((s) => <StepRow key={s.key} s={s} current={s.n === d.current} open={open === s.n} onToggle={() => setOpen(open === s.n ? null : s.n)} />)}
        </section>

        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
          <section className="flex flex-col gap-2.5 rounded-[24px] bg-accent-soft p-[22px]">
            <span className="font-display text-[18px] font-bold text-accent-ink">Just looking around?</span>
            <span className="leading-normal">Load a sample profile to see every screen filled in. You can replace it anytime from your profile.</span>
            <Button variant="outline" loading={sample.isPending} onClick={() => sample.mutate(undefined)} className="self-start border-accent-ink bg-transparent font-bold text-accent-ink">Load sample profile</Button>
            {sample.isSuccess && <span className="text-body-sm font-semibold text-success">Sample loaded — step 1 is done.</span>}
          </section>
          <section className="card flex flex-col gap-2.5 rounded-[24px] p-[22px]">
            <span className="inline-flex items-center gap-2.5 font-display text-[18px] font-bold">
              <span className="inline-flex size-9 items-center justify-center rounded-[10px] bg-primary-soft text-primary-ink"><Mic className="size-[18px]" /></span>
              Rather talk than type?
            </span>
            <span className="leading-normal text-muted">Every long text field has a mic button. Describe your experience out loud and we turn it into tidy text.</span>
          </section>
          <section className="card flex items-center gap-4 rounded-[24px] p-[22px]">
            <Ring value={d.completed} total={d.total} />
            <span className="flex flex-col gap-0.5"><span className="text-[17px] font-bold">{d.completed} of {d.total} done</span><span className="text-[13px] text-muted">{!left ? 'Setup complete' : minutesLeft ? (fresh ? `About ${fmtMinutes(minutesLeft)} of setup, at your own pace` : `About ${fmtMinutes(minutesLeft)} of setup left`) : `${left} step${left === 1 ? '' : 's'} of setup left`}</span></span>
          </section>
        </div>
      </div>
    </>
  );
}

function StepRow({ s, current, open, onToggle }: { s: OnboardingStep; current: boolean; open: boolean; onToggle: () => void }) {
  return (
    <div className={cx('rounded-[16px] border', current ? 'border-primary bg-primary-soft' : s.done ? 'border-line bg-canvas' : 'border-line bg-surface')}>
      <div className="flex items-center gap-3.5 p-3.5">
        <span className={cx('inline-flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-[13px] font-extrabold', s.done ? 'border-success-soft bg-success-soft text-success' : current ? 'border-primary bg-primary text-white' : 'border-line text-muted')}>{s.done ? '✓' : s.n}</span>
        <button onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 text-left">
          <span className="inline-flex items-center gap-1.5 font-semibold">{s.title}<ChevronDown className={cx('size-4 text-muted transition-transform', !open && '-rotate-90')} /></span>
          <span className="text-[13px] text-muted">{s.description}</span>
        </button>
        {current && <Link to={s.href} className="inline-flex h-11 shrink-0 items-center rounded-[12px] bg-primary px-[18px] font-bold text-white hover:brightness-110">Do it now</Link>}
        {s.done && <span className="shrink-0 text-[13px] font-bold text-success">Done</span>}
        {!current && !s.done && (STEP_MINUTES[s.key]
          ? <span className="shrink-0 text-[13px] text-muted">{fmtMinutes(STEP_MINUTES[s.key]!)}</span>
          : <Link to={s.href} className="shrink-0 text-[13px] font-semibold text-muted hover:text-ink">Open</Link>)}
      </div>
      {open && (
        <div className="border-t border-line px-3.5 pt-3 pb-4 pl-[60px] text-body-sm">
          <p className="mb-2 text-muted">{s.why}</p>
          <ol className="mb-3 flex list-decimal flex-col gap-1 pl-4">{s.howTo.map((h) => <li key={h}>{h}</li>)}</ol>
          <Link to={s.href} className="inline-flex items-center gap-1 font-semibold text-primary-ink">{s.done ? 'Open again' : s.cta}<ArrowRight className="size-4" /></Link>
        </div>
      )}
    </div>
  );
}
