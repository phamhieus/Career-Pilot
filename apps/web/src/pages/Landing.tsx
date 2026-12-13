import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { ClipboardList, FileText, GraduationCap, Mic, ShieldCheck, Target } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { Logo } from '../components/Layout';
import { Button, cx, Field, Input, ThemeToggle } from '../components/ui';
import { api, ApiError } from '../lib/api';

const schema = z.object({
  displayName: z.string().max(80).optional(),
  email: z.string().email('Enter a valid email'),
  password: z.string().min(8, 'At least 8 characters'),
});
type FormValues = z.infer<typeof schema>;

const BLUE = 'bg-primary-soft text-primary-ink';
const GOLD = 'bg-accent-soft text-accent-ink';
const GREEN = 'bg-success-soft text-success';
const PHASES = [
  { title: 'Build your profile', desc: 'Skills, experience and goals, typed or spoken.', tone: BLUE },
  { title: 'Explore roles', desc: 'See matches with honest reasons and gaps.', tone: BLUE },
  { title: 'Pick a target job', desc: 'Real postings from public job boards.', tone: GOLD },
  { title: 'Learn & verify', desc: 'A weekly plan, quizzes and mock interviews.', tone: GOLD },
  { title: 'Apply', desc: 'Tailored CV and a tracker for every application.', tone: GREEN },
];
const FEATURES: { title: string; desc: string; tone: string; icon: ReactNode }[] = [
  { title: 'Explainable role matching', desc: 'Capability, interest, growth and market scored separately, never one black‑box number.', tone: BLUE, icon: <Target className="size-[22px]" /> },
  { title: 'Skills with evidence', desc: 'Each skill shows if it is self‑reported, backed by evidence or verified by an assessment.', tone: GREEN, icon: <ShieldCheck className="size-[22px]" /> },
  { title: 'Adaptive learning plan', desc: 'Sized to your weekly hours and updated when you pass an assessment.', tone: GOLD, icon: <GraduationCap className="size-[22px]" /> },
  { title: 'Voice mock interviews', desc: 'Speak your answers, record video or audio, and replay with per‑answer feedback.', tone: GOLD, icon: <Mic className="size-[22px]" /> },
  { title: 'CV builder', desc: 'Tailor a CV to a job in minutes and export a clean PDF.', tone: BLUE, icon: <FileText className="size-[22px]" /> },
  { title: 'Application tracker', desc: 'Keeps the exact CV you sent, the timeline and the next follow‑up.', tone: GREEN, icon: <ClipboardList className="size-[22px]" /> },
];
const WAVE = [8, 18, 28, 14, 24, 32, 18, 10, 22, 12];
const input = 'h-12 bg-canvas';

