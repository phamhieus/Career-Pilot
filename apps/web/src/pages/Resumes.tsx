import { useQuery } from '@tanstack/react-query';
import { Briefcase, Copy, Download, Plus, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { Button, cx, DemoBadge, ErrorState, Field, fmtDate, Loading, PageHeader, Select } from '../components/ui';
import { api, download } from '../lib/api';
import { useAction } from '../lib/hooks';
import type { JobListItem } from '../lib/types';

interface ResumeRow { id: number; title: string; kind: string; language: string; template: string; updatedAt: string; versionNo: number | null; evidenceCoverage: number | null; jdRelevance: number | null; job: { id: number; title: string; company: string; isDemo: boolean } | null }

const KIND = {
  master: { label: 'General', cls: 'bg-success-soft text-success' },
  tailored: { label: 'Tailored to a job', cls: 'bg-primary-soft text-primary-ink' },
} as const;
const FILTERS = [['all', 'All'], ['master', 'General'], ['tailored', 'Tailored']] as const;
const chip = (on: boolean) => cx('h-10 cursor-pointer rounded-full border px-3.5 text-body-sm font-semibold', on ? 'border-primary bg-primary-soft text-primary-ink' : 'border-line bg-surface text-ink');
const iconBtn = 'inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-line bg-surface text-ink hover:border-primary/50';
const createLink = 'flex min-h-10 items-center gap-2.5 rounded-[10px] border border-line bg-surface px-3 text-[13px] font-semibold hover:border-primary/50';

export default function Resumes() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const list = useQuery({ queryKey: ['resumes'], queryFn: () => api.get<ResumeRow[]>('/resumes') });
  const jobs = useQuery({ queryKey: ['jobs', 'for-cv'], queryFn: () => api.get<{ items: JobListItem[] }>('/jobs?limit=100') });
  const [f, setF] = useState({ kind: params.get('jobId') || params.get('kind') === 'tailored' ? 'tailored' : 'master', jobId: params.get('jobId') ?? '', language: 'en', template: 'classic' });
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all');
  const createRef = useRef<HTMLDivElement>(null);
  const sorted = [...(list.data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const latest = sorted[0];
  const duplicate = useAction((id: number) => api.post<{ resume: { id: number } }>(`/resumes/${id}/duplicate`), [['resumes']], (r) => navigate(`/resume/${r.resume.id}?all=1`));
  const create = useAction(() => api.post<{ resume: { id: number } }>('/resumes', { kind: f.kind, jobId: f.jobId ? Number(f.jobId) : undefined, language: f.language, template: f.template }), [['resumes']], (r) => navigate(`/resume/${r.resume.id}`));

  // The nav item opens your latest CV in the builder; this list is reached via "Your CVs" in the editor (?all=1).
  if (latest && !params.has('all') && !params.has('jobId')) return <Navigate to={`/resume/${latest.id}`} replace />;

  const shown = sorted.filter((r) => filter === 'all' || r.kind === filter);
  const toCreate = () => { createRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); createRef.current?.querySelector('select')?.focus({ preventScroll: true }); };

  return (
    <>
      <PageHeader eyebrow="Apply" title="Your CVs" subtitle="Keep one general CV and tailor a copy for each job. Every version you send is kept with its application."
        actions={<Button variant="primary" icon={<Plus className="size-[18px]" />} onClick={toCreate}>New CV</Button>} />
      {list.isLoading && <Loading />}
      {list.error && <ErrorState error={list.error} retry={list.refetch} />}
      {list.data && list.data.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Filter CVs" className="flex flex-wrap gap-1.5">
            {FILTERS.map(([k, l]) => <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={chip(filter === k)}>{l} · {k === 'all' ? sorted.length : sorted.filter((r) => r.kind === k).length}</button>)}
          </div>
          <span className="text-[13px] text-muted">Sorted by last edited</span>
        </div>
      )}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] items-start gap-4">
        {shown.map((r) => {
          const kind = KIND[r.kind as keyof typeof KIND] ?? KIND.master;
          return (
            <article key={r.id} className="card flex flex-col gap-2 rounded-[20px] px-4 pt-3.5 pb-4">
              <div className="flex flex-wrap gap-1.5"><span className={cx('rounded-full px-[9px] py-[3px] text-caption font-bold', kind.cls)}>{kind.label}</span>{r.job?.isDemo && <DemoBadge />}</div>
              <Link to={`/resume/${r.id}`} className="font-display text-[17px] font-bold hover:text-primary-ink">{r.title}</Link>
              <div className="flex items-center gap-2.5">
                <span className={cx('inline-flex size-[30px] shrink-0 items-center justify-center rounded-[9px] font-display text-[13px] font-extrabold', r.job ? 'bg-primary-soft text-primary-ink' : 'bg-surface-2 text-muted')}>{r.job ? r.job.company.slice(0, 1).toUpperCase() : '—'}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body-sm font-bold">{r.job ? r.job.title : 'Master CV'}</span>
                  <span className="truncate text-[13px] text-muted">{r.job ? r.job.company : 'From your confirmed profile'}</span>
                </span>
              </div>
              <span className="text-caption leading-normal text-muted">v{r.versionNo ?? 1} · edited {fmtDate(r.updatedAt)} · {r.language.toUpperCase()} · <span className="font-semibold text-ink">Evidence {r.evidenceCoverage ?? '—'}%</span>{r.jdRelevance != null && <> · JD relevance {r.jdRelevance}%</>}</span>
              <div className="mt-auto flex gap-1.5 pt-0.5">
                <Link to={`/resume/${r.id}`} className="inline-flex h-10 flex-1 items-center justify-center rounded-[10px] border border-line text-body-sm font-semibold hover:border-primary/50">Edit</Link>
                <button aria-label={`Duplicate ${r.title}`} title="Duplicate" disabled={duplicate.isPending} onClick={() => duplicate.mutate(r.id)} className={iconBtn}><Copy className="size-4" /></button>
                <button aria-label={`Download ${r.title} as PDF`} title="Download PDF" onClick={() => download(`/resumes/${r.id}/export?format=pdf`, `${r.title} v${r.versionNo ?? 1}.pdf`)} className={iconBtn}><Download className="size-4" /></button>
              </div>
            </article>
          );
        })}

        <div ref={createRef} className="flex flex-col gap-3 rounded-[20px] border-2 border-dashed border-line px-4 pt-3.5 pb-4">
          <span className="font-display text-body font-bold">{list.data?.length === 0 ? 'Create your first CV' : 'Create a CV'}</span>
          {list.data?.length === 0 && <p className="text-body-sm text-muted">Create a master CV first, then tailor it for specific jobs.</p>}
          <Field label="Type"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="master">Master CV</option><option value="tailored">Tailored for a job</option></Select></Field>
          {f.kind === 'tailored' && <Field label="Job"><Select value={f.jobId} onChange={(e) => setF({ ...f, jobId: e.target.value })}><option value="">—</option>{jobs.data?.items.map((j) => <option key={j.id} value={j.id}>{j.title} — {j.company}{j.isDemo ? ' (demo)' : ''}</option>)}</Select></Field>}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-2.5">
            <Field label="Language"><Select value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })}><option value="en">English</option><option value="vi">Tiếng Việt</option></Select></Field>
            <Field label="Template"><Select value={f.template} onChange={(e) => setF({ ...f, template: e.target.value })}><option value="classic">Classic</option><option value="compact">Compact</option><option value="modern">Modern</option></Select></Field>
          </div>
          {create.error && <p className="text-body-sm text-vermillion">{(create.error as Error).message}</p>}
          <Button variant="primary" loading={create.isPending} disabled={f.kind === 'tailored' && !f.jobId} onClick={() => create.mutate(undefined)}>Generate from my evidence</Button>
          <p className="text-caption text-muted">Only confirmed profile entries are used. Nothing is invented: claims the AI adds without evidence are flagged for you.</p>
          <div className="flex flex-col gap-1.5">
            <Link to="/profile?tab=experience&import=1" className={createLink}><Upload className="size-4" />Import an existing CV</Link>
            <Link to="/jobs" className={createLink}><Briefcase className="size-4" />Tailor for a saved job</Link>
          </div>
        </div>
      </div>
    </>
  );
}
