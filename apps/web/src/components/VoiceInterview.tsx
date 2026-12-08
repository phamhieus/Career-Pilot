import { Check, Download, Mic, MicOff, Pause, Play, RotateCcw, Video, VideoOff, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { appendChunk, beginTake, deleteRecording, finishTake, getRecordings, markLive, RECORDING_SAVED_EVENT, updateTake, type RecordingMarker, type StoredRecording } from '../lib/recordings';
import { Button, cx, Notice, Pill, ThemeToggle } from './ui';
import { getCtor, type SpeechRecognitionLike } from './VoiceTextarea';

/**
 * Voice mock interview: the interviewer reads each question aloud (speech synthesis), the answer is
 * transcribed live (Web Speech API) into an editable box, and the session can be recorded as video
 * or audio for replay. Media never leaves the browser; only the transcript is sent to the API.
 */

export type RecordMode = 'video' | 'audio' | 'none';
export interface VoicePrefs { mode: RecordMode; voiceURI: string | null; camera?: boolean }

const prefsKey = (id: number) => `cp-voice-${id}`;
/** Settings → "Record mock interviews as": the default for new sessions, kept in this browser like the recordings themselves. */
const DEFAULT_RECORD_KEY = 'cp-interview-record';
export function loadDefaultRecordMode(): RecordMode | null {
  try { const v = localStorage.getItem(DEFAULT_RECORD_KEY); return v === 'video' || v === 'audio' || v === 'none' ? v : null; } catch { return null; }
}
export function saveDefaultRecordMode(m: RecordMode) {
  try { localStorage.setItem(DEFAULT_RECORD_KEY, m); } catch { /* storage unavailable */ }
}
export function loadVoicePrefs(id: number): VoicePrefs | null {
  try { return JSON.parse(sessionStorage.getItem(prefsKey(id)) ?? 'null'); } catch { return null; }
}
function storeVoicePrefs(id: number, p: VoicePrefs) {
  try { sessionStorage.setItem(prefsKey(id), JSON.stringify(p)); } catch { /* storage unavailable */ }
}

const speechLang = (language: string) => (language === 'vi' ? 'vi-VN' : 'en-US');
export const fmtTime = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

// ---------------------------------------------------------------------------
// Media hooks
// ---------------------------------------------------------------------------

/** Camera + microphone stream. Lives in the session page so it survives the setup → live switch. */
export function useMediaSession() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const ref = useRef<MediaStream | null>(null);

  const request = useCallback(async (opts: { video: boolean; audioId?: string; videoId?: string }) => {
    setError(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, ...(opts.audioId ? { deviceId: { exact: opts.audioId } } : {}) },
        video: opts.video ? { width: { ideal: 1280 }, height: { ideal: 720 }, ...(opts.videoId ? { deviceId: { exact: opts.videoId } } : {}) } : false,
      });
      ref.current?.getTracks().forEach((t) => t.stop());
      ref.current = s;
      setStream(s);
      setMicOn(true);
      setCamOn(opts.video);
      return s;
    } catch (e) {
      setError(e instanceof DOMException && e.name === 'NotAllowedError'
        ? 'Camera or microphone access is blocked. Allow it from the icon in the address bar, then try again.'
        : 'Could not start your camera or microphone. Check that no other app is using it.');
      return null;
    }
  }, []);
  const setMic = useCallback((on: boolean) => { ref.current?.getAudioTracks().forEach((t) => { t.enabled = on; }); setMicOn(on); }, []);
  const setCam = useCallback((on: boolean) => { ref.current?.getVideoTracks().forEach((t) => { t.enabled = on; }); setCamOn(on); }, []);
  const stop = useCallback(() => { ref.current?.getTracks().forEach((t) => t.stop()); ref.current = null; setStream(null); }, []);
  useEffect(() => () => ref.current?.getTracks().forEach((t) => t.stop()), []);
  return { stream, error, micOn, camOn, hasVideo: !!stream?.getVideoTracks().length, request, setMic, setCam, stop };
}
export type MediaSession = ReturnType<typeof useMediaSession>;

/** Input level 0..1 from the stream's audio track (0 when muted). */
function useAudioLevel(stream: MediaStream | null) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!stream?.getAudioTracks().length) { setLevel(0); return; }
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);
    const id = window.setInterval(() => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) { const x = (v - 128) / 128; sum += x * x; }
      setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 5));
    }, 90);
    return () => { clearInterval(id); src.disconnect(); void ctx.close(); };
  }, [stream]);
  return level;
}

function useVoices(language: string) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const load = () => setVoices(synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith(language)));
    load();
    synth.addEventListener('voiceschanged', load);
    return () => synth.removeEventListener('voiceschanged', load);
  }, [language]);
  return voices;
}

function speak(text: string, language: string, voiceURI: string | null) {
  return new Promise<void>((resolve) => {
    const synth = window.speechSynthesis;
    if (!synth) { resolve(); return; }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = speechLang(language);
    const voice = synth.getVoices().find((v) => v.voiceURI === voiceURI);
    if (voice) u.voice = voice;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    synth.speak(u);
  });
}

/** Continuous recognition that restarts itself after silence until stopped; final phrases go to onFinal. */
function useSpeech(language: string, onFinal: (text: string) => void) {
  const supported = typeof window !== 'undefined' && !!getCtor();
  const rec = useRef<SpeechRecognitionLike | null>(null);
  const want = useRef(false);
  const finalRef = useRef(onFinal);
  finalRef.current = onFinal;
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);

  const start = useCallback(() => {
    const C = getCtor();
    if (!C || want.current) return;
    want.current = true;
    const run = () => {
      const r = new C();
      r.lang = speechLang(language);
      r.continuous = true;
      r.interimResults = true;
      r.onresult = (e) => {
        let fin = '';
        let int = '';
        for (let i = e.resultIndex; i < e.results.length; i++) (e.results[i].isFinal ? (fin += e.results[i][0].transcript) : (int += e.results[i][0].transcript));
        if (fin.trim()) finalRef.current(fin.trim());
        setInterim(int);
      };
      r.onerror = (e) => {
        if (e.error === 'not-allowed') { want.current = false; setError('Microphone permission denied, so speech can’t be transcribed. You can still type.'); }
        else if (e.error !== 'no-speech' && e.error !== 'aborted') setError(`Speech recognition stopped (${e.error}). Press the mic to try again or type your answer.`);
      };
      r.onend = () => {
        setInterim('');
        if (want.current) { try { run(); } catch { want.current = false; setListening(false); } } else setListening(false);
      };
      rec.current = r;
      setError(null);
      r.start();
      setListening(true);
    };
    run();
  }, [language]);
  const stop = useCallback(() => { want.current = false; rec.current?.stop(); setListening(false); setInterim(''); }, []);
  useEffect(() => () => { want.current = false; rec.current?.stop(); }, []);
  return { supported, listening, interim, error, start, stop };
}

