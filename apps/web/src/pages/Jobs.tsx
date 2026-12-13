import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Briefcase, ClipboardPaste, Database, RefreshCw, Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ago, AiMetaNote, Button, ButtonLink, cx, EmptyState, ErrorState, Field, fmtDate, Input, label, Loading, Modal, Notice, PageHeader, Select, Textarea } from '../components/ui';
import { api, qs } from '../lib/api';
import { useAction, useMeta } from '../lib/hooks';
import type { JobListItem, JobMatch } from '../lib/types';

interface Source { id: number; key: string; name: string; type: string; isDemo: boolean; lastSyncAt: string | null; lastSyncStatus: string | null; lastSyncMessage: string | null }
const PAGE = 20;
const MARKETS = [['vietnam', 'Vietnam'], ['singapore', 'Singapore'], ['japan', 'Japan'], ['remote', 'Remote OK'], ['global', 'Global']] as const;
const LOGO = ['bg-primary-soft text-primary-ink', 'bg-accent-soft text-accent-ink', 'bg-success-soft text-success', 'bg-surface-2 text-ink'];
const scoreInk = (v: number | null) => (v == null ? 'text-faint' : v >= 80 ? 'text-success' : v >= 70 ? 'text-primary-ink' : 'text-accent-ink');
/** Location and work mode, without repeating "Remote · Remote". */
const place = (...parts: (string | null | undefined)[]) => [...new Map(parts.filter(Boolean).map((x) => [x!.toLowerCase(), label(x)])).values()].join(' · ');
/** Entry motion for the list/detail split (disabled by the reduce-motion preference via index.css). */
const JOB_KEYFRAMES = '@keyframes cp-job-col{from{opacity:0;transform:translateX(-24px)}to{opacity:1;transform:none}}@keyframes cp-job-grid{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}@keyframes cp-job-detail{from{opacity:0;transform:translateX(56px)}to{opacity:1;transform:none}}';
const chip = (on: boolean) => cx('inline-flex h-10 cursor-pointer items-center rounded-full border px-3.5 text-body-sm font-semibold', on ? 'border-primary bg-primary-soft text-primary-ink' : 'border-line bg-surface text-ink');

