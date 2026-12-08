import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Download, Link2, Lock, LockOpen, Plus, RotateCcw, Sparkles, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { ago, Button, ButtonLink, Card, cx, DemoBadge, ErrorState, fmtDate, Input, Loading, Meter, Notice, PageHeader, Pill, Select, Tabs, Textarea } from '../components/ui';
import { api, download } from '../lib/api';
import { useAction } from '../lib/hooks';
import type { ResumeBullet, ResumeContent, ResumeQuality } from '../lib/types';

interface Detail {
  resume: { id: number; title: string; kind: string; template: string; language: 'en' | 'vi'; jobId: number | null };
  version: { id: number; versionNo: number; content: ResumeContent; quality: ResumeQuality; generatedBy: string | null; note: string };
  versions: { id: number; versionNo: number; note: string; createdBy: string; generatedBy: string | null; createdAt: string }[];
  job: { id: number; title: string; company: string; isDemo: boolean } | null;
  templates: { key: string; name: string; atsNote: string }[];
  evidenceSources: { items: { id: number; kind: string; title: string; organization: string }[]; skills: { id: number; name: string; status: string }[] };
}

const newId = () => `b_${Math.random().toString(36).slice(2, 10)}`;

export default function ResumeEditor() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['resume', id], queryFn: () => api.get<Detail>(`/resumes/${id}`) });
  const [content, setContent] = useState<ResumeContent | null>(null);
  const [template, setTemplate] = useState('classic');
  const [language, setLanguage] = useState<'en' | 'vi'>('en');
  const [note, setNote] = useState('');
  const [tab, setTab] = useState<'quality' | 'versions'>('quality');
  const [linking, setLinking] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(0);
  useEffect(() => {
    if (!q.data) return;
    setContent(structuredClone(q.data.version.content)); setTemplate(q.data.resume.template); setLanguage(q.data.resume.language);
    // Open the first section with a bullet that needs confirmation, so the warning is visible.
    const flagged = q.data.version.content.sections.findIndex((sec) => sec.entries.some((e) => e.bullets.some((b) => b.status === 'needs_confirmation' && !b.userConfirmed)));
    setOpen((o) => (flagged >= 0 ? flagged : o));
  }, [q.data]);
  const inv = [['resume', id], ['resumes']];
  const save = useAction(() => api.post(`/resumes/${id}/versions`, { content, note: note || 'Edited', template, language }), inv, () => setNote(''));
  const regen = useAction(() => api.post(`/resumes/${id}/regenerate`), inv);
  const restore = useAction((vid: number) => api.post(`/resumes/${id}/versions/${vid}/restore`), inv);
  if (q.isLoading || (!content && !q.error)) return <Loading rows={5} />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} />;
  const d = q.data!;
  const c = content!;
  const dirty = JSON.stringify(c) !== JSON.stringify(d.version.content) || template !== d.resume.template || language !== d.resume.language;
  const quality = d.version.quality;

  const update = (fn: (draft: ResumeContent) => void) => setContent((prev) => { const n = structuredClone(prev!); fn(n); return n; });
  const findBullet = (draft: ResumeContent, bid: string) => draft.sections.flatMap((s) => s.entries.flatMap((e) => e.bullets)).find((b) => b.id === bid)!;
  const linkTarget = linking ? c.sections.flatMap((s) => s.entries.flatMap((e) => e.bullets)).find((b) => b.id === linking) : null;

  const savedAgo = d.versions[0] ? ago(d.versions[0].createdAt) : '';
  const missing = quality.jdRelevance.missing.slice(0, 3);
  const secBtn = (i: number) => open === i;

  return (
    <>
      <PageHeader
        eyebrow={<span className="inline-flex flex-wrap items-center gap-2"><Link to="/resume?all=1" className="inline-flex items-center gap-1.5 text-muted hover:text-ink"><ArrowLeft className="size-4" />Your CVs</Link><span aria-hidden className="text-muted">/</span>CV Builder
          {dirty ? <span className="rounded-full bg-accent-soft px-2 py-0.5 text-caption text-accent-ink">Unsaved changes</span> : <span className="rounded-full bg-success-soft px-2 py-0.5 text-caption text-success">v{d.version.versionNo} saved {savedAgo}</span>}
          {d.job?.isDemo && <DemoBadge />}</span>}
        title={d.resume.title}
        actions={<>
          {d.resume.kind === 'tailored'
            ? <Button variant="outline" icon={<Sparkles className="size-[18px]" />} loading={regen.isPending} onClick={() => regen.mutate(undefined)} title="Regenerates unlocked sections from your evidence">Re‑tailor to job</Button>
            : <ButtonLink to="/resume?all=1&kind=tailored" variant="outline" icon={<Sparkles className="size-[18px]" />}>Tailor to job</ButtonLink>}
          <Button variant="text" icon={<Download className="size-[18px]" />} disabled={dirty} title={dirty ? 'Save first' : undefined} onClick={() => download(`/resumes/${id}/export?format=docx&versionId=${d.version.id}`, `${d.resume.title} v${d.version.versionNo}.docx`)}>DOCX</Button>
          <Button variant="primary" icon={<Download className="size-[18px]" />} disabled={dirty} title={dirty ? 'Save first' : undefined} onClick={() => download(`/resumes/${id}/export?format=pdf&versionId=${d.version.id}`, `${d.resume.title} v${d.version.versionNo}.pdf`)}>Export PDF</Button>
        </>} />
      {d.version.generatedBy && <p className="-mt-3 mb-4 text-caption text-muted">Generated by {d.version.generatedBy}.</p>}

      <div className="flex flex-wrap items-start gap-5">
        <section aria-label="Editor" className="flex min-w-0 flex-[1_1_380px] flex-col gap-3.5">
          <div className="card flex flex-col gap-3 rounded-[20px] p-[18px]">
            <span className="font-bold">Template</span>
            <div role="radiogroup" aria-label="Template" className="grid grid-cols-3 gap-2">
              {d.templates.map((t) => {
                const on = template === t.key;
                return (
                  <button key={t.key} role="radio" aria-checked={on} title={t.atsNote} onClick={() => setTemplate(t.key)} className={cx('flex cursor-pointer flex-col gap-2 rounded-[14px] border-2 bg-canvas p-2.5 text-[13px] font-semibold', on ? 'border-primary' : 'border-line')}>
                    <span className={cx('flex h-14 gap-1.5 rounded-[6px] bg-white p-2', t.key === 'modern' ? 'flex-row' : 'flex-col')} aria-hidden>
                      <span className="flex flex-1 flex-col gap-1">
                        <span className="h-1.5 w-3/5 rounded-[2px] bg-[#3451d1]" />
                        {(t.key === 'compact' ? [92, 88, 84, 80, 70] : [90, 80, 70]).map((w) => <span key={w} className={cx('rounded-[2px] bg-[#d9d6d0]', t.key === 'compact' ? 'h-[3px]' : 'h-1')} style={{ width: `${w}%` }} />)}
                      </span>
                      {t.key === 'modern' && <span className="flex w-1/3 flex-col gap-1 border-l border-[#eee] pl-1.5">{[80, 60, 70].map((w) => <span key={w} className="h-1 rounded-[2px] bg-[#d9d6d0]" style={{ width: `${w}%` }} />)}</span>}
                    </span>
                    {t.name}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-muted">Language<Select className="min-h-[42px] rounded-[10px] bg-canvas text-body-sm" value={language} onChange={(e) => setLanguage(e.target.value as 'en' | 'vi')}><option value="en">English</option><option value="vi">Tiếng Việt</option></Select></label>
              <div className="flex flex-col gap-1.5 text-[13px] font-semibold text-muted">Tailored for<span className="flex min-h-[42px] items-center truncate rounded-[10px] border border-line bg-canvas px-3 text-body-sm font-normal text-ink">{d.job ? <Link to={`/jobs/${d.job.id}`} className="truncate hover:text-primary-ink">{d.job.company} · {d.job.title}</Link> : 'General (master CV)'}</span></div>
            </div>
          </div>

          <div className="card flex flex-col rounded-[20px] p-2">
            <SectionRow title="Header" open={secBtn(-2)} onOpen={() => setOpen(secBtn(-2) ? null : -2)}>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Input aria-label="Name" value={c.header.name} onChange={(e) => update((n) => { n.header.name = e.target.value; })} className="bg-surface" />
                <Input aria-label="Headline" value={c.header.headline} onChange={(e) => update((n) => { n.header.headline = e.target.value; })} className="bg-surface" />
                <Input aria-label="Email" value={c.header.email ?? ''} onChange={(e) => update((n) => { n.header.email = e.target.value; })} className="bg-surface" />
                <Input aria-label="Location" value={c.header.location ?? ''} onChange={(e) => update((n) => { n.header.location = e.target.value; })} className="bg-surface" />
              </div>
            </SectionRow>
            {c.sections.map((sec, si) => (
              <SectionRow key={sec.id} title={sec.title} open={secBtn(si)} onOpen={() => setOpen(secBtn(si) ? null : si)} locked={!!sec.locked} onLock={() => update((n) => { n.sections[si].locked = !n.sections[si].locked; })}>
                <Input aria-label="Section title" value={sec.title} onChange={(e) => update((n) => { n.sections[si].title = e.target.value; })} className="bg-surface font-semibold" />
                {sec.entries.map((en, ei) => (
                  <div key={en.id} className="flex flex-col gap-2 rounded-[12px] border border-line bg-surface p-2.5">
                    {en.heading !== undefined && <div className="px-1 text-body-sm font-semibold">{en.heading}{en.subheading && <span className="font-normal text-ink-2"> · {en.subheading}</span>}<span className="ml-2 text-caption font-normal text-muted">{en.period}</span></div>}
                    {en.bullets.map((b, bi) => (
                      <BulletEditor key={b.id} b={b}
                        onText={(t) => update((n) => { n.sections[si].entries[ei].bullets[bi].text = t; })}
                        onLock={() => update((n) => { const x = n.sections[si].entries[ei].bullets[bi]; x.locked = !x.locked; })}
                        onRevert={() => update((n) => { const x = n.sections[si].entries[ei].bullets[bi]; x.text = x.originalText ?? x.text; })}
                        onConfirm={() => update((n) => { const x = findBullet(n, b.id); x.userConfirmed = !x.userConfirmed; })}
                        onLink={() => setLinking(b.id)}
                        onDelete={() => update((n) => { n.sections[si].entries[ei].bullets.splice(bi, 1); })} />
                    ))}
                    <button onClick={() => update((n) => { n.sections[si].entries[ei].bullets.push({ id: newId(), text: '', evidence: en.profileItemId ? [{ type: 'profile_item', id: en.profileItemId }] : [] }); })} className="inline-flex h-9 cursor-pointer items-center gap-1 self-start rounded-[10px] border border-line px-3 text-[13px] font-semibold"><Plus className="size-3.5" />Add bullet</button>
                  </div>
                ))}
              </SectionRow>
            ))}
          </div>

          {missing.length > 0 && (
            <div className="flex items-start gap-3 rounded-[20px] bg-accent-soft p-4">
              <span className="font-extrabold text-accent-ink" aria-hidden>!</span>
              <span className="leading-normal"><strong className="text-accent-ink">{missing.join(', ')}</strong> {missing.length === 1 ? 'is' : 'are'} in the job ad but not on your CV. {quality.jdRelevance.note}</span>
            </div>
          )}
          {quality.unverifiedClaims.length > 0 && (
            <div className="flex items-start gap-3 rounded-[20px] bg-accent-soft p-4">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-accent-ink" />
              <span className="leading-normal"><strong className="text-accent-ink">{quality.unverifiedClaims.length} bullet(s) need your confirmation</strong> — they contain claims not found in your evidence. Revert, edit, link evidence or confirm they’re true.</span>
            </div>
          )}

          <div className="sticky bottom-4 z-10 flex items-center gap-2 rounded-[16px] border border-line bg-surface px-3 py-2.5 shadow-mockup">
            <Input aria-label="Version note" placeholder="Version note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            <Button variant="primary" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate(undefined)}>Save as v{d.versions[0].versionNo + 1}</Button>
          </div>
          {save.error && <p className="text-body-sm text-vermillion">{(save.error as Error).message}</p>}
        </section>

        <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-4">
          <section aria-label="Preview" className="flex justify-center rounded-[20px] bg-surface-2 p-6 lg:sticky lg:top-6">
            <div className="w-full max-w-[520px]"><Preview content={c} template={template} /></div>
          </section>
          <section className="card rounded-[20px] p-[18px]">
            <div className="mb-3"><Tabs value={tab} onChange={setTab} items={[{ value: 'quality', label: 'Quality' }, { value: 'versions', label: `Versions (${d.versions.length})` }]} /></div>
            {tab === 'quality' ? (
              <div className="flex flex-col gap-4 text-body-sm">
                {dirty && <Notice tone="warn">Analysis reflects the last saved version.</Notice>}
                {([
                  ['JD relevance', quality.jdRelevance.score],
                  ['Evidence coverage', quality.evidenceCoverage.score],
                  ['Clarity', quality.clarity.score],
                  ['Completeness', quality.completeness.score],
                  ['Format compatibility', quality.formatCompatibility.score],
                ] as [string, number | null][]).map(([l, v]) => <div key={l}><div className="flex justify-between"><span className="font-semibold">{l}</span><span className="text-muted">{v ?? '—'}{v != null && '%'}</span></div><Meter value={v ?? 0} color={(v ?? 0) >= 75 ? 'bg-success' : (v ?? 0) >= 50 ? 'bg-primary' : 'bg-marigold'} className="mt-1.5" /></div>)}
                {quality.clarity.issues.length > 0 && <div><div className="font-semibold">Clarity</div><ul className="mt-1 flex flex-col gap-1 text-caption text-ink-2">{quality.clarity.issues.map((i) => <li key={i}>{i}</li>)}</ul></div>}
                {quality.completeness.missingSections.length > 0 && <div className="text-caption">Missing: {quality.completeness.missingSections.join(', ')}</div>}
                <ul className="text-caption text-muted">{quality.formatCompatibility.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                <p className="text-caption text-muted">{quality.disclaimer}</p>
              </div>
            ) : (
              <div className="divide-y divide-line">
                {d.versions.map((v) => (
                  <div key={v.id} className="flex items-start gap-2 py-3">
                    <div className="flex-1"><div className="text-body-sm font-semibold">v{v.versionNo} {v.id === d.version.id && <Pill tone="green">current</Pill>}</div><div className="text-caption text-muted">{v.note} · {v.createdBy} · {fmtDate(v.createdAt)}</div></div>
                    {v.id !== d.version.id && <button aria-label={`Restore version ${v.versionNo}`} onClick={() => restore.mutate(v.id)} className="inline-flex size-9 items-center justify-center rounded-[10px] text-muted hover:text-primary"><RotateCcw className="size-4" /></button>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {linkTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onMouseDown={() => setLinking(null)}>
          <Card className="max-h-[80vh] w-full max-w-md overflow-auto shadow-mockup" onMouseDown={(e) => e.stopPropagation()}>
            <div className="mb-3 font-semibold">Link evidence</div>
            <p className="mb-3 text-caption text-muted">Choose the profile entries or skills that support: “{linkTarget.text.slice(0, 80)}”</p>
            {d.evidenceSources.items.map((it) => {
              const on = linkTarget.evidence.some((e) => e.type === 'profile_item' && e.id === it.id);
              return <label key={it.id} className="flex items-center gap-2 py-1 text-body-sm"><input type="checkbox" checked={on} onChange={() => update((n) => { const b = findBullet(n, linkTarget.id); b.evidence = on ? b.evidence.filter((e) => !(e.type === 'profile_item' && e.id === it.id)) : [...b.evidence, { type: 'profile_item', id: it.id }]; })} />{it.title}<span className="text-caption text-muted">{it.organization} · {it.kind}</span></label>;
            })}
            <div className="mt-3 flex justify-end"><Button variant="primary" onClick={() => setLinking(null)}>Done</Button></div>
          </Card>
        </div>
      )}
    </>
  );
}

/** Collapsible editor row from the design: drag grip, title, lock toggle (locked = kept verbatim on regenerate). */
function SectionRow({ title, open, onOpen, locked, onLock, children }: { title: string; open: boolean; onOpen: () => void; locked?: boolean; onLock?: () => void; children: ReactNode }) {
  return (
    <div className={cx('rounded-[14px]', open && 'bg-canvas')}>
      <div className="flex items-center gap-2 py-1.5 pr-1.5 pl-3">
        <span aria-hidden className="tracking-[-2px] text-muted">⋮⋮</span>
        <button onClick={onOpen} aria-expanded={open} className="min-h-11 flex-1 cursor-pointer text-left text-[15px] font-semibold">{title}</button>
        {onLock && <button onClick={onLock} aria-label={locked ? 'Unlock section' : 'Lock section'} title="Locked sections are kept word for word when regenerating" className={cx('inline-flex size-10 cursor-pointer items-center justify-center rounded-[10px]', locked ? 'bg-accent-soft text-accent-ink' : 'text-muted hover:text-ink')}>{locked ? <Lock className="size-4" /> : <LockOpen className="size-4" />}</button>}
      </div>
      {open && <div className="flex flex-col gap-2.5 px-3 pb-3.5">{children}</div>}
    </div>
  );
}

function BulletEditor({ b, onText, onLock, onRevert, onConfirm, onLink, onDelete }: { b: ResumeBullet; onText: (t: string) => void; onLock: () => void; onRevert: () => void; onConfirm: () => void; onLink: () => void; onDelete: () => void }) {
  const flagged = b.status === 'needs_confirmation' && !b.userConfirmed;
  return (
    <div className={cx('rounded-[10px] border p-2', flagged ? 'border-marigold bg-accent-soft/60' : 'border-line bg-canvas')}>
      <Textarea rows={2} value={b.text} onChange={(e) => onText(e.target.value)} className="min-h-0 border-0 bg-transparent px-1 py-1" aria-label="Bullet text" />
      {b.issues && b.issues.length > 0 && <ul className="mt-1 flex flex-col gap-0.5 px-1">{b.issues.map((i) => <li key={i} className="flex items-start gap-1 text-caption text-accent-ink"><AlertTriangle className="mt-0.5 size-3 shrink-0" />{i}</li>)}</ul>}
      <div className="mt-1 flex flex-wrap items-center gap-1 px-1 text-caption text-muted">
        <span className="mr-auto">{b.evidence.length ? `${b.evidence.length} evidence link(s)` : 'no evidence'}</span>
        {b.originalText && b.originalText !== b.text && <button onClick={onRevert} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-black/5 dark:hover:bg-white/5" title={`Original: ${b.originalText}`}><Undo2 className="size-3" />Revert to source</button>}
        <button onClick={onLink} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-black/5 dark:hover:bg-white/5"><Link2 className="size-3" />Evidence</button>
        {(b.status === 'needs_confirmation' || b.userConfirmed) && <label className="inline-flex items-center gap-1 px-1.5"><input type="checkbox" checked={!!b.userConfirmed} onChange={onConfirm} />I confirm this is true</label>}
        <button onClick={onLock} aria-label={b.locked ? 'Unlock bullet' : 'Lock bullet'} className={cx('rounded p-1', b.locked ? 'text-accent-ink' : 'hover:text-ink')}>{b.locked ? <Lock className="size-3" /> : <LockOpen className="size-3" />}</button>
        <button onClick={onDelete} aria-label="Delete bullet" className="rounded p-1 hover:text-vermillion"><Trash2 className="size-3" /></button>
      </div>
    </div>
  );
}

function Preview({ content, template }: { content: ResumeContent; template: string }) {
  const modern = template === 'modern';
  const compact = template === 'compact';
  const side = modern ? content.sections.filter((s) => s.type === 'skills' || s.type === 'certifications' || s.type === 'education') : [];
  const main = content.sections.filter((s) => !side.includes(s));
  const Sec = ({ s }: { s: ResumeContent['sections'][number] }) => (
    <div className={compact ? 'mb-3' : 'mb-5'}>
      <div className="mb-1.5 border-b border-[#ddd] pb-0.5 text-[10px] font-bold tracking-[0.08em] text-[#3451d1] uppercase">{s.title}</div>
      {s.entries.map((e) => (
        <div key={e.id} className="mb-2">
          {e.heading && <div className="flex justify-between gap-2 text-[11px]"><span className="font-semibold">{e.heading}{e.subheading && <span className="font-normal"> — {e.subheading}</span>}</span><span className="shrink-0 text-[#777]">{e.period}</span></div>}
          {s.type === 'summary' || s.type === 'skills' ? e.bullets.map((b) => <p key={b.id} className="text-[10.5px] leading-snug">{b.text}</p>) : <ul className="list-disc pl-4">{e.bullets.map((b) => <li key={b.id} className={cx('text-[10.5px] leading-snug', b.status === 'needs_confirmation' && !b.userConfirmed && 'bg-[#ffb11033]')}>{b.text}</li>)}</ul>}
        </div>
      ))}
    </div>
  );
  return (
    <div className="aspect-[1/1.414] overflow-auto rounded-sm bg-white p-7 text-[#222] shadow-mockup" aria-label="CV preview">
      <div className={compact ? 'mb-3' : 'mb-5'}><div className="text-[20px] font-bold tracking-tight text-[#111]">{content.header.name}</div><div className="text-[11px] text-[#555]">{content.header.headline}</div><div className="text-[10px] text-[#777]">{[content.header.email, content.header.location].filter(Boolean).join(' · ')}</div></div>
      {modern ? <div className="grid grid-cols-[1fr_34%] gap-5"><div>{main.map((s) => <Sec key={s.id} s={s} />)}</div><div className="border-l border-[#eee] pl-4">{side.map((s) => <Sec key={s.id} s={s} />)}</div></div> : content.sections.map((s) => <Sec key={s.id} s={s} />)}
    </div>
  );
}
