import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, EyeOff, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button, cx, ErrorState, Field, fmtDate, Input, Loading, Notice, PageHeader, Select } from '../components/ui';
import { AccountSettings } from '../components/AccountSettings';
import { formatFromStyle, LEARNING_FORMATS, type LearningFormat } from '../components/LearningFormatPicker';
import { loadDefaultRecordMode, saveDefaultRecordMode, type RecordMode } from '../components/VoiceInterview';
import { api, download } from '../lib/api';
import { useAction, useDisplayPrefs, useMe, useTheme, type TextSize, type Theme } from '../lib/hooks';
import { deleteRecording, listRecordings, type StoredRecording } from '../lib/recordings';
import type { Profile, ProfileResponse } from '../lib/types';

const L = { bg: '#f7f6f3', ink: '#16161d', card: '#ffffff', btn: '#3451d1' };
const D = { bg: '#191919', ink: '#e3e2e0', card: '#2a2a2a', btn: '#5a6fe0' };
const THEMES: { id: Theme; name: string; a: typeof L; b: typeof L }[] = [
  { id: 'light', name: 'Light', a: L, b: L },
  { id: 'dark', name: 'Dark', a: D, b: D },
  { id: 'system', name: 'System', a: L, b: D },
];
const SIZES: { id: TextSize; label: string; fs: string }[] = [{ id: 'small', label: 'Small', fs: 'text-[13px]' }, { id: 'default', label: 'Default', fs: 'text-[15px]' }, { id: 'large', label: 'Large', fs: 'text-[17px]' }];
const card = 'card flex flex-col rounded-[24px] p-6';
const h2 = 'font-display text-[19px] font-bold';
const row = 'flex flex-wrap items-center gap-3 rounded-[16px] bg-canvas p-3.5';
const mb = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(0)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

function Half({ c }: { c: typeof L }) {
  return (
    <span className="flex flex-1 flex-col gap-1.5 p-2.5" style={{ background: c.bg }}>
      <span className="h-2 w-1/2 rounded-[3px]" style={{ background: c.ink }} />
      <span className="h-[22px] rounded-[6px]" style={{ background: c.card }} />
      <span className="h-2.5 w-2/5 rounded-[4px]" style={{ background: c.btn }} />
    </span>
  );
}