export default function Jobs() {
  const meta = useMeta();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const role = params.get('role') ?? '';
  const market = params.get('market') ?? '';
  const includeDemo = params.get('demo') !== 'false';
  const page = Number(params.get('page') ?? 0);
  const [importOpen, setImportOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); p.delete('page'); p.delete('job'); setParams(p); };
  const listKey = new URLSearchParams(params); listKey.delete('job');
  const jobs = useQuery({ queryKey: ['jobs', listKey.toString()], queryFn: () => api.get<{ total: number; items: JobListItem[] }>(`/jobs${qs({ q: params.get('q'), role, market, includeDemo, limit: PAGE, offset: page * PAGE, withMatch: true })}`) });
  const sources = useQuery({ queryKey: ['job-sources'], queryFn: () => api.get<Source[]>('/jobs/sources') });
  const lastSync = (sources.data ?? []).map((s) => s.lastSyncAt).filter(Boolean).sort().pop() ?? null;
  const sorted = [...(jobs.data?.items ?? [])].sort((a, b) => (b.matchScore ?? -1) - (a.matchScore ?? -1));
  // Applications already tracked, so cards can show "Saved" and the pane can link to the tracker entry.
  const apps = useQuery({ queryKey: ['applications'], queryFn: () => api.get<{ id: number; jobId: number | null }[]>('/applications') });
  const savedApp = new Map((apps.data ?? []).filter((a) => a.jobId != null).map((a) => [a.jobId!, a.id]));
  // Nothing is open by default: the list is a grid; picking a job narrows it into a column beside the details.
  const selected = Number(params.get('job')) || null;
  const pick = (id: number) => {
    const p = new URLSearchParams(params); p.set('job', String(id)); setParams(p, { replace: true });
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`job-${id}`)?.scrollIntoView({ block: 'nearest' })));
  };
  const close = () => { const p = new URLSearchParams(params); p.delete('job'); setParams(p, { replace: true }); };

  return (
    <>
      <PageHeader eyebrow="Apply" title="Jobs for you" subtitle="From public job boards, with the source and age of each posting. Ranked by how well you match today." actions={<Button variant="outline" icon={<ClipboardPaste className="size-4" />} onClick={() => setImportOpen(true)}>Paste a job description</Button>} />
      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        <form className="flex h-12 flex-[1_1_320px] items-center gap-2.5 rounded-[14px] border border-line bg-surface px-3.5 text-muted focus-within:border-primary" onSubmit={(e) => { e.preventDefault(); set('q', q); }}>
          <Search className="size-[18px] shrink-0" />
          <input aria-label="Search jobs" placeholder="Title or company…" value={q} onChange={(e) => setQ(e.target.value)} className="min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-none placeholder:text-faint" />
        </form>
        <Select aria-label="Role" className="h-10 min-h-10 w-auto rounded-full font-semibold" value={role} onChange={(e) => set('role', e.target.value)}><option value="">All roles</option>{meta.data?.roles.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}</Select>
        {MARKETS.map(([k, l]) => <button key={k} type="button" aria-pressed={market === k} onClick={() => set('market', market === k ? '' : k)} className={chip(market === k)}>{l}</button>)}
        <button type="button" aria-pressed={includeDemo} onClick={() => set('demo', includeDemo ? 'false' : '')} className={chip(includeDemo)}>Demo postings</button>
      </div>
      {jobs.isLoading && <Loading rows={6} />}
      {jobs.error && <ErrorState error={jobs.error} retry={jobs.refetch} />}
      {jobs.data && (
        <div className={cx('flex items-start', selected && 'gap-5')}>
          <style>{JOB_KEYFRAMES}</style>
          <section aria-label="Job list" className={cx('relative min-w-0 flex-col gap-2.5', selected ? 'hidden shrink-0 basis-[380px] overflow-y-auto pr-1.5 lg:sticky lg:top-6 lg:flex lg:max-h-[calc(100vh-48px)] motion-safe:animate-[cp-job-col_.4s_cubic-bezier(.22,.8,.24,1)_both]' : 'flex flex-1 motion-safe:animate-[cp-job-grid_.35s_cubic-bezier(.22,.8,.24,1)_both]')}>
            <span className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted">{jobs.data.total} postings{lastSync && ` · synced ${ago(lastSync)}`} · {selected ? 'tap another job to switch' : 'tap a job to see the full description'}<button onClick={() => setSourcesOpen(!sourcesOpen)} aria-expanded={sourcesOpen} className="cursor-pointer font-semibold text-primary-ink">{sourcesOpen ? 'Hide sources' : 'Manage sources'}</button></span>
            {sourcesOpen && <SourcesPanel />}
            {jobs.data.items.length === 0 && <EmptyState icon={<Briefcase className="size-5" />} title="No postings match" action={<Button variant="ghost" onClick={() => setImportOpen(true)}>Paste a JD</Button>}>Sync a source or paste a job description you found.</EmptyState>}
            <div className={cx('grid gap-2.5', selected ? 'grid-cols-1' : 'grid-cols-[repeat(auto-fill,minmax(min(320px,100%),1fr))]')}>
              {sorted.map((j, i) => {
                const on = selected === j.id;
                return (
                  <button key={j.id} id={`job-${j.id}`} onClick={() => pick(j.id)} aria-pressed={on} className={cx('flex cursor-pointer gap-3.5 rounded-[18px] border-2 p-4 text-left text-[15px] transition-colors duration-300', on ? 'border-primary bg-primary-soft' : 'border-line bg-surface hover:border-primary/40')}>
                    <span className={cx('inline-flex size-12 shrink-0 items-center justify-center rounded-[14px] font-display text-[18px] font-extrabold', LOGO[i % LOGO.length])}>{j.company.slice(0, 1).toUpperCase()}</span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="text-body font-bold">{j.title}</span>
                      <span className="text-body-sm text-muted">{j.company} · {place(j.location ?? j.market, j.workMode) || 'location unknown'}</span>
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        <span className="rounded-full bg-surface-2 px-2 py-[3px] text-caption font-semibold text-muted">{ago(j.postedAt ?? j.lastSeenAt)}</span>
                        <span className="rounded-full bg-surface-2 px-2 py-[3px] text-caption font-semibold text-muted">{j.isDemo ? 'Demo posting' : j.isPrivate ? 'Your import' : `via ${j.originSite ?? j.source ?? 'source'}`}</span>
                        {savedApp.has(j.id) && <span className="rounded-full bg-accent-soft px-2 py-[3px] text-caption font-bold text-accent-ink">Saved</span>}
                        {j.status !== 'active' && <span className="rounded-full bg-rec-soft px-2 py-[3px] text-caption font-bold text-vermillion">{label(j.status)}</span>}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5"><span className={cx('font-display text-[20px] font-extrabold', scoreInk(j.matchScore))}>{j.matchScore != null ? `${j.matchScore}%` : '—'}</span><span className="text-caption text-muted">match</span></span>
                  </button>
                );
              })}
            </div>
            {jobs.data.total > PAGE && (
              <div className="mt-2 flex items-center justify-center gap-3">
                <Button variant="text" disabled={page === 0} onClick={() => { const p = new URLSearchParams(params); p.set('page', String(page - 1)); p.delete('job'); setParams(p); }}>Previous</Button>
                <span className="text-body-sm text-muted">{page * PAGE + 1}–{Math.min(jobs.data.total, (page + 1) * PAGE)} of {jobs.data.total}</span>
                <Button variant="text" disabled={(page + 1) * PAGE >= jobs.data.total} onClick={() => { const p = new URLSearchParams(params); p.set('page', String(page + 1)); p.delete('job'); setParams(p); }}>Next</Button>
              </div>
            )}
          </section>
          {selected && <JobPane key={selected} id={selected} onClose={close} savedAppId={savedApp.get(selected) ?? null} logo={LOGO[Math.max(0, sorted.findIndex((j) => j.id === selected)) % LOGO.length]} />}
        </div>
      )}
      <ImportJob open={importOpen} onClose={() => setImportOpen(false)} />
    </>
  );
}

