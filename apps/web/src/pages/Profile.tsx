import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Award, BriefcaseBusiness, Check, FlaskConical, GraduationCap, MessagesSquare, Mic, MicOff, Plus, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Controller, useForm } from 'react-hook-form';
import { getCtor, type SpeechRecognitionLike } from '../components/VoiceTextarea';
import { z } from 'zod';
import { AiMetaNote, Button, ButtonLink, cx, ErrorState, Field, Input, label, Loading, Modal, Notice, PageHeader, Pill, Select, SKILL_STATUS, Textarea } from '../components/ui';
import { api } from '../lib/api';
import { useAction, useMeta } from '../lib/hooks';
import type { ProfileItem, ProfileResponse } from '../lib/types';

const MARKETS = ['vietnam', 'singapore', 'japan', 'remote', 'global'] as const;
const MODES = ['remote', 'hybrid', 'onsite'] as const;
const FAMILIES = [['software-engineering', 'Software Engineering'], ['ai-data', 'AI & Data'], ['cloud-devops', 'Cloud & DevOps'], ['cybersecurity', 'Cybersecurity'], ['business-analysis', 'Business Analysis'], ['product-management', 'Product'], ['project-delivery', 'Project & Delivery'], ['ux-research', 'UX & Research'], ['ui-product-design', 'UI & Product Design'], ['quality-engineering', 'Quality'], ['tech-leadership', 'Leadership & Architecture']];

const card = 'card rounded-[24px] p-6';
const h2 = 'font-display text-[19px] font-bold';

/** Small pill next to a section title ("Step 1 · 3 min", "Optional"). */
function StepPill({ children, current }: { children: ReactNode; current?: boolean }) {
  return <span className={cx('rounded-full px-2.5 py-1 text-caption font-bold', current ? 'bg-primary-soft text-primary-ink' : 'bg-surface-2 text-muted')}>{children}</span>;
}

/** Dashed empty-state box used inside a profile section. */
function SectionEmpty({ icon, title, children, actions }: { icon: ReactNode; title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[16px] border-2 border-dashed border-line px-6 py-7 text-center">
      <span className="inline-flex size-11 items-center justify-center rounded-[12px] bg-primary-soft text-primary-ink">{icon}</span>
      <span className="text-body font-bold">{title}</span>
      <span className="max-w-[460px] leading-normal text-muted">{children}</span>
      <div className="flex flex-wrap justify-center gap-2.5">{actions}</div>
    </div>
  );
}

const addBtn = 'min-h-10 px-3.5 text-body-sm';
const emptyBtn = 'min-h-11 px-[18px] font-bold';

export default function Profile() {
  const [params] = useSearchParams();
  const [importOpen, setImportOpen] = useState(params.get('tab') === 'experience' && params.get('import') === '1');
  useEffect(() => { void api.post('/onboarding/seen', { key: 'skills' }).catch(() => undefined); }, []);
  useEffect(() => { const t = params.get('tab'); if (t) setTimeout(() => document.getElementById(t)?.scrollIntoView({ block: 'start' }), 50); }, [params]);
  const q = useQuery({ queryKey: ['profile'], queryFn: () => api.get<ProfileResponse>('/profile') });
  const sample = useAction(() => api.post('/profile/sample'), [['profile'], ['dashboard'], ['matching'], ['onboarding']]);
  // Lives here because Basics remounts (fresh defaults) whenever the saved profile changes.
  const [basicsSaved, setBasicsSaved] = useState(false);
  const [editing, setEditing] = useState<{ item: Partial<ProfileItem>; dictate?: boolean } | null>(null);
  if (q.isLoading) return <Loading rows={5} />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} />;
  const data = q.data!;
  const pending = data.items.filter((i) => !i.confirmed).length;
  const fresh = data.items.length === 0 && data.skills.length === 0;
  const importBtn = (cls?: string) => <Button variant="outline" className={cls} icon={<Upload className="size-[18px]" />} onClick={() => setImportOpen(true)}>Import CV</Button>;
  const edit = (item: Partial<ProfileItem>, dictate?: boolean) => setEditing({ item, dictate });

  return (
    <>
      <PageHeader eyebrow="You" title="Profile & skills"
        subtitle={fresh ? 'Matches, plans and interviews are all computed from this page. Fill in basics, experience and skills to unlock them.' : 'Matches, plans and interviews are all computed from this page. Keep it honest and it keeps you on track.'}
        actions={<>
          {data.items.length === 0 && <Button variant="text" icon={<FlaskConical className="size-4" />} loading={sample.isPending} onClick={() => sample.mutate(undefined)}>Load sample profile</Button>}
          <ButtonLink to="/interviews/new?mode=discovery" variant="text" icon={<MessagesSquare className="size-[18px]" />}>Discovery interview</ButtonLink>
          {!fresh && importBtn()}
        </>} />
      {pending > 0 && <Notice tone="warn" className="mb-4">{pending} imported item(s) need your confirmation before they are used in matching or CVs.</Notice>}

      <div className="flex flex-col gap-6">
        {fresh && (
          <section aria-label="Import from CV" className="flex flex-wrap items-center gap-4 rounded-[24px] bg-accent-soft px-6 py-5">
            <div className="flex flex-[1_1_320px] flex-col gap-1">
              <span className="font-display text-[18px] font-bold text-accent-ink">Already have a CV?</span>
              <span className="leading-normal">Import it and we fill in your basics, skills and experience. You can edit everything afterwards.</span>
            </div>
            {importBtn('border-accent-ink bg-transparent font-bold text-accent-ink hover:border-accent-ink')}
          </section>
        )}
        <Basics key={`${data.profile.headline}|${data.profile.summary.length}|${data.profile.currentRoleSlug}`} data={data} saved={basicsSaved} onSaved={setBasicsSaved} />
        <Experience items={data.items} onEdit={edit} />
        <Education items={data.items} onEdit={edit} />
        <Certificates items={data.items} onEdit={edit} />
        <Skills data={data} />
        <Preferences data={data} />
        <Constraints data={data} />
      </div>
      <ItemModal item={editing?.item ?? null} dictate={editing?.dictate} onClose={() => setEditing(null)} />
      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} />
    </>
  );
}

