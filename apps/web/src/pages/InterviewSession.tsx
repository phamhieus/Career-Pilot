import { useQuery } from '@tanstack/react-query';
import { Check, Download, Flag, Play, Quote, Sparkles, Target, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { AccentCard, AiMetaNote, Button, ButtonLink, Card, cx, DemoBadge, ErrorState, Field, Input, label, Loading, Notice, Pill, Section, Select, Textarea } from '../components/ui';
import { FocusBar } from '../components/Layout';
import { fmtTime, loadVoicePrefs, recordingSegments, ReplayPlayer, useMediaSession, useRecording, VoiceLive, VoiceSetup, type VoicePrefs } from '../components/VoiceInterview';
import { VoiceTextarea } from '../components/VoiceTextarea';
import { api } from '../lib/api';
import { useAction, useMe, useMeta } from '../lib/hooks';

interface Msg { id: number; seq: number; speaker: 'interviewer' | 'candidate'; kind: string; content: string; topicKey: string | null; difficulty: number | null; inputMode: string | null; rubricCriteria: string[] | null; idealPoints: string[] | null; generatedBy: string | null; options: { maxSelect: number; choices: { key: string; label: string }[] } | null; choices: string[] | null; evaluation: { score: number; criteria: { criterion: string; score: number; comment: string }[]; strengths: string[]; gaps: string[]; evidenceQuotes: string[]; method: string } | null }
interface Topic { key: string; label: string; kind: string; priority: number; reason: string; covered: boolean; followUps: number }
interface Report { overallScore: number; rubricBreakdown: { criterion: string; score: number }[]; strengths: string[]; weaknesses: string[]; questionFeedback: { question: string; answerExcerpt: string; score: number; feedback: string; quotes: string[]; topic: string }[]; improvements: string[]; learningTasks: { skillSlug: string; title: string }[]; comparison: { previousSessionId: number; previousScore: number; delta: number } | null; coaching: { summary: string; improvements: string[]; questionTips: { index: number; tip: string; betterStructure: string }[]; nextFocus: string[]; generatedBy: string } | null; profileSuggestions: { interests: string[]; workValues: string[]; taskAffinity: Record<string, number>; goals: string; constraints: string[]; generatedBy: string } | null; caveats: string[] }
interface Detail { session: { id: number; mode: string; status: string; roundType: string; seniority: string; language: string; durationMinutes: number; answerMode: 'text' | 'voice' | 'video'; startedAt: string | null; currentDifficulty: number; blueprint: { topics: Topic[]; maxMainQuestions: number; context: { roleName: string; jobTitle?: string; background?: Background } } }; role: { slug: string; name: string } | null; job: { id: number; title: string; company: string; isDemo: boolean } | null; messages: Msg[]; report: Report | null; ai: { configured: boolean; provider: string; model: string | null } }

export default function InterviewSession() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['interview', id], queryFn: () => api.get<Detail>(`/interviews/${id}`) });
  const [answer, setAnswer] = useState('');
  const [choices, setChoices] = useState<string[]>([]);
  const [inputMode, setInputMode] = useState<'text' | 'voice'>('text');
  const [lastFeedback, setLastFeedback] = useState<Msg['evaluation'] | null>(null);
  const current = q.data && [...q.data.messages].reverse().find((m) => m.speaker === 'interviewer');
  const inv = [['interview', id], ['interviews'], ['profile'], ['dashboard']];
  const start = useAction((background?: Background) => api.post(`/interviews/${id}/start`, { background }), inv);
  const send = useAction((voiceAnswer?: string) => api.post<{ feedback: Msg['evaluation'] | null }>(`/interviews/${id}/answer`, voiceAnswer != null ? { content: voiceAnswer, inputMode: 'voice' } : { content: answer, inputMode, choices: current?.options ? choices : undefined }), inv, (r) => setLastFeedback(r.feedback));
  // Clear the answer as soon as the next question arrives — not after the refetch, which would wipe text typed in between.
  useEffect(() => { setAnswer(''); setChoices([]); }, [current?.id]);
  const finish = useAction(() => api.post(`/interviews/${id}/finish`), inv);
  const abandon = useAction(() => api.post(`/interviews/${id}/abandon`), inv);
  const me = useMe();
  // Voice sessions keep one camera/mic stream from the device check through the whole call.
  const media = useMediaSession();
  const [voicePrefs, setVoicePrefs] = useState<VoicePrefs | null>(() => loadVoicePrefs(Number(id)));
  useEffect(() => {
    if (q.data?.session.status === 'completed' || q.data?.session.status === 'abandoned') media.stop();
  }, [q.data?.session.status, media.stop]);
  if (q.isLoading) return <div className="p-8"><Loading rows={4} /></div>;
  if (q.error) return <div className="p-8"><ErrorState error={q.error} retry={q.refetch} /></div>;
  const d = q.data!;
  const s = d.session;
  const awaiting = s.status === 'in_progress' && d.messages.at(-1)?.speaker === 'interviewer';
  const asked = d.messages.filter((m) => m.kind === 'question').length;
  const discovery = s.mode === 'discovery';
  const title = discovery ? 'Career discovery' : `${label(s.roundType)} interview`;
  const voice = (s.answerMode === 'voice' || s.answerMode === 'video') && !discovery;
  // A video session that fell back to microphone only (camera unavailable) runs as a voice call.
  const callLabel = s.answerMode === 'video' && voicePrefs?.camera !== false ? 'Video interview' : 'Voice interview';
  const voiceLive = voice && s.status === 'in_progress' && !!current && !current.options;
  const langLabel = s.language === 'vi' ? 'Tiếng Việt' : 'English';
  const topicLabel = (key: string | null) => s.blueprint.topics.find((t) => t.key === key)?.label;

  if (voiceLive && current) {
    const history = d.messages.filter((m) => m.id !== current.id && m.content).map((m) => ({ id: m.id, speaker: m.speaker, content: m.content }));
    return (
      <VoiceLive
        sessionId={s.id} language={s.language} title={`${d.role?.name ?? d.job?.title ?? 'Mock'} · ${callLabel}`} subtitle={`${s.seniority} · ${s.durationMinutes} min · ${langLabel}`} name={me.data?.displayName}
        question={{ id: current.id, content: current.content, kind: current.kind, topicLabel: topicLabel(current.topicKey), rubricCriteria: current.rubricCriteria }}
        questionNumber={Math.max(1, asked)} maxQuestions={Math.max(asked, s.blueprint.maxMainQuestions)} history={history}
        media={media} prefs={voicePrefs ?? { mode: 'none', voiceURI: null, camera: s.answerMode === 'video' }}
        sending={send.isPending} sendError={send.error as Error | null}
        feedback={lastFeedback && s.mode === 'focused' ? <Card className="p-5"><div className="mb-2 font-semibold">Last answer · {Math.round(lastFeedback.score * 100)}%</div><ul className="flex flex-col gap-1 text-body-sm">{lastFeedback.criteria.map((c) => <li key={c.criterion}><b>{c.criterion}</b> {c.score}/4 — {c.comment}</li>)}</ul></Card> : null}
        onSubmit={(text) => send.mutate(text)} finishing={finish.isPending} onFinish={() => finish.mutate(undefined)} onAbandon={() => abandon.mutate(undefined)}
      />
    );
  }

  const done = s.status === 'completed' || s.status === 'abandoned';
  const context = d.role?.name ?? d.job?.title ?? 'Mock interview';

  return (
    <>
      <FocusBar back={done ? { to: '/interviews', label: 'All interviews' } : { to: '/dashboard', label: 'Back to dashboard' }}
        right={s.status === 'in_progress' && <><Button variant="text" icon={<Flag className="size-4" />} loading={finish.isPending} onClick={() => finish.mutate(undefined)}>End & get report</Button><Button variant="text" onClick={() => window.confirm('Abandon this session?') && abandon.mutate(undefined)}>Abandon</Button></>}>
        {!done && <div className="flex items-center gap-2.5 font-semibold"><Link to="/interviews" className="text-muted hover:text-ink">Mock interviews</Link><span className="text-muted">/</span><span>{voice ? callLabel : title}</span></div>}
      </FocusBar>

      <div className="mx-auto w-full max-w-[1280px] px-4 pt-8 pb-12 md:px-8">
        {!done && !(s.status === 'planned' && voice) && (
          <header className="mb-6 flex flex-col gap-1.5">
            <span className="flex items-center gap-2 text-body-sm font-semibold text-primary-ink">{d.role?.name ?? 'Discovery'}{d.job && <> · {d.job.title} — {d.job.company} {d.job.isDemo && <DemoBadge />}</>}</span>
            <h1 className="font-display text-[30px] leading-tight font-extrabold tracking-[-0.025em] md:text-[34px]">{title}</h1>
            <p className="text-muted">{discovery ? `Multiple choice · ${langLabel}` : `${s.seniority} · ${s.durationMinutes} min · ${langLabel} · ${voice ? 'voice call' : `${s.answerMode} answers`}`}</p>
          </header>
        )}

        {s.status === 'planned' && discovery && <BackgroundStep starting={start.isPending} error={start.error as Error | null} onStart={(b) => start.mutate(b)} />}

        {s.status === 'planned' && voice && (
          <VoiceSetup
            sessionId={s.id} language={s.language} name={me.data?.displayName.split(' ')[0]} interviewMode={s.answerMode === 'video' ? 'video' : 'voice'}
            chips={[context, `${label(s.roundType)} round`, `~${s.durationMinutes} min · ${s.blueprint.maxMainQuestions} questions`, langLabel]}
            topics={s.blueprint.topics} media={media} starting={start.isPending} error={start.error as Error | null}
            onJoin={(p) => { setVoicePrefs(p); start.mutate(undefined); }}
          />
        )}

        {s.status === 'planned' && !discovery && !voice && (
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <Card className="rounded-[24px]">
              <div className="mb-1 font-display text-[19px] font-bold">Interview blueprint</div>
              <p className="mb-4 text-body-sm text-muted">Up to {s.blueprint.maxMainQuestions} main questions, highest priority first. Weak answers may get one follow-up; difficulty adapts to your answers.</p>
              <ol className="flex flex-col gap-2">{s.blueprint.topics.map((t, i) => <li key={t.key} className="flex items-center gap-3 rounded-[14px] border border-line px-3.5 py-2.5"><span className="text-caption font-bold text-muted">{i + 1}</span><span className="flex-1 font-semibold">{t.label}</span><Pill>{label(t.kind)}</Pill><span className="hidden text-caption text-muted md:inline">{t.reason}</span></li>)}</ol>
            </Card>
            <div className="flex h-fit flex-col gap-3 rounded-[24px] bg-accent-soft p-6">
              <div className="font-display text-[17px] font-bold text-accent-ink">Before you start</div>
              <ul className="flex list-disc flex-col gap-1 pl-5 text-body-sm"><li>Answer as you would in a real interview.</li><li>Model answers stay hidden until the end.</li><li>Use concrete examples: what <i>you</i> did and the result.</li></ul>
              <Button variant="primary" className="self-start" icon={<Play className="size-4" />} loading={start.isPending} onClick={() => start.mutate(undefined)}>Start interview</Button>
              {start.error && <p className="text-body-sm">{(start.error as Error).message}</p>}
            </div>
          </div>
        )}

        {s.status === 'in_progress' && current && (
          <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
            <div>
              <Card className="mb-4 rounded-[24px]">
                <div className="mb-3 flex flex-wrap items-center gap-2 text-caption text-muted">
                  <Pill tone={current.kind === 'follow_up' ? 'yellow' : 'blue'}>{current.kind === 'follow_up' ? 'Follow-up' : `Question ${asked}`}</Pill>
                  <span>{s.blueprint.topics.find((t) => t.key === current.topicKey)?.label}</span>{current.difficulty != null && <span>· difficulty {current.difficulty}/5</span>}
                  {!current.options && <span className="ml-auto"><AiMetaNote meta={current.generatedBy?.startsWith('ai') ? { mode: 'ai', provider: current.generatedBy.slice(3) } : { mode: 'heuristic', provider: 'heuristic' }} /></span>}
                </div>
                <p className="font-display text-[20px] leading-[1.45] font-semibold">{current.content}</p>
                {current.rubricCriteria && <div className="mt-3 flex flex-wrap gap-1.5 text-caption text-muted">You’ll be assessed on: {current.rubricCriteria.map((c) => <Pill key={c}>{c}</Pill>)}</div>}
              </Card>
              {awaiting && current.options && (
                <Card className="rounded-[24px]">
                  <ChoiceList options={current.options} value={choices} onChange={setChoices} />
                  <details className="mt-4"><summary className="cursor-pointer text-caption text-muted">Add an example or note (optional)</summary><Textarea aria-label="Note" className="mt-2 min-h-16" rows={2} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Anything to add? (optional)" /></details>
                  {send.error && <p className="mt-2 text-body-sm text-vermillion">{(send.error as Error).message}</p>}
                  <div className="mt-3 flex items-center justify-between"><span className="text-caption text-muted">{current.options.maxSelect > 1 ? `${choices.length}/${current.options.maxSelect} selected` : 'Pick one'}</span><Button variant="primary" loading={send.isPending} disabled={!choices.length} onClick={() => send.mutate(undefined)}>Next</Button></div>
                </Card>
              )}
              {awaiting && !current.options && (
                <Card className="rounded-[24px]">
                  <VoiceTextarea value={answer} onChange={setAnswer} language={s.language} rows={8} onModeChange={setInputMode} placeholder="Type or dictate your answer…" />
                  {send.error && <p className="mt-2 text-body-sm text-vermillion">{(send.error as Error).message}</p>}
                  <div className="mt-3 flex items-center justify-between"><span className="text-caption text-muted">{answer.trim().split(/\s+/).filter(Boolean).length} words</span><Button variant="primary" loading={send.isPending} disabled={answer.trim().length < 2} onClick={() => send.mutate(undefined)}>Submit answer</Button></div>
                </Card>
              )}
              {lastFeedback && s.mode === 'focused' && (
                <Card className="mt-4 rounded-[24px]"><div className="mb-2 font-semibold">Feedback on your last answer · {Math.round(lastFeedback.score * 100)}%</div><ul className="flex flex-col gap-1 text-body-sm">{lastFeedback.criteria.map((c) => <li key={c.criterion}><b>{c.criterion}</b> {c.score}/4 — {c.comment}</li>)}</ul></Card>
              )}
            </div>
            <TopicProgress topics={s.blueprint.topics} />
          </div>
        )}

        {done && <ReportView d={d} />}
      </div>
    </>
  );
}

