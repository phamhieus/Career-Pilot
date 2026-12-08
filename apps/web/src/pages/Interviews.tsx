import { useQuery } from '@tanstack/react-query';
import { Briefcase, Compass, MessagesSquare, ShieldCheck, Target, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { ButtonLink, EmptyState, ErrorState, fmtDate, label, Loading, PageHeader, Pill } from '../components/ui';
import { api } from '../lib/api';

interface Session { id: number; mode: string; roundType: string; status: string; seniority: string; roleName: string | null; score: number | null; createdAt: string; answerMode: string; language: string }
const MODES: Record<string, string> = { discovery: 'Career discovery', skill_verification: 'Skill verification', job_specific: 'Job-specific', focused: 'Focused practice' };
const MODE_INFO: Record<string, { hint: string; icon: LucideIcon }> = {
  discovery: { hint: 'Find out what fits you', icon: Compass },
  skill_verification: { hint: 'Probe unverified skills', icon: ShieldCheck },
  job_specific: { hint: 'Rehearse for a saved job', icon: Briefcase },
  focused: { hint: 'Practice with per-answer feedback', icon: Target },
};
const scoreTone = (v: number) => (v >= 80 ? 'bg-success-soft text-success' : v >= 60 ? 'bg-primary-soft text-primary-ink' : 'bg-accent-soft text-accent-ink');

export default function Interviews() {
  const q = useQuery({ queryKey: ['interviews'], queryFn: () => api.get<Session[]>('/interviews') });
  return (
    <>
      <PageHeader eyebrow="Grow" title="AI mock interviews" subtitle="Each session starts from a blueprint built from your profile, evidence and (optionally) a target job. One question at a time, adaptive follow-ups, a full report at the end." actions={<ButtonLink to="/interviews/new" variant="primary">New interview</ButtonLink>} />
      <div className="mb-8 grid gap-3 md:grid-cols-4">
        {Object.entries(MODES).map(([k, v]) => {
          const { hint, icon: Icon } = MODE_INFO[k];
          return (
            <Link key={k} to={`/interviews/new?mode=${k}`} className="card flex flex-col gap-3 p-[18px] transition-colors duration-200 hover:border-primary/40">
              <span className="flex size-10 items-center justify-center rounded-[12px] bg-primary-soft text-primary-ink"><Icon className="size-5" /></span>
              <span><span className="block font-semibold">{v}</span><span className="text-body-sm text-muted">{hint}</span></span>
            </Link>
          );
        })}
      </div>
      {!!q.data?.length && <h2 className="mb-3 font-display text-heading-sm font-extrabold">Your sessions</h2>}
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} retry={q.refetch} />}
      {q.data?.length === 0 && <EmptyState icon={<MessagesSquare className="size-5" />} title="No sessions yet">Start with a discovery interview if you are still deciding on a direction.</EmptyState>}
      <div className="flex flex-col gap-3">
        {q.data?.map((s) => {
          const Icon = MODE_INFO[s.mode]?.icon ?? MessagesSquare;
          return (
            <Link key={s.id} to={`/interviews/${s.id}`} className="card flex flex-wrap items-center gap-4 p-5 transition-colors duration-200 hover:border-primary/40">
              <span className="flex size-11 items-center justify-center rounded-[12px] bg-surface-2 text-ink-2"><Icon className="size-5" /></span>
              <div className="min-w-0 flex-1"><div className="font-semibold">{MODES[s.mode]}{s.roleName && ` · ${s.roleName}`}</div><div className="text-caption text-muted">{label(s.roundType)} round · {s.seniority} · {s.language.toUpperCase()} · {s.answerMode} · {fmtDate(s.createdAt)}</div></div>
              <Pill tone={s.status === 'completed' ? 'green' : s.status === 'in_progress' ? 'yellow' : s.status === 'abandoned' ? 'red' : 'neutral'}>{label(s.status)}</Pill>
              {s.score != null && <span className={`inline-flex min-w-12 justify-center rounded-[12px] px-2.5 py-1 font-display text-[20px] font-extrabold ${scoreTone(s.score)}`} aria-label={`Score ${Math.round(s.score)}`}>{Math.round(s.score)}</span>}
              <span className="text-body-sm font-semibold text-primary">Open →</span>
            </Link>
          );
        })}
      </div>
    </>
  );
}