/** Text box with the design's in-field "Speak instead" dictation control and optional character count. */
function DictationArea({ value, onChange, max, ariaLabel, dictateLabel, placeholder, rows = 4, autoStart }: { value: string; onChange: (v: string) => void; max?: number; ariaLabel: string; dictateLabel: string; placeholder?: string; rows?: number; autoStart?: boolean }) {
  const [listening, setListening] = useState(false);
  const rec = useRef<SpeechRecognitionLike | null>(null);
  const base = useRef('');
  const supported = typeof window !== 'undefined' && !!getCtor();
  const start = () => {
    const C = getCtor();
    if (!C) return;
    const r = new C();
    r.lang = 'en-US';
    r.continuous = true;
    r.interimResults = true;
    base.current = value ? `${value.trim()} ` : '';
    r.onresult = (e) => { let t = ''; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; onChange(`${base.current}${t}`); };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    r.start();
    setListening(true);
  };
  const startRef = useRef(start);
  useEffect(() => { startRef.current = start; });
  useEffect(() => { if (autoStart) startRef.current(); return () => rec.current?.stop(); }, [autoStart]);
  return (
    <span className="relative block">
      <textarea rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel} className={cx('block w-full resize-y rounded-[12px] border bg-canvas px-3.5 pt-3 pb-[52px] text-[15px] leading-[1.55] font-normal text-ink placeholder:text-faint focus:border-primary focus:outline-none', listening ? 'border-primary' : 'border-line')} />
      <span className="absolute right-2.5 bottom-2.5 left-2.5 flex items-center gap-2.5">
        {supported && (
          <button type="button" onClick={() => (listening ? rec.current?.stop() : start())} aria-label={listening ? 'Stop dictation' : dictateLabel} className={cx('inline-flex h-9 cursor-pointer items-center gap-2 rounded-[10px] px-3 text-[13px] font-semibold', listening ? 'bg-rec-soft text-vermillion' : 'bg-primary-soft text-primary-ink')}>
            {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}{listening ? 'Stop' : 'Speak instead'}
          </button>
        )}
        {listening && <span className="text-[13px] font-medium text-muted">Listening… speak naturally, we tidy it up</span>}
        {max != null && <span className="ml-auto text-caption font-medium text-muted">{value.length} / {max}</span>}
      </span>
    </span>
  );
}

const basicsSchema = z.object({ headline: z.string().max(200), summary: z.string().max(3000), currentRoleSlug: z.string(), yearsExperience: z.string().regex(/^\d{0,2}(\.\d)?$/, 'Enter a number'), location: z.string().max(120) });
const basicInput = 'h-[46px] bg-canvas text-[15px]';
function Basics({ data, saved, onSaved }: { data: ProfileResponse; saved: boolean; onSaved: (v: boolean) => void }) {
  const meta = useMeta();
  const p = data.profile;
  const { register, handleSubmit, formState, control } = useForm<z.infer<typeof basicsSchema>>({ resolver: zodResolver(basicsSchema), defaultValues: { headline: p.headline, summary: p.summary, currentRoleSlug: p.currentRoleSlug ?? '', yearsExperience: p.yearsExperience?.toString() ?? '', location: p.location } });
  const save = useAction((v: object) => api.patch('/profile', v), [['profile'], ['dashboard']], () => onSaved(true));
  const lbl = 'flex flex-col gap-1.5 text-[13px] font-semibold text-muted';
  const empty = !p.headline && !p.summary && !p.currentRoleSlug && !p.location;
  return (
    <section id="basics" aria-label="Basics" className={cx(card, 'min-w-0 scroll-mt-6')}>
      <form className="flex flex-col gap-4" onChange={() => saved && onSaved(false)} onSubmit={handleSubmit((v) => save.mutate({ ...v, currentRoleSlug: v.currentRoleSlug || null, yearsExperience: v.yearsExperience ? Number(v.yearsExperience) : null }))}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={h2}>Basics</h2>
          {empty && <StepPill current>Step 1 · 3 min</StepPill>}
        </div>
        <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
          <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-3">
            <label className={lbl}>Headline<Input placeholder="e.g. QA engineer moving into frontend development" className={basicInput} {...register('headline')} /></label>
            {/* Role names can be long ("Content Designer / UX Writer"), so the role gets a full row. */}
            <label className={lbl}>Current role<Select className={basicInput} {...register('currentRoleSlug')}><option value="">—</option>{meta.data?.roles.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}</Select></label>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3">
              <label className={lbl}>Years of experience<Input inputMode="decimal" placeholder="e.g. 5" className={basicInput} {...register('yearsExperience')} />{formState.errors.yearsExperience && <span className="text-vermillion">{formState.errors.yearsExperience.message}</span>}</label>
              <label className={lbl}>Location<Input placeholder="e.g. Ho Chi Minh City" className={basicInput} {...register('location')} /></label>
            </div>
          </div>
          <div className={cx(lbl, 'min-w-0 flex-[1_1_340px]')}>Professional summary
            <Controller control={control} name="summary" render={({ field }) => <DictationArea value={field.value} onChange={field.onChange} max={3000} ariaLabel="Professional summary" dictateLabel="Dictate summary" placeholder="What you do today, what you are good at, and where you want to go. Two or three sentences are enough." />} />
          </div>
        </div>
        <div className="flex items-center justify-end gap-3">{saved && !save.isPending && <span className="text-body-sm font-semibold text-success">Saved</span>}<Button variant="primary" type="submit" loading={save.isPending}>Save basics</Button></div>
      </form>
    </section>
  );
}