function pickMime(kind: 'video' | 'audio') {
  const options = kind === 'video' ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'] : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  return options.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
}

/**
 * MediaRecorder with pause/resume and question markers on the recording's own clock (pauses excluded).
 * Chunks are written to IndexedDB as they arrive (every second), so a reload keeps the part so far.
 */
function useRecorder(sessionId: number) {
  const rec = useRef<MediaRecorder | null>(null);
  const markers = useRef<RecordingMarker[]>([]);
  const startedAt = useRef(0);
  const pausedTotal = useRef(0);
  const pausedAt = useRef<number | null>(null);
  // Storage writes for the current part, kept in order.
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  // Part number per recorder: a stopped recorder's late callbacks must not write into a newer part.
  const takeOf = useRef(new WeakMap<MediaRecorder, Promise<number>>());
  const [state, setState] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const now = () => Math.max(0, ((pausedAt.current ?? performance.now()) - startedAt.current - pausedTotal.current) / 1000);

  useEffect(() => {
    if (state === 'idle') return;
    const id = window.setInterval(() => setElapsed(now()), 500);
    return () => clearInterval(id);
  }, [state]);

  const queue = (r: MediaRecorder, fn: (take: number) => Promise<unknown>) => {
    const t = takeOf.current.get(r);
    if (!t) return;
    writes.current = writes.current.then(() => t).then(fn).catch(() => undefined);
  };

  const start = useCallback((stream: MediaStream, k: 'video' | 'audio') => {
    if (rec.current || typeof MediaRecorder === 'undefined') return;
    const mime = pickMime(k);
    const r = new MediaRecorder(k === 'audio' ? new MediaStream(stream.getAudioTracks()) : stream, mime ? { mimeType: mime } : undefined);
    markers.current = [];
    takeOf.current.set(r, beginTake(sessionId, k, r.mimeType || mime).then((t) => { markLive(sessionId, t, true); return t; }));
    let seq = 0;
    r.ondataavailable = (e) => {
      if (!e.data.size) return;
      const n = seq++;
      const d = now();
      queue(r, (t) => appendChunk(sessionId, t, n, e.data).then(() => updateTake(sessionId, t, { durationSec: d })));
    };
    r.start(1000);
    rec.current = r;
    startedAt.current = performance.now();
    pausedTotal.current = 0;
    pausedAt.current = null;
    setElapsed(0);
    setState('recording');
  }, [sessionId]);
  const pause = useCallback(() => {
    if (rec.current?.state !== 'recording') return;
    rec.current.pause();
    pausedAt.current = performance.now();
    setState('paused');
  }, []);
  const resume = useCallback(() => {
    if (rec.current?.state !== 'paused') return;
    rec.current.resume();
    pausedTotal.current += performance.now() - (pausedAt.current ?? performance.now());
    pausedAt.current = null;
    setState('recording');
  }, []);
  /** Marks where a question starts; a question is marked at most once per part. */
  const mark = useCallback((label: string, questionId: number) => {
    const r = rec.current;
    if (!r || markers.current.some((m) => m.questionId === questionId)) return;
    markers.current = [...markers.current, { t: now(), label, questionId }];
    const snapshot = markers.current;
    queue(r, (t) => updateTake(sessionId, t, { markers: snapshot }));
  }, [sessionId]);
  /** Stops and stores the part; resolves once it is saved. */
  const stop = useCallback(() => new Promise<void>((resolve) => {
    const r = rec.current;
    if (!r) { resolve(); return; }
    rec.current = null;
    const final = { markers: markers.current, durationSec: now() };
    const finish = () => {
      // The last ondataavailable fires before onstop, so its write is already queued.
      queue(r, (t) => finishTake(sessionId, t, final).finally(() => markLive(sessionId, t, false)));
      void writes.current.then(() => resolve());
    };
    if (r.state === 'inactive') finish();
    else { r.onstop = finish; r.stop(); }
    setState('idle');
  }), [sessionId]);
  return { state, elapsed, start, pause, resume, mark, stop };
}

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------

const BAR_SHAPE = [0.35, 0.6, 0.9, 0.55, 0.75, 1, 0.7, 0.45, 0.8, 0.6, 0.4, 0.3];
function LevelBars({ level, color = 'bg-success', bars = 12, height = 24, className = 'gap-1', barClass = 'w-1' }: { level: number; color?: string; bars?: number; height?: number; className?: string; barClass?: string }) {
  return (
    <span className={cx('inline-flex items-end', className)} style={{ height }} aria-hidden>
      {Array.from({ length: bars }).map((_, i) => (
        <span key={i} className={cx('rounded-full transition-[height] duration-100', barClass, level > 0.02 ? color : 'bg-white/30')} style={{ height: Math.max(3, height * Math.min(1, level * 1.6) * BAR_SHAPE[i % BAR_SHAPE.length]) }} />
      ))}
    </span>
  );
}

function SelfView({ stream, className }: { stream: MediaStream; className?: string }) {
  return <video ref={(el) => { if (el && el.srcObject !== stream) el.srcObject = stream; }} autoPlay muted playsInline className={cx('size-full -scale-x-100 object-cover', className)} />;
}