interface Background { situation: 'student' | 'tech' | 'non_tech' | 'break'; currentRoleSlug?: string | null; currentTitle?: string; yearsExperience?: number | null; education?: string; summary?: string }
const SITUATIONS: [Background['situation'], string][] = [['student', 'Student or recent graduate'], ['tech', 'Working in tech'], ['non_tech', 'Working outside tech'], ['break', 'Between jobs or on a career break']];
const EDUCATION: [string, string][] = [['', 'Prefer not to say'], ['cs', 'Computer science / IT'], ['stem', 'Other STEM'], ['business', 'Business / economics'], ['design', 'Design / arts'], ['social', 'Social sciences / humanities'], ['self_taught', 'Self-taught / bootcamp'], ['other', 'Other']];

/** Discovery starts from where the person is today; it is saved to the profile so matching can use it. */
function BackgroundStep({ starting, error, onStart }: { starting: boolean; error: Error | null; onStart: (b: Background) => void }) {
  const meta = useMeta();
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api.get<{ profile: { currentRoleSlug: string | null; yearsExperience: number | null; headline: string; summary: string } }>('/profile') });
  const [b, setB] = useState<Background | null>(null);
  if (profile.isLoading) return <Loading rows={3} />;
  const p = profile.data?.profile;
  const v: Background = b ?? { situation: p?.currentRoleSlug ? 'tech' : 'non_tech', currentRoleSlug: p?.currentRoleSlug ?? null, currentTitle: p?.headline ?? '', yearsExperience: p?.yearsExperience ?? null, education: '', summary: p?.summary ?? '' };
  const set = (patch: Partial<Background>) => setB({ ...v, ...patch });
  const working = v.situation === 'tech' || v.situation === 'non_tech';
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <div className="mb-1 text-heading-sm font-semibold">Your background</div>
        <p className="mb-4 text-body-sm text-ink-2">Start from where you are today. This is saved to your profile so role matching can count what transfers.</p>
        <div className="mb-1.5 text-body-sm font-medium">Current situation</div>
        <div role="radiogroup" aria-label="Current situation" className="mb-5 grid gap-2 sm:grid-cols-2">
          {SITUATIONS.map(([key, text]) => (
            <label key={key} className={cx('flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-body-sm transition-colors', v.situation === key ? 'border-primary bg-primary-soft' : 'border-line hover:border-primary/40')}>
              <input type="radio" name="situation" checked={v.situation === key} onChange={() => set({ situation: key })} />{text}
            </label>
          ))}
        </div>
        <details><summary className="mb-3 cursor-pointer text-body-sm font-medium text-primary">Optional background details</summary><div className="grid gap-4 md:grid-cols-2">
          {v.situation === 'tech' && <Field label="Current or most recent tech role"><Select value={v.currentRoleSlug ?? ''} onChange={(e) => set({ currentRoleSlug: e.target.value || null })}><option value="">Not listed</option>{meta.data?.roles.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}</Select></Field>}
          <Field label={working ? 'Job title' : v.situation === 'student' ? 'What you study' : 'Most recent job title'}><Input value={v.currentTitle ?? ''} maxLength={120} onChange={(e) => set({ currentTitle: e.target.value })} placeholder={v.situation === 'student' ? 'e.g. Final-year IT student' : 'e.g. Accountant, Backend developer'} /></Field>
          <Field label="Years of work experience"><Input type="number" min={0} max={50} step={0.5} value={v.yearsExperience ?? ''} onChange={(e) => set({ yearsExperience: e.target.value === '' ? null : Math.min(50, Math.max(0, Number(e.target.value))) })} /></Field>
          <Field label="Education"><Select value={v.education ?? ''} onChange={(e) => set({ education: e.target.value })}>{EDUCATION.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</Select></Field>
          <Field label="In a few sentences: what have you done so far?" hint="Optional. Projects, responsibilities, tools you used." className="md:col-span-2"><Textarea rows={3} maxLength={1500} value={v.summary ?? ''} onChange={(e) => set({ summary: e.target.value })} /></Field>
        </div></details>
      </Card>
      <AccentCard tone="marigold" className="h-fit">
        <div className="mb-2 font-semibold">Then 8 quick questions</div>
        <p className="mb-3 text-body-sm">Mostly tap to choose. No typing is required. We only ask a follow-up if your answer needs clarification.</p>
        <ul className="mb-4 flex list-disc flex-col gap-1 pl-5 text-body-sm"><li>There are no right answers and no score.</li><li>Pick what fits you today; add a note if an option misses something.</li><li>You review the suggestions before anything changes on your preferences.</li></ul>
        <Button variant="primary" icon={<Play className="size-4" />} loading={starting} onClick={() => onStart({ ...v, currentRoleSlug: v.situation === 'tech' ? v.currentRoleSlug : null, currentTitle: v.currentTitle?.trim(), summary: v.summary?.trim() })}>Continue</Button>
        {error && <p className="mt-2 text-body-sm">{error.message}</p>}
      </AccentCard>
    </div>
  );
}