const REQ_MARK = {
  matched: { mark: '✓', cls: 'bg-success-soft text-success' },
  partial: { mark: '~', cls: 'bg-primary-soft text-primary-ink' },
  gap: { mark: '!', cls: 'bg-accent-soft text-accent-ink' },
  unknown: { mark: '?', cls: 'bg-surface-2 text-muted' },
} as const;

function JobPane({ id, logo, onClose, savedAppId }: { id: number; logo: string; onClose: () => void; savedAppId: number | null }) {
  const navigate = useNavigate();
  const [fullText, setFullText] = useState(false);
  const q = useQuery({ queryKey: ['job', String(id)], queryFn: () => api.get<JobPaneData>(`/jobs/${id}`) });
  const save = useAction(() => api.post<{ id: number }>('/applications', { jobId: id }), [['applications'], ['dashboard'], ['onboarding']]);
  const tailor = useAction(() => api.post<{ resume: { id: number } }>('/resumes', { kind: 'tailored', jobId: id }), [['resumes']], (r) => navigate(`/resume/${r.resume.id}`));
  const pane = 'min-w-0 flex-1 motion-safe:animate-[cp-job-detail_.45s_cubic-bezier(.22,.8,.24,1)_both]';
  if (q.isLoading) return <div className={pane}><Loading rows={4} /></div>;
  if (q.error) return <div className={pane}><ErrorState error={q.error} retry={q.refetch} /></div>;
  const { job, source, role, match, skillNames } = q.data!;
  const salary = job.salaryMin || job.salaryMax ? `${[job.salaryMin, job.salaryMax].filter(Boolean).map((n) => n!.toLocaleString()).join('–')} ${job.salaryCurrency ?? ''}`.trim() : null;
  const about = job.description.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const longAbout = about.length > 900;
  const facts = ([
    ['Level', job.seniority && label(job.seniority)],
    ['Experience', job.minYears != null && `${job.minYears}+ years`],
    ['Work mode', job.workMode && label(job.workMode)],
    ['Location', job.location ?? (job.market && label(job.market))],
    ['Salary', salary ?? 'Not stated'],
    ['Status', job.status !== 'active' && label(job.status)],
  ] as [string, string | false | null][]).filter((f): f is [string, string] => !!f[1]);
  const name = (slug: string) => skillNames[slug] ?? label(slug);
  const sections = ([
    ['Must have', job.requiredSkills.map(name)],
    ['Nice to have', job.preferredSkills.map(name)],
    ['Qualifications', job.qualifications],
  ] as [string, string[]][]).filter(([, items]) => items.length > 0);
  const savedId = save.data?.id ?? savedAppId;

  return (
    <section aria-label="Job details" className={cx('card flex flex-col gap-5 rounded-[24px] p-5 sm:p-7', pane)}>
      <button onClick={onClose} className="-mt-2 -mb-1.5 -ml-2 inline-flex h-10 cursor-pointer items-center gap-2 self-start rounded-[10px] px-3 text-body-sm font-semibold text-muted hover:bg-surface-2 hover:text-ink"><ArrowLeft className="size-4" />All jobs</button>
      <div className="flex flex-wrap items-start gap-4">
        <span className={cx('inline-flex size-[60px] shrink-0 items-center justify-center rounded-[16px] font-display text-[22px] font-extrabold', logo)}>{job.company.slice(0, 1).toUpperCase()}</span>
        <div className="flex min-w-[200px] flex-1 flex-col gap-1">
          <h2 className="font-display text-[26px] leading-tight font-extrabold tracking-[-0.02em]">{job.title}</h2>
          <span className="text-muted">{[job.company, place(job.location ?? job.market, job.workMode), salary].filter(Boolean).join(' · ')}</span>
          <span className="text-[13px] text-muted">Posted {ago(job.postedAt ?? job.firstSeenAt)} on {job.originSite ?? source?.name ?? 'an imported source'}{job.canonicalUrl && <> · <a href={job.canonicalUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary-ink">original posting</a></>}</span>
        </div>
      </div>
      {job.isDemo && <Notice tone="demo">This is a fictional demo posting used to demonstrate the workflow. It is not a real vacancy.</Notice>}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2.5">
        {facts.map(([l, v]) => (
          <div key={l} className="flex flex-col gap-0.5 rounded-[14px] border border-line px-3.5 py-3">
            <span className="text-caption font-semibold text-muted">{l}</span>
            <span className="font-semibold">{v}</span>
          </div>
        ))}
      </div>

      {about && (
        <div className="flex flex-col gap-2">
          <h3 className="text-body font-bold">About the role</h3>
          <p className="leading-[1.6] whitespace-pre-line">{longAbout && !fullText ? `${about.slice(0, 900)}…` : about}</p>
          {longAbout && <button onClick={() => setFullText(!fullText)} aria-expanded={fullText} className="cursor-pointer self-start text-body-sm font-semibold text-primary-ink">{fullText ? 'Show less' : 'Show the full description'}</button>}
        </div>
      )}

      {sections.map(([title, items]) => (
        <div key={title} className="flex flex-col gap-2">
          <h3 className="text-body font-bold">{title}</h3>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 leading-[1.55]">{items.map((it) => <li key={it}>{it}</li>)}</ul>
        </div>
      ))}

      <div className="flex flex-col gap-3 rounded-[18px] bg-canvas p-[18px]">
        <div className="flex items-center justify-between"><span className="font-bold">Your fit for this job</span><span className={cx('font-display text-[22px] font-extrabold', scoreInk(match.score))}>{match.score != null ? `${match.score}%` : 'Unknown'}</span></div>
        <div className="flex flex-col gap-2">
          {match.skills.length === 0 && <span className="text-body-sm text-muted">{match.jdAvailable ? 'No skill requirements were found in this posting.' : 'The source has no description text, so requirements are unknown.'}</span>}
          {match.skills.slice(0, 8).map((s) => {
            const m = REQ_MARK[s.state];
            return (
              <div key={s.slug} className="flex items-center gap-2.5">
                <span className={cx('inline-flex size-[22px] shrink-0 items-center justify-center rounded-full text-caption font-extrabold', m.cls)}>{m.mark}</span>
                <span className="flex-1">{s.name}{s.requirement === 'preferred' && <span className="ml-1.5 text-caption text-muted">preferred</span>}</span>
                <span className="text-[13px] text-muted">{s.state === 'gap' ? 'Gap' : s.statusLabel ?? 'Not on profile'}</span>
              </div>
            );
          })}
        </div>
      </div>
      {(save.error || tailor.error) && <Notice tone="warn">{((save.error || tailor.error) as Error).message}</Notice>}

      <div className="flex flex-wrap gap-2.5">
        <Button variant="primary" className="h-12 rounded-[14px] px-5" loading={tailor.isPending} onClick={() => tailor.mutate(undefined)}>Tailor my CV for this job</Button>
        {savedId
          ? <ButtonLink to={`/applications/${savedId}`} variant="outline" className="h-12 rounded-[14px]">Saved ✓</ButtonLink>
          : <Button variant="outline" className="h-12 rounded-[14px]" loading={save.isPending} onClick={() => save.mutate(undefined)}>Save job</Button>}
        {role && <ButtonLink to={`/learning?role=${role.slug}`} variant="text" className="h-12 px-3 text-primary-ink">Close the gaps →</ButtonLink>}
        <ButtonLink to={`/jobs/${job.id}`} variant="text" className="h-12 px-3">Full details</ButtonLink>
      </div>
    </section>
  );
}
interface JobPaneData {
  job: {
    id: number; title: string; company: string; description: string; location: string | null; market: string | null; workMode: string | null; seniority: string | null; minYears: number | null; status: string;
    requiredSkills: string[]; preferredSkills: string[]; qualifications: string[];
    salaryMin: number | null; salaryMax: number | null; salaryCurrency: string | null; postedAt: string | null; firstSeenAt: string; isDemo: boolean; canonicalUrl: string | null; originSite: string | null;
  };
  source: { name: string } | null;
  role: { slug: string; name: string } | null;
  skillNames: Record<string, string>;
  match: JobMatch;
}

function SourcesPanel() {
  const sources = useQuery({ queryKey: ['job-sources'], queryFn: () => api.get<Source[]>('/jobs/sources') });
  const sync = useAction(({ key, useSnapshot }: { key: string; useSnapshot?: boolean }) => api.post<{ inserted: number; note?: string }>(`/jobs/sources/${key}/sync`, { useSnapshot }), [['job-sources'], ['jobs'], ['market'], ['atlas'], ['matching']]);
  const syncable = (sources.data ?? []).filter((s) => ['cert_trends', 'greenhouse', 'lever'].includes(s.type));
  return (
    <div className="card rounded-[18px] p-4">
      <div className="mb-3 flex items-center gap-2 font-semibold"><Database className="size-4 text-primary" />Sources</div>
      <div className="grid gap-3">
        {syncable.map((s) => (
          <div key={s.key} className="rounded-[12px] border border-line p-3">
            <div className="flex items-center justify-between gap-2">
              <div><div className="text-body-sm font-medium">{s.name}</div><div className="text-caption text-muted">{s.lastSyncAt ? `Last sync ${fmtDate(s.lastSyncAt)} · ${s.lastSyncStatus}` : 'Never synced'}</div></div>
              <Button variant="ghost" icon={<RefreshCw className="size-3.5" />} loading={sync.isPending && sync.variables?.key === s.key && !sync.variables.useSnapshot} onClick={() => sync.mutate({ key: s.key })}>Sync now</Button>
            </div>
            {s.lastSyncMessage && <p className="mt-2 text-caption text-ink-2">{s.lastSyncMessage}</p>}
            {s.type === 'cert_trends' && s.lastSyncStatus === 'error' && <Button variant="text" className="mt-1 px-0" onClick={() => sync.mutate({ key: s.key, useSnapshot: true })}>Import bundled snapshot (2026-10-31) instead</Button>}
          </div>
        ))}
        <div className="rounded-[12px] border border-dashed border-line p-3 text-caption text-muted">Company boards (Greenhouse/Lever public APIs) can be enabled with GREENHOUSE_BOARDS / LEVER_COMPANIES. CareerPilot never scrapes sites that disallow it or bypasses anti-bot measures.</div>
      </div>
      {sync.error && <p className="mt-2 text-body-sm text-vermillion">{(sync.error as Error).message}</p>}
    </div>
  );
}

function ImportJob({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [f, setF] = useState({ text: '', title: '', company: '', url: '', location: '' });
  const run = useAction(() => api.post<{ jobId: number; aiMeta: { mode: string; provider: string } }>('/jobs/import', { text: f.text, title: f.title || undefined, company: f.company || undefined, url: f.url || undefined, location: f.location || undefined }), [['jobs']], (r) => { onClose(); navigate(`/jobs/${r.jobId}`); });
  return (
    <Modal open={open} onClose={onClose} title="Import a job description" wide>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Title (optional)"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Company (optional)"><Input value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></Field>
        <Field label="Original posting URL"><Input type="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
        <Field label="Location"><Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field>
        <Field label="Job description text" className="md:col-span-2"><Textarea rows={10} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} placeholder="Paste the full JD…" /></Field>
      </div>
      <Notice className="mt-3">Imported JDs are private to you. The text is treated as untrusted data: AI extracts facts only, and salary is kept only if written explicitly.</Notice>
      {run.data && <AiMetaNote meta={run.data.aiMeta} />}
      {run.error && <p className="mt-2 text-body-sm text-vermillion">{(run.error as Error).message}</p>}
      <div className="mt-4 flex justify-end"><Button variant="primary" loading={run.isPending} disabled={f.text.trim().length < 80} onClick={() => run.mutate(undefined)}>Analyze & save</Button></div>
    </Modal>
  );
}