export default function Landing() {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [error, setError] = useState<string | null>(null);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { register, handleSubmit, formState } = useForm<FormValues>({ resolver: zodResolver(schema) });
  const up = mode === 'register';
  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      if (up) {
        await api.post('/auth/register', { email: v.email, password: v.password, displayName: v.displayName || v.email.split('@')[0] });
        navigate('/welcome', { replace: true }); // new accounts start on the guide
      }
      else await api.post('/auth/login', { email: v.email, password: v.password });
      await qc.invalidateQueries({ queryKey: ['me'] });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  });
  const toSignIn = () => { setMode('login'); document.getElementById('auth')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); };

  return (
    <div className="min-h-screen text-body">
      <header className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-7 gap-y-4 px-8 py-[18px]">
        <Logo />
        <nav aria-label="Site" className="flex flex-wrap gap-1 font-medium text-muted">
          <a href="#how" className="px-3 py-2.5 hover:text-ink">How it works</a>
          <a href="#features" className="px-3 py-2.5 hover:text-ink">Features</a>
          <a href="#interview" className="px-3 py-2.5 hover:text-ink">Voice interviews</a>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <Button variant="text" onClick={toSignIn}>Sign in</Button>
        </div>
      </header>

      <section className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-14 px-8 pt-12 pb-[72px]">
        <div className="flex flex-[1_1_520px] flex-col gap-6">
          <span className="self-start rounded-full bg-accent-soft px-3.5 py-1.5 text-body-sm font-bold text-accent-ink">New · practise interviews out loud, with replay</span>
          <h1 className="font-display text-[44px] leading-[1.04] font-extrabold tracking-[-0.035em] md:text-[60px]">Move into tech, one clear step at a time.</h1>
          <p className="max-w-[560px] text-[19px] leading-[1.6] text-muted">CareerPilot maps your skills to real tech roles, builds a learning plan around your week, and gets you interview‑ready, all in one place that remembers your progress.</p>
          <div className="flex flex-wrap gap-5 text-[15px] text-muted">
            {['Free to start', 'Works without an AI key', 'Your data stays yours'].map((x) => <span key={x} className="inline-flex items-center gap-2"><span className="font-extrabold text-success" aria-hidden>✓</span>{x}</span>)}
          </div>
        </div>

        <form id="auth" onSubmit={onSubmit} noValidate aria-label={up ? 'Start your plan' : 'Welcome back'} className="flex w-full max-w-[460px] flex-[1_1_400px] flex-col gap-4 rounded-[28px] border border-line bg-surface p-8">
          <div role="tablist" className="grid grid-cols-2 rounded-[14px] bg-surface-2 p-1">
            {(['register', 'login'] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={cx('h-10 cursor-pointer rounded-[10px] text-[15px] font-semibold text-ink', mode === m ? 'bg-surface' : 'bg-transparent')}>{m === 'register' ? 'Create account' : 'Sign in'}</button>
            ))}
          </div>
          <h2 className="mt-1 font-display text-[24px] font-bold">{up ? 'Start your plan' : 'Welcome back'}</h2>
          {up && <Field label="Display name"><Input autoComplete="name" placeholder="e.g. Linh Pham" className={input} {...register('displayName')} /></Field>}
          <Field label="Email" error={formState.errors.email?.message}><Input type="email" autoComplete="email" placeholder="you@example.com" className={input} {...register('email')} /></Field>
          <Field label="Password" error={formState.errors.password?.message}><Input type="password" autoComplete={up ? 'new-password' : 'current-password'} placeholder="At least 8 characters" className={input} {...register('password')} /></Field>
          {error && <div role="alert" className="text-body-sm text-vermillion">{error}</div>}
          <Button variant="primary" type="submit" loading={formState.isSubmitting} className="h-[52px] rounded-[14px] text-body">{up ? 'Create free account' : 'Sign in'}</Button>
          <span className="text-center text-[13px] text-muted">{up ? 'New accounts start with a 5‑minute guided setup.' : 'Your profile, CVs and interviews are private to your account.'}</span>
        </form>
      </section>

      <section id="how" className="border-y border-line bg-surface">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-8 px-8 py-16">
          <div className="flex max-w-[640px] flex-col gap-2">
            <span className="text-body-sm font-bold tracking-[.06em] text-primary-ink uppercase">How it works</span>
            <h2 className="font-display text-[32px] font-extrabold tracking-[-0.025em] md:text-[38px]">Five phases. Always one next step.</h2>
          </div>
          <ol className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
            {PHASES.map((p, i) => (
              <li key={p.title} className="flex flex-col gap-2.5 rounded-[20px] bg-canvas p-[22px]">
                <span className={cx('inline-flex size-10 items-center justify-center rounded-[12px] font-display text-[17px] font-extrabold', p.tone)}>{i + 1}</span>
                <span className="font-display text-[18px] font-bold">{p.title}</span>
                <span className="text-[15px] leading-normal text-muted">{p.desc}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="features" className="mx-auto grid max-w-[1240px] grid-cols-[repeat(auto-fit,minmax(min(320px,100%),1fr))] gap-4 px-8 py-[72px]">
        {FEATURES.map((f) => (
          <div key={f.title} className="card flex flex-col gap-2.5 rounded-[20px] p-6">
            <span className={cx('inline-flex size-11 items-center justify-center rounded-[12px]', f.tone)}>{f.icon}</span>
            <span className="font-display text-[19px] font-bold">{f.title}</span>
            <span className="text-[15px] leading-[1.55] text-muted">{f.desc}</span>
          </div>
        ))}
      </section>

      <section id="interview" className="mx-auto mb-[72px] max-w-[1240px] px-8">
        <div className="flex flex-wrap items-center gap-10 rounded-[32px] bg-stage p-8 text-white md:p-12 dark:bg-surface">
          <div className="flex flex-[1_1_420px] flex-col gap-4">
            <span className="self-start rounded-full bg-marigold px-3 py-1.5 text-[13px] font-extrabold text-[#16161d]">VOICE INTERVIEWS</span>
            <h2 className="font-display text-[32px] leading-[1.1] font-extrabold tracking-[-0.025em] md:text-[38px]">Rehearse out loud. Replay every answer.</h2>
            <p className="text-[17px] leading-[1.6] text-[#c9cdda]">An AI interviewer asks role‑specific questions by voice. Record video or audio, then jump to any answer with feedback on structure, clarity and evidence.</p>
            <a href="#auth" onClick={() => setMode('register')} className="inline-flex h-[50px] items-center gap-2.5 self-start rounded-[14px] bg-white px-[22px] font-bold text-[#16161d]">Try a sample interview</a>
          </div>
          <div className="flex flex-[1_1_360px] flex-col items-center gap-[18px] rounded-[24px] bg-[#2a2f45] p-7">
            <span className="inline-flex size-24 items-center justify-center rounded-full bg-primary font-display text-[32px] font-extrabold outline-3 outline-offset-8 outline-marigold">M</span>
            <div className="flex h-8 items-center gap-1" aria-hidden>{WAVE.map((h, i) => <span key={i} className="w-[5px] rounded-[3px] bg-marigold" style={{ height: h }} />)}</div>
            <span className="text-center font-display text-[18px] leading-[1.4] font-semibold">“Tell me about a time you improved the performance of a React app.”</span>
          </div>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1240px] flex-wrap justify-between gap-3 px-8 py-6 text-body-sm text-muted">
          <span>© {new Date().getFullYear()} CareerPilot</span>
          <span>Privacy · Terms · Status</span>
        </div>
      </footer>
    </div>
  );
}