function BackgroundSummary({ b }: { b: Background }) {
  const meta = useMeta();
  const role = meta.data?.roles.find((r) => r.slug === b.currentRoleSlug)?.name;
  const facts = [SITUATIONS.find(([k]) => k === b.situation)?.[1], role, b.currentTitle, b.yearsExperience != null ? `${b.yearsExperience} years of experience` : null, b.education ? EDUCATION.find(([k]) => k === b.education)?.[1] : null].filter(Boolean);
  return (
    <Card className="mb-4">
      <div className="mb-2 font-semibold">Your background</div>
      <div className="flex flex-wrap gap-1.5">{facts.map((f) => <Pill key={f}>{f}</Pill>)}</div>
      {b.summary && <p className="mt-2 text-body-sm text-ink-2">{b.summary}</p>}
      <p className="mt-2 text-caption text-muted">Saved to your profile — <Link to="/matching" className="underline">matching</Link> uses it to count transferable skills.</p>
    </Card>
  );
}

function ChoiceList({ options, value, onChange }: { options: NonNullable<Msg['options']>; value: string[]; onChange: (v: string[]) => void }) {
  const single = options.maxSelect === 1;
  const exclusive = (key: string) => ['unsure', 'none', 'no-project'].includes(key);
  const toggle = (key: string) => {
    if (single) { onChange([key]); return; }
    if (value.includes(key)) { onChange(value.filter((k) => k !== key)); return; }
    if (exclusive(key)) { onChange([key]); return; }
    const concrete = value.filter((k) => !exclusive(k));
    if (concrete.length < options.maxSelect) onChange([...concrete, key]);
  };
  return (
    <div role={single ? 'radiogroup' : 'group'} className="grid gap-2 sm:grid-cols-2">
      {options.choices.map((c) => {
        const chosen = value.includes(c.key);
        const full = !single && !chosen && !exclusive(c.key) && value.length >= options.maxSelect;
        return (
          <label key={c.key} className={cx('flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2 text-body-sm transition-colors', chosen ? 'border-primary bg-primary-soft' : 'border-line hover:border-primary/40', full && 'cursor-not-allowed opacity-50')}>
            <input type={single ? 'radio' : 'checkbox'} name="discovery-choice" className="mt-0.5" checked={chosen} disabled={full} onChange={() => toggle(c.key)} />{c.label}
          </label>
        );
      })}
    </div>
  );
}