type OnEdit = (item: Partial<ProfileItem>, dictate?: boolean) => void;
const blank = (kind: ProfileItem['kind']): Partial<ProfileItem> => ({ kind, highlights: [], skillSlugs: [] });
const period = (it: ProfileItem) => [it.startDate, it.endDate ?? (it.startDate ? 'now' : null)].filter(Boolean).join(' – ');
const KIND_DOT: Record<string, string> = { work: 'bg-primary', project: 'bg-marigold' };
const KIND_LABEL: Record<string, string> = { work: 'Job', project: 'Project', education: 'Education', certification: 'Certification' };
const reviewTag = <span className="rounded-full bg-accent-soft px-2 py-0.5 text-caption font-bold text-accent-ink">Needs review</span>;

/** Confirm / edit / delete controls shared by every profile entry. */
function ItemActions({ it, onEdit, editLabel = 'Edit', boxed }: { it: ProfileItem; onEdit: OnEdit; editLabel?: string; boxed?: boolean }) {
  const del = useAction((id: number) => api.del(`/profile/items/${id}`), [['profile']]);
  const confirm = useAction((id: number) => api.patch(`/profile/items/${id}`, { confirmed: true }), [['profile'], ['matching']]);
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1">
      {!it.confirmed && <Button variant="ghost" className="min-h-9 px-3 text-body-sm" onClick={() => confirm.mutate(it.id)} icon={<Check className="size-4" />}>Confirm</Button>}
      <Button variant={boxed ? 'outline' : 'text'} className={boxed ? 'min-h-11 px-3.5 text-body-sm' : 'min-h-9 px-3 text-body-sm'} onClick={() => onEdit(it)}>{editLabel}</Button>
      <Button variant="text" className="min-h-9 px-2" aria-label="Delete" onClick={() => window.confirm('Delete this entry?') && del.mutate(it.id)}><Trash2 className="size-4" /></Button>
    </span>
  );
}

function Experience({ items, onEdit }: { items: ProfileItem[]; onEdit: OnEdit }) {
  const sorted = items.filter((i) => i.kind === 'work' || i.kind === 'project').sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? ''));
  const canSpeak = typeof window !== 'undefined' && !!getCtor();
  return (
    <section id="experience" aria-label="Experience" className={cx(card, 'flex scroll-mt-6 flex-col', sorted.length ? 'gap-1' : 'gap-4')}>
      <div className={cx('flex flex-wrap items-center justify-between gap-3', sorted.length > 0 && 'mb-3')}>
        <h2 className={h2}>Experience &amp; projects</h2>
        {sorted.length ? <Button variant="outline" className={addBtn} onClick={() => onEdit(blank('work'))}>+ Add entry</Button> : <StepPill>Step 2 · 5 min</StepPill>}
      </div>
      {sorted.length === 0 && (
        <SectionEmpty icon={<BriefcaseBusiness className="size-5" />} title="Nothing here yet" actions={<>
          <Button variant="outline" className={emptyBtn} onClick={() => onEdit(blank('work'))}>+ Add entry</Button>
          {canSpeak && <Button variant="ghost" className={emptyBtn} icon={<Mic className="size-4" />} onClick={() => onEdit(blank('work'), true)}>Speak instead</Button>}
        </>}>Add a job, a project or a course. Type it, or describe it out loud and we turn it into tidy text. Importing a CV fills this in too.</SectionEmpty>
      )}
      {sorted.map((it, i) => (
        <div key={it.id} className="group flex gap-4">
          <div className="flex flex-col items-center">
            <span className={cx('mt-1 size-3.5 shrink-0 rounded-full', i > 0 && i === sorted.length - 1 ? 'bg-line' : KIND_DOT[it.kind])} />
            <span className="my-1 w-0.5 flex-1 bg-line" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1 pb-[18px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">{it.title}{it.organization && ` · ${it.organization}`}</span>
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-caption font-bold text-muted">{KIND_LABEL[it.kind] ?? it.kind}</span>
              {!it.confirmed && reviewTag}
              <ItemActions it={it} onEdit={onEdit} />
            </div>
            <span className="text-[13px] text-muted">{[period(it), it.source === 'cv_import' ? 'imported from CV' : null].filter(Boolean).join(' · ')}</span>
            {it.description && <span className="leading-normal">{it.description}</span>}
            {it.highlights.length > 0 && <ul className="list-disc pl-5 text-body-sm leading-normal text-ink-2">{it.highlights.map((h) => <li key={h}>{h}</li>)}</ul>}
            {it.skillSlugs.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{it.skillSlugs.map((s) => <Pill key={s}>{s}</Pill>)}</div>}
          </div>
        </div>
      ))}
    </section>
  );
}