export default function Settings() {
  const me = useMe();
  const { theme, setTheme } = useTheme();
  const { prefs, update } = useDisplayPrefs();
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState('');
  const [askDelete, setAskDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showRecs, setShowRecs] = useState(false);
  const recs = useQuery({ queryKey: ['recordings'], queryFn: listRecordings });
  const del = async () => {
    setDeleting(true);
    await api.del('/me');
    qc.clear();
    window.location.href = '/';
  };
  const recBytes = (recs.data ?? []).reduce((s, r) => s + r.blob.size, 0);
  // One row per interview; a session can hold several recording parts.
  const sessions = [...(recs.data ?? []).reduce((m, r) => m.set(r.sessionId, [...(m.get(r.sessionId) ?? []), r]), new Map<number, StoredRecording[]>())];

  return (
    <div className="flex max-w-[900px] flex-col gap-6">
      <PageHeader eyebrow="Settings" title="Settings" />

      <AccountSettings />

      <section aria-label="Appearance" className={cx(card, 'gap-[18px]')}>
        <div className="flex flex-col gap-1"><h2 className={h2}>Appearance</h2><span className="text-muted">Pick a theme. System follows your device.</span></div>
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
          {THEMES.map((th) => {
            const on = theme === th.id;
            return (
              <button key={th.id} role="radio" aria-checked={on} onClick={() => setTheme(th.id)} className={cx('flex cursor-pointer flex-col gap-2.5 rounded-[18px] border-2 bg-canvas p-3 text-left text-[15px] font-semibold', on ? 'border-primary' : 'border-line')}>
                <span className="flex h-[92px] overflow-hidden rounded-[12px] border border-line" aria-hidden><Half c={th.a} /><Half c={th.b} /></span>
                <span className="flex items-center gap-2"><span className={cx('inline-flex size-[18px] items-center justify-center rounded-full border-2', on ? 'border-primary' : 'border-line')}><span className={cx('size-2 rounded-full', on && 'bg-primary')} /></span>{th.name}</span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex flex-col gap-2">
            <span className="font-semibold">Text size</span>
            <div role="radiogroup" aria-label="Text size" className="inline-flex rounded-[12px] bg-surface-2 p-1">
              {SIZES.map((s) => <button key={s.id} role="radio" aria-checked={prefs.textSize === s.id} onClick={() => update({ textSize: s.id })} className={cx('h-[38px] cursor-pointer rounded-[9px] px-4 font-semibold', s.fs, prefs.textSize === s.id ? 'bg-surface' : 'bg-transparent')}>{s.label}</button>)}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button role="switch" aria-checked={prefs.reduceMotion} aria-labelledby="motion-label" onClick={() => update({ reduceMotion: !prefs.reduceMotion })} className={cx('inline-flex h-7 w-12 cursor-pointer rounded-full p-[3px]', prefs.reduceMotion ? 'justify-end bg-primary' : 'justify-start bg-line')}><span className="size-[22px] rounded-full bg-white" /></button>
            <span className="flex flex-col"><span id="motion-label" className="font-semibold">Reduce motion</span><span className="text-[13px] text-muted">Fewer animations and no waveform movement</span></span>
          </div>
        </div>
      </section>

      <PreferenceSettings />

      <AiProviderSettings />

      <section aria-label="Your data" className={cx(card, 'gap-3.5')}>
        <h2 className={h2}>Your data</h2>
        <div className={row}>
          <span className="flex flex-[1_1_240px] flex-col"><span className="font-semibold">Export everything</span><span className="text-[13px] text-muted">Profile, evidence, assessments, interviews, plans, CVs and applications as JSON</span></span>
          <Button variant="outline" className="min-h-[42px] text-body-sm" icon={<Download className="size-4" />} onClick={() => download('/me/export', 'careerpilot-data.json')}>Export</Button>
        </div>
        <div className={cx(row, 'flex-col items-stretch')}>
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex flex-[1_1_240px] flex-col"><span className="font-semibold">Interview recordings</span><span className="text-[13px] text-muted">{sessions.length ? `${sessions.length} interview${sessions.length === 1 ? '' : 's'} recorded · ${mb(recBytes)} · kept in this browser until you delete them` : 'None yet · recordings stay in this browser and are never uploaded'}</span></span>
            <Button variant="outline" className="min-h-[42px] text-body-sm" disabled={!recs.data?.length} aria-expanded={showRecs} onClick={() => setShowRecs(!showRecs)}>{showRecs ? 'Done' : 'Manage'}</Button>
          </div>
          {showRecs && sessions.map(([sessionId, parts]) => (
            <div key={sessionId} className="flex flex-wrap items-center gap-3 rounded-[12px] border border-line bg-surface px-3 py-2 text-body-sm">
              <span className="flex-1"><Link to={`/interviews/${sessionId}`} className="font-semibold hover:text-primary-ink">Interview #{sessionId}</Link> <span className="text-muted">· {parts.some((r) => r.kind === 'video') ? 'video' : 'audio'}{parts.length > 1 ? ` · ${parts.length} parts` : ''} · {Math.max(1, Math.round(parts.reduce((n, r) => n + r.durationSec, 0) / 60))} min · {mb(parts.reduce((n, r) => n + r.blob.size, 0))} · {fmtDate(parts[0].createdAt)}</span></span>
              <button onClick={async () => { await deleteRecording(sessionId); recs.refetch(); }} className="inline-flex cursor-pointer items-center gap-1 text-caption font-semibold text-vermillion"><Trash2 className="size-3.5" />Delete</button>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-3 rounded-[16px] border border-rec-soft p-3.5 dark:border-[#5a2a2a]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex flex-[1_1_240px] flex-col"><span className="font-semibold text-vermillion">Delete account</span><span className="text-[13px] text-muted">Removes all data permanently, including private job imports. You will be asked to type your email.</span></span>
            {!askDelete && <button onClick={() => setAskDelete(true)} className="h-[42px] cursor-pointer rounded-[12px] bg-rec-soft px-4 text-body-sm font-bold text-vermillion">Delete account</button>}
          </div>
          {askDelete && (
            <div className="flex flex-col gap-2 md:flex-row md:items-end">
              <Field label={`Type ${me.data?.email ?? 'your email'} to confirm`} className="md:w-96"><Input value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
              <Button variant="text" onClick={() => { setAskDelete(false); setConfirm(''); }}>Cancel</Button>
              <Button variant="danger" icon={<Trash2 className="size-4" />} disabled={confirm !== me.data?.email} loading={deleting} onClick={del}>Delete everything</Button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

const fieldLbl = 'flex flex-col gap-1.5 text-[13px] font-semibold text-muted';

const RECORD_OPTIONS: [RecordMode, string][] = [['video', 'Video + audio'], ['audio', 'Audio only'], ['none', 'Don’t record']];
const STYLE_FOR_FORMAT: Record<LearningFormat, string> = { docs: 'reading', youtube: 'video', project: 'project' };
const MARKET_OPTIONS = [['vietnam', 'Vietnam'], ['singapore', 'Singapore'], ['japan', 'Japan'], ['remote', 'Remote'], ['global', 'Global']] as const;
type Prefs = Pick<Profile, 'preferredLanguage' | 'markets' | 'weeklyLearningHours' | 'learningStyle'>;

/** Profile-backed defaults, saved as soon as they change (same PATCH /profile the Profile page uses). */
function PreferenceSettings() {
  const q = useQuery({ queryKey: ['profile'], queryFn: () => api.get<ProfileResponse>('/profile') });
  const [hours, setHours] = useState<string | null>(null);
  const [rec, setRec] = useState<RecordMode>(() => loadDefaultRecordMode() ?? 'video');
  const save = useAction((patch: Partial<Prefs>) => api.patch('/profile', patch), [['profile'], ['dashboard'], ['matching'], ['jobs']]);
  if (q.isLoading) return <Loading rows={2} />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} />;
  const p = q.data!.profile;
  const h = hours ?? p.weeklyLearningHours?.toString() ?? '';
  const commitHours = () => { if (hours == null) return; const n = hours === '' ? null : Math.min(80, Math.max(1, Number(hours))); setHours(null); if (n !== p.weeklyLearningHours) save.mutate({ weeklyLearningHours: n }); };
  const status = save.isPending ? <span className="text-body-sm text-muted">Saving…</span> : save.isSuccess ? <span className="text-body-sm font-semibold text-success">Saved</span> : null;

  return (
    <>
      <section aria-label="Language and region" className={cx(card, 'gap-4')}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1"><h2 className={h2}>Language &amp; region</h2><span className="text-muted">Used for your CVs, mock interviews and the job markets you see.</span></div>
          {status}
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
          <label className={fieldLbl}>Content language<Select className="h-[46px] bg-canvas text-[15px]" value={p.preferredLanguage} onChange={(e) => save.mutate({ preferredLanguage: e.target.value })}><option value="en">English</option><option value="vi">Tiếng Việt</option></Select></label>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-muted">Job markets</span>
          <div role="group" aria-label="Job markets" className="flex flex-wrap gap-2">
            {MARKET_OPTIONS.map(([k, l]) => {
              const on = p.markets.includes(k);
              return <button key={k} type="button" aria-pressed={on} onClick={() => save.mutate({ markets: on ? p.markets.filter((m) => m !== k) : [...p.markets, k] })} className={cx('h-10 cursor-pointer rounded-full border px-3.5 text-body-sm font-semibold', on ? 'border-primary bg-primary-soft text-primary-ink' : 'border-line bg-surface text-ink')}>{l}</button>;
            })}
          </div>
        </div>
        {save.error && <p className="text-body-sm text-vermillion">{(save.error as Error).message}</p>}
      </section>

      <section aria-label="Learning and interviews" className={cx(card, 'gap-4')}>
        <div className="flex flex-col gap-1"><h2 className={h2}>Learning &amp; interviews</h2><span className="text-muted">Defaults for new learning plans. You can change them per plan.</span></div>
        <div className="flex flex-wrap gap-6">
          <label className={cx(fieldLbl, 'flex-[0_1_220px]')}>Hours a week for learning<Input type="number" min={1} max={80} className="h-[46px] bg-canvas text-[15px]" value={h} onChange={(e) => setHours(e.target.value)} onBlur={commitHours} onKeyDown={(e) => e.key === 'Enter' && commitHours()} /></label>
          <div className="flex flex-[1_1_360px] flex-col gap-2">
            <span className="text-[13px] font-semibold text-muted">How you prefer to learn</span>
            <div role="radiogroup" aria-label="Preferred learning format" className="flex flex-wrap gap-2">
              {LEARNING_FORMATS.map((fm) => {
                const on = formatFromStyle(p.learningStyle) === fm.value;
                return <button key={fm.value} type="button" role="radio" aria-checked={on} onClick={() => save.mutate({ learningStyle: STYLE_FOR_FORMAT[fm.value] })} className={cx('h-11 cursor-pointer rounded-[12px] border-2 px-4 text-body-sm font-semibold', on ? 'border-primary bg-primary-soft text-primary-ink' : 'border-line bg-surface text-ink')}>{fm.label}</button>;
              })}
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-muted">Record mock interviews as</span>
          <div role="radiogroup" aria-label="Interview recording" className="inline-flex flex-wrap self-start rounded-[12px] bg-surface-2 p-1">
            {RECORD_OPTIONS.map(([m, l]) => <button key={m} type="button" role="radio" aria-checked={rec === m} onClick={() => { saveDefaultRecordMode(m); setRec(m); }} className={cx('h-[38px] cursor-pointer rounded-[9px] px-4 text-body-sm font-semibold text-ink', rec === m && 'bg-surface shadow-nav')}>{l}</button>)}
          </div>
          <span className="text-caption text-muted">Saved in this browser, where your recordings are kept. You can still change it before each interview.</span>
        </div>
      </section>
    </>
  );
}

interface AiSettings {
  source: 'user' | 'server' | 'none';
  user: { provider: string; model: string; baseUrl: string; keyHint: string; updatedAt: string } | null;
  server: { provider: string; model: string | null; configured: boolean };
  providers: { key: 'openai' | 'deepseek' | 'openai-compatible'; label: string; defaultBaseUrl: string; defaultModel: string; models: string[] }[];
}

function AiProviderSettings() {
  const q = useQuery({ queryKey: ['ai-settings'], queryFn: () => api.get<AiSettings>('/settings/ai') });
  const [form, setForm] = useState<{ provider: string; model: string; baseUrl: string; apiKey: string } | null>(null);
  const [showKey, setShowKey] = useState(false);
  const inv = [['ai-settings'], ['meta']];
  const save = useAction(() => api.put<AiSettings>('/settings/ai', { provider: f.provider, model: f.model || undefined, baseUrl: f.baseUrl || undefined, apiKey: f.apiKey || undefined }), inv, () => setForm((x) => (x ? { ...x, apiKey: '' } : x)));
  const test = useAction(() => api.post<{ ok: boolean; error?: string; provider: string; model: string | null; latencyMs: number }>('/settings/ai/test'), []);
  const remove = useAction(() => api.del<AiSettings>('/settings/ai'), inv, () => setForm(null));
  if (q.isLoading) return <Loading rows={2} />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} />;
  const d = q.data!;
  const f = form ?? { provider: d.user?.provider ?? 'deepseek', model: d.user?.model ?? '', baseUrl: d.user?.baseUrl ?? '', apiKey: '' };
  const preset = d.providers.find((p) => p.key === f.provider)!;
  const set = (patch: Partial<typeof f>) => setForm({ ...f, ...patch });
  const effective = d.source === 'user' ? `${d.user!.provider} · ${d.user!.model}` : d.source === 'server' ? `${d.server.provider} · ${d.server.model}` : null;
  const lbl = 'flex flex-col gap-1.5 text-[13px] font-semibold text-muted';
  const inp = 'h-[46px] bg-canvas text-[15px]';

  return (
    <section aria-label="AI provider" className={cx(card, 'gap-4')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1"><h2 className={h2}>AI provider</h2><span className="text-muted">Optional. Without a key, CareerPilot uses heuristic mode and labels results that way.</span></div>
        <span className={cx('rounded-full px-3 py-1.5 text-[13px] font-bold', effective ? 'bg-success-soft text-success' : 'bg-accent-soft text-accent-ink')}>{effective ? `Connected · ${effective}${d.source === 'server' ? ' (server)' : ''}` : 'Heuristic mode'}</span>
      </div>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
          <label className={lbl}>Provider<Select className={inp} value={f.provider} onChange={(e) => set({ provider: e.target.value, model: '', baseUrl: '' })}>{d.providers.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</Select></label>
          <label className={lbl}>Model
            <Input list="ai-models" className={inp} placeholder={preset.defaultModel || 'model-name'} value={f.model} onChange={(e) => set({ model: e.target.value })} />
            <datalist id="ai-models">{preset.models.map((m) => <option key={m} value={m} />)}</datalist>
          </label>
        </div>
        {f.provider === 'openai-compatible' && (
          <label className={lbl}>Base URL<Input type="url" className={inp} placeholder="https://your-gateway.example.com/v1" value={f.baseUrl} onChange={(e) => set({ baseUrl: e.target.value })} /><span className="font-medium">Public HTTPS endpoint ending in /v1.</span></label>
        )}
        <label className={lbl}>API key
          <span className="flex gap-2">
            <Input type={showKey ? 'text' : 'password'} autoComplete="off" spellCheck={false} aria-describedby="keyhelp" className={inp} placeholder={d.user ? d.user.keyHint : 'sk-…'} value={f.apiKey} onChange={(e) => set({ apiKey: e.target.value })} />
            <Button type="button" variant="outline" className="min-h-[46px] px-3" aria-label={showKey ? 'Hide key' : 'Show key'} onClick={() => setShowKey(!showKey)}>{showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</Button>
            <Button type="button" variant="primary" className="min-h-[46px]" loading={test.isPending} disabled={d.source === 'none'} onClick={() => test.mutate(undefined)}>Test connection</Button>
          </span>
          <span id="keyhelp" className="font-medium">Encrypted at rest and never sent back to your browser.{d.user ? ` Leave empty to keep your saved key (${d.user.keyHint}).` : ''}</span>
        </label>
        {(save.error || remove.error) && <p className="text-body-sm text-vermillion">{((save.error || remove.error) as Error).message}</p>}
        {test.data && (
          <Notice tone={test.data.ok ? 'info' : 'warn'}>
            {test.data.ok ? <>Connection works — {test.data.provider} · {test.data.model} responded in {test.data.latencyMs} ms.</> : <>Connection failed: {test.data.error}</>}
          </Notice>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {save.isSuccess && !save.isPending && <span className="text-body-sm font-semibold text-success">Saved</span>}
          {d.user && <Button type="button" variant="danger" loading={remove.isPending} onClick={() => window.confirm('Remove your saved key and use the server default?') && remove.mutate(undefined)}>Remove my key</Button>}
          <Button type="submit" variant="outline" loading={save.isPending} disabled={!d.user && !f.apiKey}>Save</Button>
        </div>
      </form>
      <p className="text-caption text-muted">AI handles language tasks only. Scores, verification rules, plan scheduling and permissions are computed by the backend. Requests are logged without their content. Usage is billed by your provider.</p>
    </section>
  );
}