function TopicProgress({ topics }: { topics: Topic[] }) {
  return (
    <Card className="h-fit">
      <div className="mb-3 text-body-sm font-semibold">Coverage</div>
      <ul className="flex flex-col gap-2">{topics.map((t) => <li key={t.key} className="flex items-center gap-2 text-body-sm"><span className={cx('flex size-4 items-center justify-center rounded-full border', t.covered ? 'border-teal bg-teal text-white' : 'border-line')}>{t.covered && <Check className="size-3" />}</span><span className={cx(t.covered && 'text-muted')}>{t.label}</span></li>)}</ul>
    </Card>
  );
}

const toneOf = (v: number | null) => (v == null ? { soft: 'bg-surface-2 text-muted', bar: 'bg-white/30', ink: 'text-muted', stroke: 'var(--cp-line)' }
  : v >= 80 ? { soft: 'bg-success-soft text-success', bar: 'bg-[#2fb383] dark:bg-[#4dab9a]', ink: 'text-success', stroke: 'var(--cp-success)' }
  : v >= 70 ? { soft: 'bg-primary-soft text-primary-ink', bar: 'bg-[#7e93f0] dark:bg-[#5a6fe0]', ink: 'text-primary-ink', stroke: 'var(--cp-primary)' }
  : { soft: 'bg-accent-soft text-accent-ink', bar: 'bg-marigold', ink: 'text-accent-ink', stroke: 'var(--cp-marigold)' });