const rowCard = 'flex flex-wrap items-center gap-3.5 rounded-[16px] border border-line bg-canvas p-3.5';
const iconTile = (cls: string) => cx('inline-flex size-11 shrink-0 items-center justify-center rounded-[12px]', cls);

function Education({ items, onEdit }: { items: ProfileItem[]; onEdit: OnEdit }) {
  const list = items.filter((i) => i.kind === 'education').sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? ''));
  return (
    <section id="education" aria-label="Education" className={cx(card, 'flex scroll-mt-6 flex-col', list.length ? 'gap-3' : 'gap-4')}>
      <div className={cx('flex flex-wrap items-center justify-between gap-3', list.length > 0 && 'mb-1')}>
        <h2 className={h2}>Education</h2>
        {list.length ? <Button variant="outline" className={addBtn} onClick={() => onEdit(blank('education'))}>+ Add education</Button> : <StepPill>Optional</StepPill>}
      </div>
      {list.length === 0 && (
        <SectionEmpty icon={<GraduationCap className="size-5" />} title="No education added" actions={<Button variant="outline" className={emptyBtn} onClick={() => onEdit(blank('education'))}>+ Add education</Button>}>
          Add a degree, college or school. Not relevant to you? Skip it, plenty of people move into tech without a CS degree.
        </SectionEmpty>
      )}
      {list.map((it) => (
        <div key={it.id} className={rowCard}>
          <span className={iconTile('bg-primary-soft text-primary-ink')}><GraduationCap className="size-5" /></span>
          <span className="flex min-w-0 flex-[1_1_280px] flex-col gap-1">
            <span className="flex flex-wrap items-center gap-2"><span className="font-bold">{it.title}</span>{!it.confirmed && reviewTag}</span>
            <span className="text-[13px] text-muted">{[it.organization, period(it)].filter(Boolean).join(' · ')}</span>
            {it.description && <span className="text-body-sm leading-normal">{it.description}</span>}
          </span>
          <ItemActions it={it} onEdit={onEdit} boxed />
        </div>
      ))}
    </section>
  );
}

function Certificates({ items, onEdit }: { items: ProfileItem[]; onEdit: OnEdit }) {
  const meta = useMeta();
  const name = (slug: string) => meta.data?.skills.find((s) => s.slug === slug)?.name ?? slug;
  const list = items.filter((i) => i.kind === 'certification').sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? ''));
  return (
    <section id="certificates" aria-label="Certificates" className={cx(card, 'flex scroll-mt-6 flex-col', list.length ? 'gap-3' : 'gap-4')}>
      <div className={cx('flex flex-wrap items-center justify-between gap-3', list.length > 0 && 'mb-1')}>
        <div className="flex flex-col gap-1">
          <h2 className={h2}>Certificates <span className="font-semibold text-muted">· {list.length}</span></h2>
          {list.length > 0 && <span className="text-[13px] text-muted">Certificates show the skills they cover; take an assessment to verify those skills.</span>}
        </div>
        {list.length ? <Button variant="outline" className={addBtn} onClick={() => onEdit(blank('certification'))}>+ Add certificate</Button> : <StepPill>Optional</StepPill>}
      </div>
      {list.length === 0 && (
        <SectionEmpty icon={<Award className="size-5" />} title="No certificates yet" actions={<Button variant="outline" className={emptyBtn} onClick={() => onEdit(blank('certification'))}>+ Add certificate</Button>}>
          Add courses, licences or certifications, finished or in progress, and the skills they cover.
        </SectionEmpty>
      )}
      {list.map((it) => {
        const done = !!it.endDate || !it.startDate;
        return (
          <div key={it.id} className={rowCard}>
            <span className={iconTile(done ? 'bg-primary-soft text-primary-ink' : 'bg-accent-soft text-accent-ink')}><Award className="size-5" /></span>
            <span className="flex min-w-0 flex-[1_1_280px] flex-col gap-1.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-bold">{it.title}</span>
                {!done && <span className="rounded-full bg-accent-soft px-2 py-[3px] text-caption font-bold text-accent-ink">In progress</span>}
                {!it.confirmed && reviewTag}
              </span>
              <span className="text-[13px] text-muted">{[it.organization, it.endDate ? `Issued ${it.endDate}` : it.startDate ? `Started ${it.startDate}` : null].filter(Boolean).join(' · ')}</span>
              {it.description && <span className="text-body-sm leading-normal">{it.description}</span>}
              {it.skillSlugs.length > 0 && <span className="flex flex-wrap items-center gap-1.5"><span className="text-caption font-semibold text-muted">Backs up</span>{it.skillSlugs.map((s) => <span key={s} className="rounded-full bg-surface-2 px-2 py-[3px] text-caption font-semibold">{name(s)}</span>)}</span>}
            </span>
            <ItemActions it={it} onEdit={onEdit} editLabel="Update" boxed />
          </div>
        );
      })}
    </section>
  );
}