function RoundButton({ on, onClick, label, children, danger }: { on: boolean; onClick: () => void; label: string; children: ReactNode; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={!on} title={label}
      className={cx('inline-flex size-[52px] shrink-0 items-center justify-center rounded-full border transition-colors sm:size-14', on ? 'border-line bg-surface text-ink hover:border-primary/50' : danger ? 'border-rec bg-rec text-white' : 'border-line bg-surface-2 text-muted')}>
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Setup (device check before the first question)
// ---------------------------------------------------------------------------

const SELECT = 'h-11 w-full rounded-[12px] border border-line bg-surface px-3 text-[15px] font-normal text-ink focus:border-primary focus:outline-none';

const MODES: { id: RecordMode; title: string; desc: string; tag: string }[] = [
  { id: 'video', title: 'Video + audio', desc: 'Review your eye contact, posture and pace', tag: 'Best feedback' },
  { id: 'audio', title: 'Audio only', desc: 'Lighter files, focus on what you say', tag: 'Low bandwidth' },
  { id: 'none', title: 'Don’t record', desc: 'Transcript and scores only', tag: 'Private' },
];

export function VoiceSetup({ sessionId, language, name, chips, topics, media, starting, error, onJoin, interviewMode = 'voice' }: {
  sessionId: number; language: string; name?: string; chips: string[]; topics: { key: string; label: string }[];
  media: MediaSession; starting: boolean; error: Error | null; onJoin: (p: VoicePrefs) => void; interviewMode?: 'voice' | 'video';
}) {
  const saved = loadVoicePrefs(sessionId);
  // Video sessions can fall back to microphone only when the camera can't be used.
  const [camera, setCamera] = useState(interviewMode === 'video' && saved?.camera !== false);
  const [mode, setMode] = useState<RecordMode>(() => {
    const m = saved?.mode ?? loadDefaultRecordMode() ?? (camera ? 'video' : 'audio');
    return m === 'video' && !camera ? 'audio' : m;
  });
  const [voiceURI, setVoiceURI] = useState<string | null>(saved?.voiceURI ?? null);
  const [consent, setConsent] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const voices = useVoices(language);
  const level = useAudioLevel(media.stream);
  const speechOk = !!getCtor();
  const recorderOk = typeof MediaRecorder !== 'undefined';

  useEffect(() => {
    if (!media.stream) return;
    navigator.mediaDevices.enumerateDevices().then(setDevices).catch(() => setDevices([]));
  }, [media.stream]);

  const choose = (m: RecordMode) => {
    setMode(m);
  };
  const switchToMicOnly = () => {
    setCamera(false);
    if (mode === 'video') setMode('audio');
    void media.request({ video: false });
  };
  const deviceId = (kind: 'audio' | 'video') => media.stream?.[kind === 'audio' ? 'getAudioTracks' : 'getVideoTracks']()[0]?.getSettings().deviceId ?? '';
  const mics = devices.filter((d) => d.kind === 'audioinput');
  const cams = devices.filter((d) => d.kind === 'videoinput');
  const needsConsent = recorderOk && mode !== 'none';
  const canJoin = !!media.stream && media.micOn && (!camera || (media.hasVideo && media.camOn)) && (!needsConsent || consent) && !starting;
  const effectiveMode: RecordMode = recorderOk ? mode : 'none';
  const join = () => { const p = { mode: effectiveMode, voiceURI, camera }; storeVoicePrefs(sessionId, p); onJoin(p); };
  const checks: { ok: boolean; label: string; detail: string }[] = [
    { ok: !camera || (media.hasVideo && media.camOn), label: 'Camera', detail: !camera ? 'Not needed for this mode' : media.hasVideo ? (media.camOn ? 'Looks good' : 'Turned off') : 'Not turned on yet' },
    { ok: !!media.stream && media.micOn, label: 'Microphone', detail: media.stream ? (media.micOn ? (level > 0.05 ? 'Hearing you clearly' : 'Say something to test the level') : 'Muted, unmute before joining') : 'Not turned on yet' },
    { ok: speechOk, label: 'Live transcript', detail: speechOk ? 'Your speech becomes text you can edit' : 'Not supported in this browser, you will type instead (Chrome or Edge recommended)' },
  ];

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(360px,100%),1fr))] items-start gap-8 pt-1">
      <section aria-label="Camera and microphone check" className="flex min-w-0 flex-col gap-4">
        <div className="relative aspect-[16/10] min-h-[280px] overflow-hidden rounded-[24px] bg-stage text-white">
          {media.stream && media.hasVideo && media.camOn ? <SelfView stream={media.stream} /> : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
              <span className="flex size-24 items-center justify-center rounded-full bg-white/10 font-display text-[32px] font-bold">{(name ?? 'You').slice(0, 1).toUpperCase()}</span>
              {media.stream
                ? <span className="text-body-sm text-[#c9cdda]">{camera ? 'Camera is off' : 'Audio only'} · your microphone is {media.micOn ? 'on' : 'muted'}</span>
                : <><span className="max-w-sm text-body-sm text-white/75">Turn on your microphone{camera ? ' and camera' : ''} to check how you sound before the interview starts.</span>
                  <Button variant="primary" icon={<Mic className="size-4" />} onClick={() => void media.request({ video: camera })}>Turn on {camera ? 'camera & mic' : 'microphone'}</Button></>}
            </div>
          )}
          <span className="absolute top-4 left-4 inline-flex items-center gap-2 rounded-full bg-[rgba(11,13,22,.72)] px-3 py-1.5 text-[13px] font-semibold">
            <span className={cx('size-2 rounded-full', media.stream ? 'bg-[#4dab9a]' : 'bg-white/40')} />Preview · not recording yet
          </span>
          {media.stream && (
            <div className="absolute inset-x-4 bottom-4 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => media.setMic(!media.micOn)} aria-label={media.micOn ? 'Mute microphone' : 'Unmute microphone'} className={cx('inline-flex size-[52px] cursor-pointer items-center justify-center rounded-full transition-colors', media.micOn ? 'bg-white/15 hover:bg-white/25' : 'bg-rec')}>{media.micOn ? <Mic className="size-[22px]" /> : <MicOff className="size-[22px]" />}</button>
              {media.hasVideo && <button type="button" onClick={() => media.setCam(!media.camOn)} aria-label={media.camOn ? 'Turn camera off' : 'Turn camera on'} className={cx('inline-flex size-[52px] cursor-pointer items-center justify-center rounded-full transition-colors', media.camOn ? 'bg-white/15 hover:bg-white/25' : 'bg-rec')}>{media.camOn ? <Video className="size-[22px]" /> : <VideoOff className="size-[22px]" />}</button>}
              <span role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)} className="ml-auto inline-flex h-8 items-end rounded-full bg-[rgba(11,13,22,.72)] px-3.5 py-2" aria-label="Microphone level"><LevelBars level={level} height={16} color="bg-[#4dab9a]" /></span>
            </div>
          )}
        </div>
        {media.error && (
          <Notice tone="warn">
            {media.error}
            {camera && <> <button type="button" onClick={switchToMicOnly} className="font-semibold text-primary-ink underline underline-offset-2">Continue with microphone only</button></>}
          </Notice>
        )}
        {media.stream && (mics.length > 0 || cams.length > 0) && (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
            {media.hasVideo && <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-muted">Camera
              <select className={SELECT} value={deviceId('video')} onChange={(e) => void media.request({ video: true, videoId: e.target.value, audioId: deviceId('audio') || undefined })}>
                {cams.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
              </select>
            </label>}
            <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-muted">Microphone
              <select className={SELECT} value={deviceId('audio')} onChange={(e) => void media.request({ video: media.hasVideo, audioId: e.target.value, videoId: deviceId('video') || undefined })}>
                {mics.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
              </select>
            </label>
          </div>
        )}
        {topics.length > 0 && (
          <details className="card px-5 py-4">
            <summary className="cursor-pointer text-body-sm font-semibold">What we’ll cover ({topics.length} topics)</summary>
            <ol className="mt-3 flex list-decimal flex-col gap-1 pl-5 text-body-sm text-ink-2">{topics.map((t) => <li key={t.key}>{t.label}</li>)}</ol>
          </details>
        )}
      </section>

      <section aria-label="Interview settings" className="card flex min-w-0 flex-col gap-[22px] rounded-[24px] p-5 sm:p-7">
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold tracking-[.06em] text-primary-ink uppercase">{camera ? 'Video interview' : interviewMode === 'video' ? 'Video interview · microphone only' : 'Voice interview'}</span>
          <h1 className="font-display text-[26px] leading-tight font-extrabold tracking-[-0.02em] sm:text-[30px]">Ready when you are{name ? `, ${name}` : ''}</h1>
          <div className="mt-1 flex flex-wrap gap-2">{chips.map((c) => <span key={c} className="rounded-full bg-surface-2 px-3 py-1.5 text-[13px] font-semibold">{c}</span>)}</div>
        </div>

        <fieldset className="flex flex-col gap-2.5">
          <legend className="pb-2.5 font-bold">What should we record?</legend>
          {MODES.filter((m) => camera || m.id !== 'video').map((m) => {
            const on = mode === m.id;
            const disabled = m.id !== 'none' && !recorderOk;
            return (
              <label key={m.id} className={cx('flex min-h-[60px] cursor-pointer items-center gap-3.5 rounded-2xl border-2 px-3.5 py-2.5 transition-colors', on ? 'border-primary bg-primary-soft' : 'border-line bg-surface hover:border-primary/40', disabled && 'cursor-not-allowed opacity-50')}>
                {/* Native radio drawn as the design's ring + dot; the inset shadow is the gap between them. */}
                <input type="radio" name="record-mode" checked={on} disabled={disabled} onChange={() => choose(m.id)}
                  className="size-5 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-line checked:border-primary checked:bg-primary checked:shadow-[inset_0_0_0_3px_var(--cp-primary-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" />
                <span className="flex flex-1 flex-col gap-0.5"><span className="font-bold">{m.title}</span><span className="text-[13px] text-muted">{m.desc}</span></span>
                <span className={cx('shrink-0 rounded-full px-2 py-[3px] text-[12px] font-bold', m.id === 'video' ? 'bg-accent-soft text-accent-ink' : 'bg-surface-2 text-muted')}>{m.tag}</span>
              </label>
            );
          })}
        </fieldset>

        {voices.length > 0 && (
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-muted">Interviewer voice
            <select className={SELECT} value={voiceURI ?? ''} onChange={(e) => setVoiceURI(e.target.value || null)}>
              <option value="">Browser default</option>
              {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}
            </select>
          </label>
        )}

        <ul className="flex flex-col gap-2.5 rounded-2xl bg-surface-2 p-4">
          {checks.map((c) => (
            <li key={c.label} className="flex items-center gap-2.5 text-[14px]">
              <span className={cx('flex size-[22px] shrink-0 items-center justify-center rounded-full text-[12px] font-extrabold', c.ok ? 'bg-success-soft text-success' : 'bg-accent-soft text-accent-ink')}>{c.ok ? <Check className="size-3.5" strokeWidth={3} /> : '!'}</span>
              <span className="min-w-0"><b className="font-semibold">{c.label}</b> <span className="text-muted">{c.detail}</span></span>
            </li>
          ))}
        </ul>

        {needsConsent && (
          <label className="flex cursor-pointer items-start gap-3 text-[14px] leading-normal">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I agree to record this session. The recording stays in this browser only, is never uploaded, and I can delete it anytime.</span>
          </label>
        )}

        <Button variant="primary" className="h-[54px] rounded-2xl text-[17px] font-bold whitespace-normal disabled:bg-surface-2 disabled:text-muted disabled:opacity-100" icon={<Mic className="size-5" />} loading={starting} disabled={!canJoin} onClick={join}>
          {!media.stream ? `Turn on your ${camera ? 'camera & microphone' : 'microphone'} to join`
            : !media.micOn ? 'Unmute your microphone to join'
            : camera && !(media.hasVideo && media.camOn) ? 'Turn your camera on to join'
            : needsConsent && !consent ? 'Tick the box above to join'
            : 'Join interview'}
        </Button>
        {error && <p className="text-body-sm text-vermillion">{error.message}</p>}
        <p className="-mt-2.5 text-center text-[13px] text-muted">Questions are read aloud. Pauses are fine, nothing is sent until you press “Done answering”.</p>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Live interview
// ---------------------------------------------------------------------------

interface LiveQuestion { id: number; content: string; kind: string; topicLabel?: string; rubricCriteria: string[] | null }
interface TranscriptLine { id: number; speaker: 'interviewer' | 'candidate'; content: string }

/** Suggested answer length shown on the stage and in the answer guide. */
const AIM_SEC = 120;

export function VoiceLive({ sessionId, language, title, subtitle, name, question, questionNumber, maxQuestions, history, media, prefs, sending, sendError, feedback, onSubmit, finishing, onFinish, onAbandon }: {
  sessionId: number; language: string; title: string; subtitle: string; name?: string; question: LiveQuestion; questionNumber: number; maxQuestions: number;
  history: TranscriptLine[]; media: MediaSession; prefs: VoicePrefs; sending: boolean; sendError: Error | null; feedback: ReactNode;
  onSubmit: (text: string) => void; finishing: boolean; onFinish: () => void; onAbandon: () => void;
}) {
  const [answer, setAnswer] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  // Time spent on the current answer: counts once the question has been read, stops while paused.
  const [answerSec, setAnswerSec] = useState(0);
  useEffect(() => { setAnswerSec(0); }, [question.id]);
  useEffect(() => {
    if (speaking || paused) return;
    const id = window.setInterval(() => setAnswerSec((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [speaking, paused]);
  // Keep the newest transcript lines in view (scrolls the list only, never the page).
  const transcriptList = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = transcriptList.current; if (el) el.scrollTop = el.scrollHeight; }, [history.length, question.id]);
  const recorder = useRecorder(sessionId);
  const level = useAudioLevel(media.stream);
  // Closed while an answer is being sent, so a late recognition result can't leak into the next question.
  const accepting = useRef(true);
  const speech = useSpeech(language, (text) => { if (accepting.current) setAnswer((a) => (a ? `${a.trimEnd()} ${text}` : text)); });
  const recordKind: 'video' | 'audio' | null = prefs.mode === 'none' ? null : prefs.mode === 'video' && media.hasVideo ? 'video' : 'audio';
  const mutedRef = useRef(!media.micOn);
  mutedRef.current = !media.micOn || paused;

  // Save the recording when the call ends for any reason (finish, abandon, last question answered).
  // `ended` stops the start effect below from opening a new take while the last one is being saved.
  const ended = useRef(false);
  const finalize = useRef<() => Promise<void>>(async () => {});
  finalize.current = async () => {
    ended.current = true;
    speech.stop();
    window.speechSynthesis?.cancel();
    await recorder.stop();
  };
  useEffect(() => {
    ended.current = false;
    return () => { void finalize.current(); };
  }, []);

  const markLabel = `${question.kind === 'follow_up' ? `Q${questionNumber} follow-up` : `Q${questionNumber}`}${question.topicLabel ? ` · ${question.topicLabel}` : ''}`;
  // Start recording once the stream is available (also after re-enabling devices on reload). A take that
  // starts mid-question marks that question at 0:00 so replay still knows what it shows.
  useEffect(() => {
    if (!ended.current && recordKind && media.stream && recorder.state === 'idle') { recorder.start(media.stream, recordKind); recorder.mark(markLabel, question.id); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media.stream, recordKind, recorder]);

  // A failed send keeps the answer; let the transcript continue so it can be fixed and resent.
  useEffect(() => {
    if (!sendError) return;
    accepting.current = true;
    if (!mutedRef.current && !speaking) speech.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendError]);

  const ask = useCallback(async () => {
    accepting.current = true;
    speech.stop();
    setSpeaking(true);
    await speak(question.content, language, prefs.voiceURI);
    setSpeaking(false);
    if (!mutedRef.current) speech.start();
  }, [question.content, language, prefs.voiceURI, speech]);

  // Each new question: clear the answer box, drop a marker in the recording, read the question aloud.
  useEffect(() => {
    setAnswer('');
    recorder.mark(markLabel, question.id);
    void ask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question.id]);

  const toggleMic = () => {
    const on = !media.micOn;
    media.setMic(on);
    if (!on) speech.stop(); else if (!speaking && !paused) speech.start();
  };
  const togglePause = () => {
    if (paused) { recorder.resume(); setPaused(false); if (media.micOn) speech.start(); }
    else { recorder.pause(); speech.stop(); setPaused(true); }
  };
  // Send what the box shows, including words still being recognised.
  const shown = `${answer}${speech.interim ? `${answer ? ' ' : ''}${speech.interim}` : ''}`;
  const submit = () => { accepting.current = false; speech.stop(); onSubmit(shown.trim()); };
  const end = async () => { await finalize.current(); onFinish(); };

  const words = shown.trim().split(/\s+/).filter(Boolean).length;
  const status = paused ? ['Recording paused', 'Resume when you are ready. Nothing is recorded or transcribed while paused.']
    : speaking ? ['Interviewer is asking…', 'Listen first. The question is also written below.']
    : !media.micOn ? ['You are muted', 'Unmute to answer out loud, or type in the box.']
    : speech.listening ? ['Your turn, take your time', 'Speak naturally. Pauses are fine, nothing is sent until you press Done.']
    : ['Your turn', speech.supported ? 'Press the mic to start the live transcript, or type.' : 'Type your answer in the box.'];
  const talking = speech.listening && !paused && media.micOn && level > 0.05;
  const initial = (name ?? 'You').slice(0, 1).toUpperCase();
  const qTag = `${question.kind === 'follow_up' ? 'Follow-up' : `Q${questionNumber}`}${question.topicLabel ? ` · ${question.topicLabel}` : ''}`;
  // One-line caption for phones, where the editable transcript sits below the controls.
  const tailWords = shown.trim().split(/\s+/).slice(-12).join(' ');
  const caption = shown.trim() ? `“${shown.trim().split(/\s+/).length > 12 ? '…' : ''}${tailWords}”` : speech.listening ? 'Listening…' : 'Your words appear here as you speak';
  const steps = (cls: string) => Array.from({ length: maxQuestions }).map((_, i) => <span key={i} className={cx('rounded-full', cls, i < questionNumber - 1 ? 'bg-primary' : i === questionNumber - 1 ? 'bg-marigold' : 'bg-line')} />);
  const criteria = (question.rubricCriteria ?? []).slice(0, 4);
  const over = answerSec > AIM_SEC;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 flex flex-wrap items-center gap-x-2.5 gap-y-3 border-b border-line bg-canvas/95 px-4 py-3 backdrop-blur sm:gap-x-5 md:px-6">
        {/* Phones end the call from the header, as in the mobile design; wider screens use the control bar. */}
        <button type="button" disabled={finishing} onClick={() => void end()} aria-label="End & review" title="End & review" className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-rec text-white transition hover:brightness-110 disabled:opacity-60 sm:hidden"><X className="size-[18px]" strokeWidth={2.5} /></button>
        {recordKind ? (
          <span className={cx('inline-flex h-[30px] items-center gap-1.5 rounded-full px-3 text-[13px] font-bold tabular-nums sm:h-[34px] sm:gap-2 sm:px-3.5 sm:text-body-sm', paused ? 'bg-accent-soft text-accent-ink' : 'bg-rec-soft text-rec')}>
            <span className={cx('size-2 rounded-full sm:size-2.5', paused ? 'bg-marigold' : 'animate-pulse bg-rec')} />{paused ? 'PAUSED' : 'REC'}<span className="hidden sm:inline"> ·</span> {fmtTime(recorder.elapsed)}
          </span>
        ) : <Pill>Not recording</Pill>}
        <div className="hidden min-w-0 flex-col gap-0.5 sm:flex">
          <h1 className="font-display text-[17px] font-bold">{title}</h1>
          <span className="text-[13px] text-muted">{subtitle}{recordKind && ` · recording ${recordKind === 'video' ? 'video + audio' : 'audio only'}, private to this browser`}</span>
        </div>
        <div className="contents sm:ml-auto sm:flex sm:items-center sm:gap-3">
          <span className="text-body-sm font-semibold"><span className="hidden sm:inline">Question </span><span className="sm:hidden">Q</span>{questionNumber} of {maxQuestions}</span>
          <span className="hidden gap-1 sm:flex" aria-hidden>{steps('h-1.5 w-7')}</span>
          <ThemeToggle className="ml-auto sm:ml-0" />
        </div>
        <span className="flex w-full gap-1 sm:hidden" aria-hidden>{steps('h-[5px] flex-1')}</span>
      </header>

      <div className="flex flex-1 flex-wrap content-start gap-3 px-3 pt-3 sm:gap-5 sm:px-6 sm:pt-5">
        <section aria-label="Interview stage" className="relative order-1 flex min-h-[500px] min-w-0 flex-[999_1_560px] flex-col items-center justify-center gap-4 overflow-hidden rounded-[24px] bg-stage px-5 pt-6 pb-48 text-white sm:min-h-[560px] sm:gap-[22px] sm:px-8 sm:pt-8 sm:pb-[200px]">
          <div className="relative flex size-[148px] items-center justify-center sm:size-[196px]">
            <span className={cx('absolute inset-0 rounded-full border-[3px] opacity-50 transition-colors', speaking ? 'animate-ping border-marigold [animation-duration:2s]' : 'border-[#3a4060]')} />
            <span className={cx('absolute inset-3 rounded-full border-[3px] transition-colors sm:inset-3.5', speaking ? 'border-marigold' : 'border-[#3a4060]')} />
            <span className="flex size-[104px] items-center justify-center rounded-full bg-[#3451d1] font-display text-[34px] font-extrabold sm:size-[140px] sm:text-[44px]">AI</span>
          </div>
          <LevelBars level={speaking ? 0.55 : paused || !media.micOn ? 0 : level} color={speaking ? 'bg-marigold' : 'bg-[#4dab9a]'} bars={24} height={40} className="gap-[3px] sm:gap-1" barClass="w-1 sm:w-[5px]" />
          <div className="flex flex-col items-center gap-1 text-center" aria-live="polite">
            <span className="font-display text-[18px] font-bold sm:text-[20px]">{status[0]}</span>
            <span className="hidden text-body-sm text-[#c9cdda] sm:block">{status[1]}</span>
          </div>

          {media.stream && media.hasVideo && (
            <div className={cx('absolute top-3.5 right-3.5 h-32 w-24 overflow-hidden rounded-[14px] border-[3px] bg-[#2a2f45] sm:top-5 sm:right-5 sm:aspect-[4/3] sm:h-auto sm:w-[232px] sm:rounded-2xl', talking ? 'border-[#4dab9a]' : 'border-transparent')}>
              {media.camOn ? <SelfView stream={media.stream} /> : (
                <div className="flex size-full items-center justify-center" aria-label="Camera off">
                  <span className="flex size-12 items-center justify-center rounded-full bg-[#3a4060] font-display text-[18px] font-bold sm:size-16 sm:text-[22px]">{initial}</span>
                </div>
              )}
              <span className="absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-full bg-[rgba(11,13,22,.72)] px-2.5 py-1 text-[12px] font-semibold sm:bottom-2.5 sm:left-2.5">{!media.micOn && <MicOff className="size-3 text-[#ff8a80]" strokeWidth={2.5} />}You</span>
            </div>
          )}

          {!media.stream && (
            <div className="absolute top-5 right-5 left-5 flex flex-wrap items-center gap-3 rounded-2xl bg-white/10 px-4 py-3 text-body-sm">
              <span className="flex-1">Your microphone is off{prefs.mode === 'video' ? ' and the camera isn’t on' : ''}. Turn it back on to answer out loud{recordKind ? ' and keep recording' : ''}.</span>
              <Button variant="primary" icon={<Mic className="size-4" />} onClick={() => void media.request({ video: prefs.camera ?? prefs.mode === 'video' })}>Turn on</Button>
            </div>
          )}

          <div className="absolute inset-x-3 bottom-3 flex flex-col gap-1.5 rounded-[18px] border border-white/15 bg-white/[0.08] px-4 py-3.5 sm:inset-x-5 sm:bottom-5 sm:gap-2 sm:rounded-[20px] sm:px-[22px] sm:py-[18px]">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-full bg-marigold px-2 py-0.5 text-[11px] font-extrabold text-[#16161d] sm:px-2.5 sm:py-[3px] sm:text-[12px]">{qTag}</span>
              <span className="hidden text-[13px] text-[#c9cdda] sm:inline">Aim for about 2 minutes</span>
              <button type="button" onClick={() => void ask()} aria-label="Repeat question" title="Repeat question" className="ml-auto inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[10px] border border-white/20 px-2.5 text-[13px] font-semibold hover:bg-white/10 sm:h-9 sm:px-3"><RotateCcw className="size-3.5" /><span className="hidden sm:inline">Repeat question</span></button>
            </div>
            <p className="font-display text-[16px] leading-[1.4] font-semibold sm:text-[21px]">{question.content}</p>
          </div>
        </section>

        <div className="order-2 flex basis-full items-center gap-2 px-1 pt-1 text-[13px] text-muted sm:hidden" aria-hidden>
          <span className={cx('size-2 shrink-0 rounded-full', speech.listening && !paused ? 'bg-success' : 'bg-line')} />
          <span className="min-w-0 flex-1 truncate italic">{caption}</span>
        </div>

        <aside aria-label="Transcript and tips" className="order-4 flex min-w-0 flex-[1_1_340px] flex-col gap-4 pb-6 sm:order-2 sm:pb-0">
          <section className="card flex flex-1 flex-col gap-3.5 rounded-[20px] p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-[17px] font-bold">Live transcript</h2>
              {paused ? <span className="text-[12px] font-semibold text-accent-ink">Paused</span>
                : speech.listening && <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-success"><span className="size-2 animate-pulse rounded-full bg-success" />Listening</span>}
            </div>
            <div ref={transcriptList} className="flex max-h-72 flex-col gap-3 overflow-auto">
              {[...history, { id: -question.id, speaker: 'interviewer' as const, content: question.content }].map((m) => (
                <div key={m.id} className={cx('flex max-w-[92%] flex-col gap-1', m.speaker === 'candidate' && 'items-end self-end')}>
                  <span className={cx('text-[12px] font-bold', m.speaker === 'interviewer' ? 'text-primary-ink' : 'text-muted')}>{m.speaker === 'interviewer' ? 'Interviewer' : 'You'}</span>
                  <span className={cx('px-3.5 py-2.5 leading-normal', m.speaker === 'interviewer' ? 'rounded-[4px_14px_14px_14px] bg-primary-soft' : 'rounded-[14px_4px_14px_14px] bg-surface-2')}>{m.content}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-col items-end gap-1">
              <span className="text-[12px] font-bold text-muted">You · now</span>
              <textarea aria-label="Your answer (live transcript, editable)" rows={6} value={shown} onChange={(e) => setAnswer(e.target.value)} onFocus={() => speech.interim && speech.stop()}
                placeholder={speech.supported ? 'Start speaking, your words appear here. You can fix anything before sending.' : 'Type your answer here.'}
                className="w-full resize-y rounded-[14px_4px_14px_14px] border border-dashed border-line bg-surface-2 px-3.5 py-2.5 leading-normal placeholder:text-muted placeholder:italic focus:border-solid focus:border-primary focus:outline-none" />
            </div>
            {speech.error && <p className="text-caption text-vermillion">{speech.error}</p>}
            {sendError && <p className="text-caption text-vermillion">{sendError.message}</p>}
          </section>

          <section className="card flex flex-col gap-3 rounded-[20px] p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-[17px] font-bold">Answer guide</h2>
              <span className={cx('text-[13px] tabular-nums', over ? 'font-semibold text-accent-ink' : 'text-muted')}>{fmtTime(answerSec).replace(/^0/, '')} / ~{fmtTime(AIM_SEC).replace(/^0/, '')}</span>
            </div>
            {criteria.length > 0 && (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-2" aria-label="Assessed on">
                {criteria.map((c) => <span key={c} className="rounded-[12px] bg-surface-2 px-1.5 py-2.5 text-center text-[13px] font-bold text-muted">{c}</span>)}
              </div>
            )}
            <p className="text-[14px] leading-normal text-muted">
              {words} {words === 1 ? 'word' : 'words'} so far. {over ? 'You are past two minutes, wrap up with the result.' : criteria.length ? 'Your answer is assessed on these points. Use a concrete example: what you did and the result.' : 'Use a concrete example: what you did and the result.'}
            </p>
          </section>
          {feedback}
        </aside>

        <div className="order-3 flex basis-full flex-wrap items-center justify-center gap-x-8 gap-y-5 pt-2 pb-6 sm:gap-3 sm:pt-1 sm:pb-6">
          <RoundButton on={media.micOn} danger onClick={toggleMic} label={media.micOn ? 'Mute microphone' : 'Unmute microphone'}>{media.micOn ? <Mic className="size-[22px]" /> : <MicOff className="size-[22px]" />}</RoundButton>
          {media.hasVideo && <RoundButton on={media.camOn} danger onClick={() => media.setCam(!media.camOn)} label={media.camOn ? 'Turn camera off' : 'Turn camera on'}>{media.camOn ? <Video className="size-[22px]" /> : <VideoOff className="size-[22px]" />}</RoundButton>}
          <button type="button" onClick={togglePause} className="hidden h-14 cursor-pointer items-center gap-2 rounded-full border border-line bg-surface px-5 text-[15px] font-semibold transition-colors hover:border-primary/50 sm:inline-flex">
            {paused ? <><Play className="size-[18px] fill-current" />Resume</> : <><Pause className="size-[18px] fill-current" />Pause</>}
          </button>
          <Button variant="primary" className="order-first h-[52px] basis-full rounded-full px-5 text-[15px] font-bold sm:order-none sm:h-14 sm:basis-auto sm:px-7 sm:text-[16px]" icon={<Check className="size-[18px]" strokeWidth={2.5} />} loading={sending} disabled={shown.trim().length < 2 || paused} onClick={submit}>Done answering</Button>
          <button type="button" disabled={finishing} onClick={() => void end()} className="hidden h-14 cursor-pointer items-center gap-2 rounded-full bg-rec px-[22px] font-bold text-white transition hover:brightness-110 disabled:opacity-60 sm:inline-flex"><X className="size-[18px]" strokeWidth={2.5} />End &amp; review</button>
          <Button variant="text" className="hidden h-14 sm:inline-flex" onClick={() => window.confirm('Abandon this session? No report will be created.') && onAbandon()}>Abandon</Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Replay
// ---------------------------------------------------------------------------

/** Loads this session's local recording parts (oldest first); refreshes when the live call saves one. */
export function useRecording(sessionId: number) {
  const [takes, setTakes] = useState<StoredRecording[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => getRecordings(sessionId).then((r) => { if (alive) setTakes(r); });
    void load();
    const onSaved = (e: Event) => { if ((e as CustomEvent<number>).detail === sessionId) void load(); };
    window.addEventListener(RECORDING_SAVED_EVENT, onSaved);
    return () => { alive = false; window.removeEventListener(RECORDING_SAVED_EVENT, onSaved); };
  }, [sessionId]);
  const remove = async () => {
    const what = takes.length > 1 ? `all ${takes.length} parts of this recording` : 'this recording';
    if (!window.confirm(`Delete ${what} from this browser? The transcript and report stay.`)) return;
    await deleteRecording(sessionId);
    setTakes([]);
  };
  const fileName = (r: StoredRecording) => `interview-${sessionId}${takes.length > 1 ? `-part${r.take}` : ''}.${r.mime.includes('mp4') ? 'mp4' : 'webm'}`;
  const download = (r: StoredRecording) => {
    const u = URL.createObjectURL(r.blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = fileName(r);
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
  return { takes, remove, fileName, download };
}
export type RecordingState = ReturnType<typeof useRecording>;

export interface RecordingSegment { take: number; t: number; end: number; row: number; label: string }
/**
 * Where each question sits in the recording parts. Markers are matched to questions by id, so a part that
 * starts mid-interview (after a reload) still lines up. Older recordings without ids fall back to order.
 */
export function recordingSegments(takes: StoredRecording[], questionIds: number[]): RecordingSegment[] {
  const out: RecordingSegment[] = [];
  for (const r of takes) {
    const duration = Math.max(1, r.durationSec);
    r.markers.forEach((m, i) => {
      const row = m.questionId != null ? questionIds.indexOf(m.questionId) : i;
      if (row < 0 || row >= questionIds.length) return;
      out.push({ take: r.take, t: m.t, end: r.markers[i + 1]?.t ?? duration, row, label: m.label });
    });
  }
  return out;
}

const SPEEDS = [1, 1.25, 1.5, 0.75];
const WAVE = Array.from({ length: 60 }, (_, i) => 10 + Math.round(Math.abs(Math.sin(i * 0.7) * 50 + Math.sin(i * 0.23) * 30)));

/**
 * Replay from the design: stage with the recording, question chip + caption overlay, a timeline with one
 * segment per question (coloured by score) and Video/Audio + speed controls. `selected` is the question row
 * shared with the question list and feedback card; picking a question in another part switches to that part.
 */
export function ReplayPlayer({ recording, questionIds, labels, tones, caption, selected, onSelect }: {
  recording: RecordingState; questionIds: number[]; labels: string[]; tones: string[]; caption?: string; selected: number; onSelect: (i: number) => void;
}) {
  const { takes } = recording;
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [takeNo, setTakeNo] = useState<number | null>(null);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [view, setView] = useState<'video' | 'audio'>('video');
  const [speed, setSpeed] = useState(0);
  const lastSeek = useRef(-1);
  const pendingSeek = useRef<number | null>(null);
  const all = useMemo(() => recordingSegments(takes, questionIds), [takes, questionIds]);
  const rec = takes.find((r) => r.take === takeNo) ?? takes[0] ?? null;
  const segments = all.filter((s) => s.take === rec?.take);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!rec) { setUrl(null); return; }
    const u = URL.createObjectURL(rec.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [rec]);

  // Jump when a question is picked elsewhere on the page, switching part if needed.
  useEffect(() => {
    if (lastSeek.current === selected) return;
    const s = all.find((x) => x.row === selected);
    if (!s) return;
    lastSeek.current = selected;
    if (s.take !== rec?.take) { pendingSeek.current = s.t; setTakeNo(s.take); return; }
    if (media.current) media.current.currentTime = s.t;
  }, [selected, all, rec?.take]);
  useEffect(() => { if (media.current) media.current.playbackRate = SPEEDS[speed]; }, [speed, url]);

  if (!rec || !url) return null;
  const duration = Math.max(1, rec.durationSec);
  const active = segments.find((s) => current >= s.t && current < s.end);
  const toggle = () => { const el = media.current; if (!el) return; if (el.paused) void el.play(); else el.pause(); };
  const pick = (s: RecordingSegment) => { lastSeek.current = s.row; onSelect(s.row); const el = media.current; if (el) { el.currentTime = s.t; void el.play(); } };
  // MediaRecorder WebM files have no duration header; seeking to the end once makes the browser compute it.
  const onLoaded = () => {
    const el = media.current;
    if (!el) return;
    el.playbackRate = SPEEDS[speed];
    const seekTo = pendingSeek.current ?? 0;
    pendingSeek.current = null;
    if (Number.isFinite(el.duration)) { el.currentTime = seekTo; return; }
    el.currentTime = 1e101;
    el.addEventListener('timeupdate', () => { el.currentTime = seekTo; }, { once: true });
  };
  const onTime = (t: number) => {
    setCurrent(t);
    const s = segments.find((x) => t >= x.t && t < x.end);
    if (s && s.row !== selected && playing) { lastSeek.current = s.row; onSelect(s.row); }
  };
  const showVideo = rec.kind === 'video' && view === 'video';
  const events = { onLoadedMetadata: onLoaded, onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => onTime(e.currentTarget.currentTime), onPlay: () => setPlaying(true), onPause: () => setPlaying(false) };
  const label = labels[active ? active.row : selected];

  return (
    <section aria-label="Recording player" className="overflow-hidden rounded-[24px] bg-stage text-white">
      <div className="relative aspect-[16/8.2] bg-[#2a2f45]">
        {rec.kind === 'video'
          ? <video key={rec.take} ref={media} src={url} playsInline {...events} className={cx('absolute inset-0 size-full bg-black object-contain', !showVideo && 'opacity-0')} />
          : <audio key={rec.take} ref={media} src={url} {...events} />}
        {!showVideo && (
          <div className="absolute inset-0 flex items-center justify-center gap-1 px-10" aria-hidden>
            {WAVE.map((h, i) => <span key={i} className={cx('max-w-1.5 flex-1 rounded-[3px]', i / WAVE.length < current / duration ? 'bg-[#ffb110]' : 'bg-[#5b6385]')} style={{ height: h }} />)}
          </div>
        )}
        {label && <span className="absolute top-4 left-4 rounded-full bg-black/70 px-3 py-1.5 text-[13px] font-bold">{label}</span>}
        {caption && <span className="absolute bottom-5 left-1/2 max-w-[80%] -translate-x-1/2 rounded-[10px] bg-black/75 px-3.5 py-2 text-center text-[15px] leading-[1.4]">“{caption}”</span>}
        <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="absolute top-[42%] left-1/2 inline-flex size-[76px] -translate-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-[#16161d] hover:bg-white">
          {playing ? <Pause className="size-7 fill-current" /> : <Play className="ml-1 size-7 fill-current" />}
        </button>
      </div>
      <div className="flex flex-col gap-3 px-[18px] pt-3.5 pb-[18px]">
        {takes.length > 1 && (
          <div role="group" aria-label="Recording parts" className="flex flex-wrap items-center gap-2 text-body-sm">
            <span className="text-[#c9cdda]">Recorded in {takes.length} parts</span>
            {takes.map((r) => <button key={r.take} type="button" aria-pressed={r.take === rec.take} onClick={() => { pendingSeek.current = 0; setTakeNo(r.take); }} className={cx('h-8 cursor-pointer rounded-[9px] px-3 text-[13px] font-semibold', r.take === rec.take ? 'bg-white text-[#16161d]' : 'bg-white/10 text-white')}>Part {r.take}</button>)}
          </div>
        )}
        {segments.length > 0 && (
          <div className="flex h-7 gap-[3px]" role="group" aria-label="Timeline by question">
            {segments.map((s) => (
              <button key={`${s.take}:${s.row}:${s.t}`} type="button" onClick={() => pick(s)} aria-label={`Jump to ${labels[s.row] ?? s.label}`} title={labels[s.row] ?? s.label} style={{ flexGrow: Math.max(1, s.end - s.t) }}
                className={cx('h-7 min-w-7 cursor-pointer rounded-[6px] border-2 p-0 text-[11px] font-extrabold text-[#16161d]', tones[s.row] ?? 'bg-white/30', s.row === selected ? 'border-white' : 'border-transparent')}>
                {s.label.split(' · ')[0].replace(' follow-up', '+')}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 text-body-sm">
          <span className="text-[#c9cdda] tabular-nums">{fmtTime(current)} / {fmtTime(duration)}</span>
          {rec.kind === 'video' && (
            <div role="group" aria-label="Playback view" className="ml-auto inline-flex rounded-[12px] bg-white/10 p-[3px]">
              {(['video', 'audio'] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cx('h-9 cursor-pointer rounded-[9px] px-3.5 text-[13px] font-semibold capitalize', view === v ? 'bg-white text-[#16161d]' : 'text-white')}>{v}</button>)}
            </div>
          )}
          <button type="button" onClick={() => setSpeed((speed + 1) % SPEEDS.length)} className={cx('h-9 cursor-pointer rounded-[9px] border border-white/20 px-3 text-[13px] font-semibold', rec.kind !== 'video' && 'ml-auto')}>{SPEEDS[speed]}× speed</button>
          {takes.length > 1 && <button type="button" onClick={() => recording.download(rec)} className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[9px] border border-white/20 px-3 text-[13px] font-semibold"><Download className="size-4" />Download part {rec.take}</button>}
        </div>
      </div>
    </section>
  );
}