const verdict = (v: number) => (v >= 80 ? 'Strong, interview‑ready' : v >= 70 ? 'Solid, nearly interview‑ready' : v >= 55 ? 'Getting there' : 'Early days, keep practising');
const rubricBar = (v: number) => (v >= 75 ? 'bg-success' : v >= 65 ? 'bg-primary' : 'bg-marigold');

function ScoreRing({ value }: { value: number }) {
  const c = 2 * Math.PI * 44;
  return (
    <svg width="104" height="104" viewBox="0 0 104 104" role="img" aria-label={`Overall score ${value} of 100`} className="shrink-0">
      <circle cx="52" cy="52" r="44" fill="none" stroke="var(--cp-surface-2)" strokeWidth="10" />
      <circle cx="52" cy="52" r="44" fill="none" stroke={toneOf(value).stroke} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(c * value) / 100} ${c}`} transform="rotate(-90 52 52)" />
      <text x="52" y="60" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontWeight="800" fontSize="28" fill="var(--cp-ink)">{value}</text>
    </svg>
  );
}

function ReportView({ d }: { d: Detail }) {
  const r = d.report;
  const s = d.session;
  const apply = useAction(() => api.post('/profile/apply-discovery', { interests: r?.profileSuggestions?.interests, workValues: r?.profileSuggestions?.workValues, taskAffinity: r?.profileSuggestions?.taskAffinity }), [['profile'], ['matching']]);
  const recording = useRecording(s.id);
  const [sel, setSel] = useState(0);
  const pairs = d.messages.filter((m) => m.speaker === 'interviewer').map((q) => ({ q, a: d.messages.find((m) => m.seq === q.seq + 1) }));
  const questionnaire = pairs.some((p) => p.q.options);
  const heading = `${d.role?.name ?? d.job?.title ?? 'Mock interview'} · ${label(s.roundType)} round`;
  const when = s.startedAt ? new Date(s.startedAt) : null;
  const takes = recording.takes;
  const rec = takes[0] ?? null;
  const metaLine = [when && when.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), when && when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }), rec ? (takes.some((r) => r.kind === 'video') ? 'Video + audio' : 'Audio') : s.answerMode !== 'text' ? `${s.answerMode === 'video' ? 'Video' : 'Voice'}, not recorded` : 'Text answers'].filter(Boolean).join(' · ');

  if (!r) return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-[30px] font-extrabold tracking-[-0.025em] md:text-[34px]">{heading}</h1>
      <Notice tone="warn">This session was abandoned before a report was generated.</Notice>
    </div>
  );

  if (questionnaire) return <DiscoveryReport d={d} apply={apply} />;

  const rows = pairs.map(({ q, a }, i) => {
    const fb = r.questionFeedback.find((f) => f.question === q.content);
    const ev = a?.evaluation ?? null;
    const tip = r.coaching?.questionTips.find((t) => t.index === i + 1);
    const mainNo = pairs.filter((p) => p.q.kind !== 'follow_up' && p.q.seq <= q.seq).length;
    const score = fb?.score ?? (ev ? Math.round(ev.score * 100) : null);
    const topic = fb?.topic ?? s.blueprint.topics.find((t) => t.key === q.topicKey)?.label ?? 'Question';
    const words = a?.content.trim().split(/\s+/).filter(Boolean).length ?? 0;
    return {
      q, a, fb, ev, tip, score, topic, words,
      tag: q.kind === 'follow_up' ? `Q${mainNo} follow‑up` : `Q${mainNo}`,
      good: ev?.strengths.join(' ') || fb?.feedback || 'No clear strengths were identified for this answer.',
      improve: tip?.tip || ev?.gaps.join(' ') || 'Add one concrete example with a measurable result.',
      structure: tip?.betterStructure || (q.idealPoints?.length ? `A strong answer would cover: ${q.idealPoints.join(' · ')}` : ''),
      caption: (fb?.answerExcerpt || a?.content || '').slice(0, 110),
    };
  });
  const cur = rows[Math.min(sel, rows.length - 1)];
  const segs = recordingSegments(takes, rows.map((x) => x.q.id));
  const aiGraded = rows.some((x) => x.ev?.method?.startsWith('ai'));
  const grader = r.coaching?.generatedBy ?? rows.find((x) => x.ev?.method)?.ev?.method ?? null;
  const overall = Math.round(r.overallScore);
  const gradedBy = aiGraded ? `AI graded${grader ? ` (${grader.replace(/^ai[:\s-]*/i, '')})` : ''}` : 'Heuristic grading';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-2 text-body-sm text-muted">{metaLine} · {gradedBy}{d.job?.isDemo && <DemoBadge />}</span>
          <h1 className="font-display text-[30px] leading-tight font-extrabold tracking-[-0.025em] md:text-[34px]">{heading}</h1>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {takes.length === 1 && <Button variant="outline" icon={<Download className="size-[18px]" />} onClick={() => recording.download(takes[0])}>Download</Button>}
          {rec && <Button variant="outline" icon={<Trash2 className="size-[18px]" />} onClick={() => void recording.remove()}>Delete recording</Button>}
          <ButtonLink to={`/interviews/new?mode=focused${d.role ? `&role=${d.role.slug}` : ''}&round=${s.roundType}`} variant="primary" icon={<Target className="size-[18px]" />}>Practise weak spots</ButtonLink>
        </div>
      </div>
      {r.caveats.map((c) => <Notice key={c} tone="warn">{c}</Notice>)}

      <section aria-label="Summary" className="card flex flex-wrap items-center gap-8 rounded-[24px] px-5 py-6 sm:px-7">
        <div className="flex flex-[1_1_300px] items-center gap-[18px]">
          <ScoreRing value={overall} />
          <div className="flex flex-col gap-1.5">
            <span className="font-display text-[22px] font-bold">{verdict(overall)}</span>
            {r.comparison && <span className="text-body-sm text-muted">{r.comparison.delta >= 0 ? '+' : ''}{r.comparison.delta} since your <Link to={`/interviews/${r.comparison.previousSessionId}`} className="underline underline-offset-2">last {label(s.roundType).toLowerCase()} round</Link></span>}
          </div>
        </div>
        <div className="grid min-w-0 flex-[2_1_420px] grid-cols-1 gap-x-10 gap-y-[18px] sm:grid-cols-2">
          {r.rubricBreakdown.map((b) => (
            <div key={b.criterion} className="flex flex-col gap-2">
              <div className="flex justify-between gap-3 text-body-sm font-medium"><span>{b.criterion}</span><span className="font-bold tabular-nums">{b.score}</span></div>
              <span className="block h-2 rounded-full bg-surface-2"><span className={cx('block h-2 rounded-full', rubricBar(b.score))} style={{ width: `${b.score}%` }} /></span>
            </div>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
          <ReplayPlayer recording={recording} questionIds={rows.map((x) => x.q.id)} labels={rows.map((x) => `${x.tag} · ${x.topic}`)} tones={rows.map((x) => toneOf(x.score).bar)} caption={cur?.caption} selected={sel} onSelect={setSel} />
          {!rec && s.answerMode !== 'text' && <Notice>No recording was saved for this session in this browser, so only the transcript and feedback are shown.</Notice>}
          {cur && (
            <section aria-label="Feedback for this answer" className="card flex flex-col gap-[18px] rounded-[24px] p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex max-w-[720px] flex-col gap-1.5">
                  <span className="text-[13px] font-bold text-primary-ink">{cur.tag.replace('Q', 'Question ')} · {cur.topic}</span>
                  <h2 className="font-display text-[20px] leading-[1.35] font-bold">{cur.q.content}</h2>
                </div>
                {cur.score != null && <span className={cx('rounded-full px-3.5 py-1.5 font-display text-[18px] font-extrabold', toneOf(cur.score).soft)}>{cur.score}/100</span>}
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3.5">
                <div className="flex flex-col gap-1.5 rounded-[16px] bg-success-soft p-4"><span className="font-bold text-success">What went well</span><span className="leading-normal">{cur.good}</span></div>
                <div className="flex flex-col gap-1.5 rounded-[16px] bg-accent-soft p-4"><span className="font-bold text-accent-ink">Try next time</span><span className="leading-normal">{cur.improve}</span></div>
              </div>
              {cur.structure && <div className="flex flex-col gap-2 rounded-[16px] bg-surface-2 p-4"><span className="font-bold">Stronger structure</span><span className="leading-[1.6] text-muted">{cur.structure}</span></div>}
              <details className="rounded-[16px] border border-line p-4">
                <summary className="cursor-pointer font-semibold">Your answer{cur.a?.inputMode === 'voice' && <span className="ml-2 text-caption font-normal text-muted">transcribed from voice</span>}</summary>
                {cur.a?.content ? <p className="mt-2 text-body-sm leading-relaxed whitespace-pre-wrap text-ink-2">{cur.a.content}</p> : <p className="mt-2 text-body-sm text-muted">Not answered.</p>}
                {cur.fb && cur.fb.quotes.length > 0 && <div className="mt-2 flex flex-col gap-1">{cur.fb.quotes.map((qt) => <div key={qt} className="flex items-start gap-1.5 text-caption text-muted italic"><Quote className="size-3 shrink-0" />“{qt}”</div>)}</div>}
              </details>
            </section>
          )}
          {r.coaching && (
            <section className="flex flex-col gap-2 rounded-[24px] bg-primary-soft p-6">
              <div className="flex items-center gap-2 font-bold text-primary-ink"><Sparkles className="size-4" />Coach’s summary <span className="text-caption font-normal text-muted">· does not change your score</span></div>
              <p className="leading-relaxed">{r.coaching.summary}</p>
              {r.coaching.nextFocus.length > 0 && <div className="flex flex-wrap items-center gap-1.5 text-body-sm">Focus next: {r.coaching.nextFocus.map((f) => <Pill key={f} tone="blue">{f}</Pill>)}</div>}
            </section>
          )}
          {r.profileSuggestions && <ProfileSuggestions r={r} apply={apply} />}
        </div>

        <aside aria-label="Questions" className="card flex min-w-0 flex-[1_1_320px] flex-col gap-2 rounded-[24px] p-5">
          <h2 className="mb-1.5 font-display text-[17px] font-bold">Questions</h2>
          {rows.map((x, i) => {
            const on = i === sel;
            const seg = segs.find((x) => x.row === i);
            return (
              <button key={x.q.id} onClick={() => setSel(i)} aria-pressed={on} className={cx('flex min-h-16 cursor-pointer items-center gap-3 rounded-[14px] border-2 px-3 py-2.5 text-left text-[15px]', on ? 'border-primary bg-primary-soft' : 'border-transparent bg-surface hover:bg-surface-2')}>
                <span className={cx('inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] text-[13px] font-extrabold', toneOf(x.score).soft)}>{x.score ?? '–'}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-semibold">{x.tag} · {x.topic}</span>
                  <span className="text-[13px] text-muted">{seg ? `${takes.length > 1 ? `Part ${seg.take} · ` : ''}${fmtTime(seg.t)} · ${fmtTime(seg.end - seg.t)}` : `${x.words} words`}</span>
                </span>
                <Play className="size-4 shrink-0 fill-current text-muted" aria-hidden />
              </button>
            );
          })}
          {r.learningTasks.length > 0 && (
            <div className="mt-2 flex flex-col gap-2 rounded-[16px] bg-primary-soft p-4">
              <span className="font-bold text-primary-ink">Recommended for your learning plan</span>
              <span className="text-body-sm leading-normal">{r.learningTasks.map((t) => t.title).join(' · ')}</span>
              <Link to="/learning" className="text-body-sm font-semibold text-primary-ink">Open learning plan →</Link>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function ProfileSuggestions({ r, apply }: { r: Report; apply: { isPending: boolean; isSuccess: boolean; mutate: (v: undefined) => void } }) {
  const p = r.profileSuggestions!;
  return (
    <Card className="rounded-[24px]">
      <div className="mb-2 font-display text-[17px] font-bold">Suggested profile updates</div>
      <p className="mb-3 text-body-sm text-muted">Extracted from what you said — review before applying.</p>
      <div className="flex flex-wrap gap-1.5 text-body-sm">{p.interests.map((i) => <Pill key={i} tone="blue">{i}</Pill>)}{p.workValues.map((v) => <Pill key={v} tone="yellow">{v}</Pill>)}{Object.entries(p.taskAffinity).map(([k, v]) => <Pill key={k}>{k}: {v}/5</Pill>)}</div>
      {p.constraints.length > 0 && <ul className="mt-3 list-disc pl-5 text-body-sm text-ink-2">{p.constraints.map((c) => <li key={c}>{c}</li>)}</ul>}
      <div className="mt-4 flex items-center gap-3"><Button variant="primary" loading={apply.isPending} onClick={() => apply.mutate(undefined)}>Apply to my profile</Button>{apply.isSuccess && <span className="text-body-sm font-semibold text-success">Applied — <Link to="/matching" className="underline">see role matches</Link></span>}</div>
    </Card>
  );
}

/** Career discovery (multiple choice) keeps a simpler report: insights, suggested profile updates and the answers. */
function DiscoveryReport({ d, apply }: { d: Detail; apply: { isPending: boolean; isSuccess: boolean; mutate: (v: undefined) => void } }) {
  const r = d.report!;
  const pairs = d.messages.filter((m) => m.speaker === 'interviewer').map((q) => ({ q, a: d.messages.find((m) => m.seq === q.seq + 1) }));
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <span className="text-body-sm font-semibold text-primary-ink">Career discovery</span>
        <h1 className="font-display text-[30px] font-extrabold tracking-[-0.025em] md:text-[34px]">Your discovery results</h1>
      </header>
      {r.caveats.map((c) => <Notice key={c} tone="warn">{c}</Notice>)}
      {d.session.blueprint.context.background && <BackgroundSummary b={d.session.blueprint.context.background} />}
      {r.profileSuggestions && <DiscoverySummary suggestions={r.profileSuggestions} />}
      {r.profileSuggestions && <ProfileSuggestions r={r} apply={apply} />}
      <section className="flex flex-col gap-3">
        <h2 className="font-display text-[19px] font-bold">Your answers</h2>
        {pairs.map(({ q, a }) => (
          <Card key={q.id} className="rounded-[20px]">
            <p className="mb-3 font-semibold">{q.content}</p>
            {a?.choices && <div className="mb-2 flex flex-wrap gap-1.5">{a.choices.map((k) => <Pill key={k} tone="blue">{q.options?.choices.find((c) => c.key === k)?.label ?? k}</Pill>)}</div>}
            {a ? a.content && <p className="rounded-[12px] bg-surface-2 p-3 text-body-sm whitespace-pre-wrap">{a.content}</p> : <p className="text-body-sm text-muted">Not answered.</p>}
          </Card>
        ))}
      </section>
    </div>
  );
}

interface DiscoveryInsights {
  interests: string[]; taskAffinity: Record<string, number>; goals: string;
  topMatches?: { slug: string; name: string; reasons: string[]; potentialGaps: string[]; trial: string }[];
  selfReportedStrengths?: string[]; enjoyedActivities?: string[];
}

function DiscoverySummary({ suggestions: s }: { suggestions: DiscoveryInsights }) {
  const [trial, setTrial] = useState<string | null>(null);
  return <div className="mb-8 flex flex-col gap-5">
    <Section title="Top 3 Career Matches" description="Possible directions based on your stated preferences. These are starting points for exploration; they do not establish job readiness.">
      {s.topMatches?.length ? <div className="grid gap-3 md:grid-cols-3">{s.topMatches.map((m, i) => <Card key={m.slug}>
        <div className="text-caption text-muted">Direction {i + 1}</div><h3 className="mt-1 font-semibold">{m.name}</h3>
        <ul className="mt-3 flex list-disc flex-col gap-2 pl-4 text-body-sm text-ink-2">{m.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        <div className="mt-4 flex flex-wrap gap-2"><ButtonLink to={`/atlas/${m.slug}`} variant="ghost">Explore role</ButtonLink><Button variant="text" onClick={() => setTrial(trial === m.slug ? null : m.slug)}>Try a Career Trial</Button></div>
        {trial === m.slug && <div className="mt-3 rounded-md bg-surface-2 p-3 text-body-sm"><b>Small career trial</b><p className="mt-1">Try a small, simulated version of this responsibility: {m.trial}.</p><p className="mt-2 text-caption text-muted">Write down what you enjoyed, what felt draining and what you would need to learn. This explores interest and does not verify a skill.</p></div>}
      </Card>)}</div> : <Notice>There is not enough preference information to suggest three roles yet. Explore the Career Atlas or add more answers before choosing a direction.</Notice>}
    </Section>
    <div className="grid gap-4 md:grid-cols-2">
      <Card><h3 className="mb-3 font-semibold">Strengths & Interests</h3><div className="mb-2 text-caption text-muted">Self-reported strengths · not verified</div>{s.selfReportedStrengths?.length ? <ul className="list-disc pl-5 text-body-sm">{s.selfReportedStrengths.map((v) => <li key={v}>{v}</li>)}</ul> : <p className="text-body-sm text-muted">No strengths identified yet.</p>}<div className="mt-4 mb-2 text-caption text-muted">Work you said you enjoy</div><div className="flex flex-wrap gap-1.5">{Object.entries(s.taskAffinity).filter(([, rating]) => rating >= 4).map(([task]) => <Pill key={task} tone="blue">{task}</Pill>)}</div>{s.goals && <p className="mt-4 text-body-sm"><b>Your direction:</b> {s.goals}</p>}</Card>
      <Card><h3 className="mb-2 font-semibold">Potential Skill Gaps</h3><p className="mb-3 text-body-sm text-muted">These role requirements need further assessment. A missing assessment does not mean you lack the skill.</p><ul className="flex flex-col gap-3">{s.topMatches?.map((m) => <li key={m.slug} className="text-body-sm"><b>{m.name}</b><div className="mt-1 flex flex-wrap gap-1.5">{m.potentialGaps.map((g) => <Pill key={g}>{g} · assess</Pill>)}</div></li>)}</ul><ButtonLink to="/assessments" variant="ghost" className="mt-4">Take a Skill Assessment</ButtonLink></Card>
    </div>
    <Notice><b>Next Step:</b> Explore a suggested role, try its small Career Trial, or take a Skill Assessment before deciding on a learning plan.</Notice>
  </div>;
}