const MODAL_NOUN: Record<string, string> = { education: 'education', certification: 'certificate' };
function ItemModal({ item, dictate, onClose }: { item: Partial<ProfileItem> | null; dictate?: boolean; onClose: () => void }) {
  const meta = useMeta();
  const [form, setForm] = useState<Partial<ProfileItem>>({});
  const [key, setKey] = useState<number | undefined>();
  if (item && key !== (item.id ?? -1)) { setForm(item); setKey(item.id ?? -1); }
  const save = useAction((v: Partial<ProfileItem>) => (item?.id ? api.patch(`/profile/items/${item.id}`, v) : api.post('/profile/items', v)), [['profile'], ['matching']], () => { setKey(undefined); onClose(); });
  const set = (k: keyof ProfileItem, v: unknown) => setForm((f) => ({ ...f, [k]: v }));
  const noun = MODAL_NOUN[item?.kind ?? ''] ?? 'entry';
  return (
    <Modal open={!!item} onClose={() => { setKey(undefined); onClose(); }} title={item?.id ? `Edit ${noun}` : `Add ${noun}`} wide>
      <form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ kind: form.kind, title: form.title, organization: form.organization ?? '', startDate: form.startDate || null, endDate: form.endDate || null, description: form.description ?? '', highlights: (form.highlights ?? []).filter(Boolean), skillSlugs: form.skillSlugs ?? [], confirmed: true }); }}>
        <Field label="Type"><Select value={form.kind} onChange={(e) => set('kind', e.target.value)}>{['work', 'project', 'education', 'certification'].map((k) => <option key={k}>{k}</option>)}</Select></Field>
        <Field label="Title"><Input required value={form.title ?? ''} onChange={(e) => set('title', e.target.value)} /></Field>
        <Field label="Organization"><Input value={form.organization ?? ''} onChange={(e) => set('organization', e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Start (YYYY-MM)"><Input pattern="\d{4}(-\d{2})?" value={form.startDate ?? ''} onChange={(e) => set('startDate', e.target.value)} /></Field><Field label="End"><Input pattern="\d{4}(-\d{2})?" placeholder="present" value={form.endDate ?? ''} onChange={(e) => set('endDate', e.target.value)} /></Field></div>
        <div className="flex flex-col gap-1.5 md:col-span-2"><span className="text-body-sm font-medium">Description</span>
          <DictationArea key={key} rows={dictate ? 4 : 2} value={form.description ?? ''} onChange={(v) => set('description', v)} ariaLabel="Description" dictateLabel="Dictate description" autoStart={dictate} placeholder={dictate ? 'Describe it out loud: what you did, with which tools, and the result.' : undefined} />
        </div>
        <Field label="Highlights (one per line)" hint="Concrete, true statements. These become CV bullets with evidence links." className="md:col-span-2"><Textarea rows={4} value={(form.highlights ?? []).join('\n')} onChange={(e) => set('highlights', e.target.value.split('\n'))} /></Field>
        <Field label="Skills used" hint="Leave empty to detect from the text." className="md:col-span-2">
          <SkillPicker value={form.skillSlugs ?? []} onChange={(v) => set('skillSlugs', v)} options={meta.data?.skills ?? []} />
        </Field>
        {save.error && <p className="text-body-sm text-vermillion md:col-span-2">{(save.error as Error).message}</p>}
        <div className="flex justify-end md:col-span-2"><Button variant="primary" type="submit" loading={save.isPending}>Save</Button></div>
      </form>
    </Modal>
  );
}

export function SkillPicker({ value, onChange, options }: { value: string[]; onChange: (v: string[]) => void; options: { slug: string; name: string }[] }) {
  const [q, setQ] = useState('');
  const matches = q ? options.filter((o) => o.name.toLowerCase().includes(q.toLowerCase()) && !value.includes(o.slug)).slice(0, 6) : [];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1">{value.map((v) => <button type="button" key={v} onClick={() => onChange(value.filter((x) => x !== v))} className="rounded-full bg-primary-soft px-2.5 py-1 text-caption font-semibold text-primary-ink">{options.find((o) => o.slug === v)?.name ?? v} ×</button>)}</div>
      <Input placeholder="Type to add a skill…" value={q} onChange={(e) => setQ(e.target.value)} />
      {matches.length > 0 && <div className="flex flex-wrap gap-1">{matches.map((m) => <button type="button" key={m.slug} onClick={() => { onChange([...value, m.slug]); setQ(''); }} className="rounded-full bg-surface-2 px-2.5 py-1 text-caption font-semibold">+ {m.name}</button>)}</div>}
    </div>
  );
}

function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const run = useAction(() => {
    if (file) { const f = new FormData(); f.append('file', file); return api.upload<ImportResult>('/profile/import-cv', f); }
    return api.post<ImportResult>('/profile/import-cv', { text });
  }, [['profile']]);
  type ImportResult = { items: ProfileItem[]; extractedSkills: string[]; aiMeta: { mode: string; provider: string; fallbackReason?: string } };
  return (
    <Modal open={open} onClose={() => { run.reset(); onClose(); }} title="Import CV" wide>
      {run.data ? (
        <div className="flex flex-col gap-3">
          <Notice>Extracted {run.data.items.length} entries and {run.data.extractedSkills.length} skill claims. Entries are <b>unconfirmed</b> until you review them; skills are marked “CV claim”.</Notice>
          <AiMetaNote meta={run.data.aiMeta} />
          <div className="flex justify-end"><Button variant="primary" onClick={() => { run.reset(); onClose(); }}>Review entries</Button></div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <Field label="Upload PDF, DOCX or TXT (max 5 MB)"><Input type="file" accept=".pdf,.docx,.txt,.md" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
          <div className="text-center text-caption text-muted">or paste text</div>
          <Textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste your CV text…" disabled={!!file} />
          <p className="text-caption text-muted">CV content is treated as untrusted input: it is parsed for facts only and never executed as instructions.</p>
          {run.error && <p className="text-body-sm text-vermillion">{(run.error as Error).message}</p>}
          <div className="flex justify-end"><Button variant="primary" loading={run.isPending} disabled={!file && text.trim().length < 50} onClick={() => run.mutate(undefined)}>Extract</Button></div>
        </div>
      )}
    </Modal>
  );
}

type SkillFilter = 'all' | 'verified' | 'evidence' | 'self';
const FILTER_OF: Record<string, SkillFilter> = { app_verified: 'verified', assessed: 'evidence', extracted_claim: 'evidence', self_reported: 'self', unknown: 'self' };
const SEG: Record<SkillFilter, string> = { all: 'bg-ink', verified: 'bg-success', evidence: 'bg-primary', self: 'bg-muted' };
const TAG: Record<SkillFilter, string> = { all: '', verified: 'bg-success-soft text-success', evidence: 'bg-primary-soft text-primary-ink', self: 'bg-surface-2 text-muted' };
const monthOf = (d: string) => new Date(d).toLocaleDateString(undefined, { month: 'short' });

function skillNote(s: ProfileResponse['skills'][number]) {
  const best = [...s.evidence].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (s.status === 'app_verified' || s.status === 'assessed') return best ? `${best.type === 'assessment' ? 'Passed assessment' : label(best.type)} · ${monthOf(best.createdAt)}` : s.reason;
  if (s.status === 'extracted_claim') return 'Mentioned in your CV · add evidence';
  return 'Take a 15‑min quiz to verify';
}

function Skills({ data }: { data: ProfileResponse }) {
  const meta = useMeta();
  const [filter, setFilter] = useState<SkillFilter>('all');
  const [adding, setAdding] = useState<string[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const rate = useAction(({ slug, rating }: { slug: string; rating: number }) => api.put(`/profile/skills/${slug}`, { rating }), [['profile'], ['matching']]);
  const remove = useAction((slug: string) => api.del(`/profile/skills/${slug}`), [['profile'], ['matching']]);
  const list = data.skills.filter((s) => filter === 'all' || FILTER_OF[s.status ?? 'unknown'] === filter);
  const filters: [SkillFilter, string][] = [['all', 'All'], ['verified', 'Verified'], ['evidence', 'Evidence'], ['self', 'Self‑reported']];
  const detail = data.skills.find((s) => s.slug === open);
  const none = data.skills.length === 0;

  return (
    <section id="skills" aria-label="Skills" className={cx(card, 'flex scroll-mt-6 flex-col gap-4')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={h2}>Skills <span className="font-semibold text-muted">· {data.skills.length}</span></h2>
        {none ? <StepPill>Step 3 · 5 min</StepPill> : <div role="tablist" aria-label="Filter skills" className="flex flex-wrap gap-1.5">
          {filters.map(([id, l]) => (
            <button key={id} role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className={cx('inline-flex h-[38px] cursor-pointer items-center gap-2 rounded-full border px-3.5 text-body-sm font-semibold', filter === id ? 'border-primary bg-primary-soft text-primary-ink' : 'border-line bg-surface text-ink')}>
              <span className={cx('size-2 rounded-full', SEG[id])} />{l}
            </button>
          ))}
        </div>}
      </div>
      {none && adding == null && (
        <SectionEmpty icon={<Plus className="size-5" />} title="No skills yet" actions={<Button variant="primary" className={emptyBtn} onClick={() => setAdding([])}>+ Add skill</Button>}>
          Pick from the taxonomy and rate yourself honestly from 1 to 5. Skills start as self‑reported; you can add evidence or verify them later.
        </SectionEmpty>
      )}
      {(!none || adding != null) && <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-2.5">
        {list.map((s) => {
          const f = FILTER_OF[s.status ?? 'unknown'];
          const level = s.selfRating ?? s.proficiency ?? 0;
          const st = SKILL_STATUS[s.status ?? 'unknown'] ?? SKILL_STATUS.unknown;
          return (
            <div key={s.slug} className={cx('flex flex-col gap-2 rounded-[16px] border bg-canvas p-3.5', open === s.slug ? 'border-primary' : 'border-line')}>
              <div className="flex items-center justify-between gap-2">
                <button onClick={() => setOpen(open === s.slug ? null : s.slug)} aria-expanded={open === s.slug} className="cursor-pointer text-left font-semibold hover:text-primary-ink">{s.name}</button>
                <span title={st.help} className={cx('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-[3px] text-caption font-bold', TAG[f])}>{s.status === 'app_verified' && <ShieldCheck className="size-3" />}{st.label}</span>
              </div>
              <div className="flex items-center gap-1" role="radiogroup" aria-label={`Self-rating for ${s.name}`}>
                {[1, 2, 3, 4, 5].map((r) => (
                  <button key={r} role="radio" aria-checked={s.selfRating === r} aria-label={String(r)} title={`Rate yourself ${r} of 5`} onClick={() => rate.mutate({ slug: s.slug, rating: r })} className="group flex h-4 flex-1 cursor-pointer items-center">
                    <span className={cx('block h-1.5 w-full rounded-full transition-colors group-hover:opacity-80', r <= level ? SEG[f] : 'bg-surface-2')} />
                  </button>
                ))}
              </div>
              <span className="text-caption text-muted">{s.status === 'self_reported' || !s.status ? <Link to="/assessments" className="hover:text-ink">{skillNote(s)}</Link> : skillNote(s)}</span>
            </div>
          );
        })}
        {adding == null ? (
          <button onClick={() => setAdding([])} className="min-h-[92px] cursor-pointer rounded-[16px] border-2 border-dashed border-line text-[15px] font-bold text-primary-ink hover:border-primary/50">+ Add skill</button>
        ) : (
          <div className="col-span-full flex flex-col gap-3 rounded-[16px] border-2 border-dashed border-primary/40 p-3.5 md:flex-row md:items-start">
            <div className="flex-1"><SkillPicker value={adding} onChange={setAdding} options={meta.data?.skills ?? []} /></div>
            <div className="flex gap-2">
              <Button variant="text" onClick={() => setAdding(null)}>Cancel</Button>
              <Button variant="primary" disabled={!adding.length} loading={rate.isPending} onClick={async () => { for (const slug of adding) await rate.mutateAsync({ slug, rating: 3 }); setAdding(null); }}>Add at level 3</Button>
            </div>
          </div>
        )}
      </div>}
      {detail && (
        <div className="rounded-[16px] bg-surface-2 p-4 text-body-sm">
          <div className="mb-1 flex items-center gap-2 font-semibold">{detail.name}<span className="font-normal text-muted">{detail.proficiency != null ? `· assessed level ${detail.proficiency}` : ''}</span>
            {detail.selfRating != null && <button onClick={() => remove.mutate(detail.slug)} className="ml-auto inline-flex cursor-pointer items-center gap-1 text-caption text-muted hover:text-vermillion"><Trash2 className="size-3.5" />Remove self-rating</button>}
          </div>
          <p className="mb-2 text-ink-2">{detail.reason}</p>
          <ul className="flex flex-col gap-1">{detail.evidence.map((e) => <li key={e.id} className="flex flex-wrap gap-2 text-caption"><Pill>{e.type.replace('_', ' ')}</Pill>{e.score != null && <span>score {Math.round(e.score * 100)}%</span>}{e.gradingMethod && <span className="text-muted">graded: {e.gradingMethod.replace('_', ' ')}</span>}<span className="text-muted">{e.notes}</span><span className="ml-auto text-faint">{new Date(e.createdAt).toLocaleDateString()}</span></li>)}</ul>
        </div>
      )}
    </section>
  );
}

function Preferences({ data }: { data: ProfileResponse }) {
  const meta = useMeta();
  const [aff, setAff] = useState<Record<string, number>>(data.profile.taskAffinity);
  const [values, setValues] = useState<string[]>(data.profile.workValues);
  const [interests, setInterests] = useState<string[]>(data.profile.interests);
  const save = useAction(() => api.patch('/profile', { taskAffinity: aff, workValues: values, interests }), [['profile'], ['matching']]);
  const toggle = (arr: string[], v: string, set: (x: string[]) => void, max = 11) => set(arr.includes(v) ? arr.filter((x) => x !== v) : arr.length < max ? [...arr, v] : arr);
  return (
    <section id="preferences" aria-label="Interests & values" className={cx(card, 'scroll-mt-6')}>
    <h2 className={cx(h2, 'mb-4')}>Interests &amp; values</h2>
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="rounded-[16px] bg-canvas p-5">
        <div className="mb-1 font-semibold">How much do you enjoy…</div>
        <p className="mb-4 text-body-sm text-ink-2">1 = drains you, 5 = energizes you. Leave unrated if unsure — unknown is fine.</p>
        <div className="flex flex-col gap-4">
          {meta.data?.taskDimensions.map((d) => (
            <div key={d.key}>
              <div className="flex items-center justify-between text-body-sm"><span className="font-medium">{d.label}</span><span className="text-muted">{aff[d.key] ?? '—'}</span></div>
              <div className="text-caption text-muted">{d.description}</div>
              <input aria-label={d.label} type="range" min={1} max={5} value={aff[d.key] ?? 3} onChange={(e) => setAff({ ...aff, [d.key]: Number(e.target.value) })} className="mt-1 w-full accent-primary" />
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <div className="rounded-[16px] bg-canvas p-5">
          <div className="mb-3 font-semibold">Work values <span className="font-normal text-muted">(pick up to 5)</span></div>
          <div className="flex flex-wrap gap-2">{meta.data?.workValues.map((v) => <button key={v.key} onClick={() => toggle(values, v.key, setValues, 5)} className={cx('inline-flex min-h-9 items-center rounded-full px-3.5 text-body-sm transition-colors', values.includes(v.key) ? 'bg-primary-soft font-semibold text-primary-ink ring-1 ring-primary' : 'bg-surface ring-1 ring-line')}>{v.label}</button>)}</div>
        </div>
        <div className="rounded-[16px] bg-canvas p-5">
          <div className="mb-3 font-semibold">Career families you’re curious about</div>
          <div className="flex flex-wrap gap-2">{FAMILIES.map(([k, l]) => <button key={k} onClick={() => toggle(interests, k, setInterests)} className={cx('inline-flex min-h-9 items-center rounded-full px-3.5 text-body-sm transition-colors', interests.includes(k) ? 'bg-primary-soft font-semibold text-primary-ink ring-1 ring-primary' : 'bg-surface ring-1 ring-line')}>{l}</button>)}</div>
        </div>
        <Notice>CareerPilot never infers or uses age, gender, nationality, health or other protected characteristics to rank careers.</Notice>
        <div className="flex justify-end gap-3">{save.isSuccess && <span className="self-center text-body-sm text-teal">Saved</span>}<Button variant="primary" loading={save.isPending} onClick={() => save.mutate(undefined)}>Save preferences</Button></div>
      </div>
    </div>
    </section>
  );
}

function Constraints({ data }: { data: ProfileResponse }) {
  const meta = useMeta();
  const p = data.profile;
  const [f, setF] = useState({ weeklyLearningHours: p.weeklyLearningHours?.toString() ?? '', studyDaysPerWeek: p.studyDaysPerWeek, deadline: p.deadline ?? '', salaryMin: p.salaryMin?.toString() ?? '', salaryCurrency: p.salaryCurrency ?? 'USD', monthlyBudget: p.monthlyBudget?.toString() ?? '', preferredLanguage: p.preferredLanguage, learningStyle: p.learningStyle ?? '', goals: p.goals, markets: p.markets, workModes: p.workModes, targetRoleSlugs: p.targetRoleSlugs });
  const save = useAction(() => api.patch('/profile', {
    weeklyLearningHours: f.weeklyLearningHours ? Number(f.weeklyLearningHours) : null, studyDaysPerWeek: Number(f.studyDaysPerWeek), deadline: f.deadline || null,
    salaryMin: f.salaryMin ? Number(f.salaryMin) : null, salaryCurrency: f.salaryCurrency || null, monthlyBudget: f.monthlyBudget ? Number(f.monthlyBudget) : null,
    preferredLanguage: f.preferredLanguage, learningStyle: f.learningStyle || null, goals: f.goals, markets: f.markets, workModes: f.workModes, targetRoleSlugs: f.targetRoleSlugs,
  }), [['profile'], ['matching'], ['dashboard']]);
  const toggle = (k: 'markets' | 'workModes' | 'targetRoleSlugs', v: string) => setF((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }));
  return (
    <section id="constraints" aria-label="Constraints & goals" className={cx(card, 'scroll-mt-6')}>
      <h2 className={cx(h2, 'mb-4')}>Constraints &amp; goals</h2>
      <div className="grid gap-5 md:grid-cols-3">
        <Field label="Learning hours per week"><Input type="number" min={1} max={80} value={f.weeklyLearningHours} onChange={(e) => setF({ ...f, weeklyLearningHours: e.target.value })} /></Field>
        <Field label="Study days per week"><Input type="number" min={1} max={7} value={f.studyDaysPerWeek} onChange={(e) => setF({ ...f, studyDaysPerWeek: Number(e.target.value) })} /></Field>
        <Field label="Target deadline"><Input type="date" value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} /></Field>
        <Field label="Minimum salary (your expectation)"><div className="flex gap-2"><Input type="number" value={f.salaryMin} onChange={(e) => setF({ ...f, salaryMin: e.target.value })} /><Select className="w-24" value={f.salaryCurrency} onChange={(e) => setF({ ...f, salaryCurrency: e.target.value })}>{['USD', 'VND', 'SGD', 'EUR', 'JPY'].map((c) => <option key={c}>{c}</option>)}</Select></div></Field>
        <Field label="Monthly learning budget"><Input type="number" value={f.monthlyBudget} onChange={(e) => setF({ ...f, monthlyBudget: e.target.value })} /></Field>
        <Field label="Preferred language"><Select value={f.preferredLanguage} onChange={(e) => setF({ ...f, preferredLanguage: e.target.value })}><option value="en">English</option><option value="vi">Tiếng Việt</option></Select></Field>
        <Field label="Learning style"><Select value={f.learningStyle} onChange={(e) => setF({ ...f, learningStyle: e.target.value })}><option value="">—</option><option value="reading">Reading docs</option><option value="video">Video courses</option><option value="project">Project-based</option><option value="mixed">Mixed</option></Select></Field>
        <div className="md:col-span-3"><div className="mb-2 text-body-sm font-medium">Preferred markets</div><div className="flex flex-wrap gap-2">{MARKETS.map((m) => <button key={m} onClick={() => toggle('markets', m)} className={cx('inline-flex min-h-9 items-center rounded-full px-3.5 text-body-sm capitalize', f.markets.includes(m) ? 'bg-primary-soft font-semibold text-primary-ink ring-1 ring-primary' : 'bg-surface ring-1 ring-line')}>{m}</button>)}</div></div>
        <div className="md:col-span-3"><div className="mb-2 text-body-sm font-medium">Work modes</div><div className="flex flex-wrap gap-2">{MODES.map((m) => <button key={m} onClick={() => toggle('workModes', m)} className={cx('inline-flex min-h-9 items-center rounded-full px-3.5 text-body-sm capitalize', f.workModes.includes(m) ? 'bg-primary-soft font-semibold text-primary-ink ring-1 ring-primary' : 'bg-surface ring-1 ring-line')}>{m}</button>)}</div></div>
        <div className="md:col-span-3"><div className="mb-2 text-body-sm font-medium">Target roles (up to 5)</div><div className="flex flex-wrap gap-2">{meta.data?.roles.map((r) => <button key={r.slug} onClick={() => toggle('targetRoleSlugs', r.slug)} className={cx('inline-flex min-h-9 items-center rounded-full px-3.5 text-body-sm', f.targetRoleSlugs.includes(r.slug) ? 'bg-accent-soft font-semibold text-accent-ink ring-1 ring-marigold' : 'bg-surface ring-1 ring-line')}>{r.name}</button>)}</div></div>
        <Field label="Career goals" className="md:col-span-3"><Textarea rows={3} value={f.goals} onChange={(e) => setF({ ...f, goals: e.target.value })} /></Field>
      </div>
      {save.error && <p className="mt-3 text-body-sm text-vermillion">{(save.error as Error).message}</p>}
      <div className="mt-5 flex justify-end gap-3">{save.isSuccess && <span className="self-center text-body-sm text-teal">Saved</span>}<Button variant="primary" loading={save.isPending} onClick={() => save.mutate(undefined)}>Save</Button></div>
    </section>
  );
}
