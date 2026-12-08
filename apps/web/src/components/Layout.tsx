import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, BookOpenCheck, Briefcase, ChartLine, ClipboardCheck, Compass, FileText, GraduationCap, LayoutDashboard, LogOut, Menu, Mic,
  Network, Search, SlidersHorizontal, Target, User, X,
} from 'lucide-react';
import { GlobalSearch, openSearch } from './GlobalSearch';
import { Suspense, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { api } from '../lib/api';
import { useMe, useMeta } from '../lib/hooks';
import { JourneyCard } from './Guide';
import { cx, Loading, ThemeToggle } from './ui';

const ic = 'size-[18px]';
const NAV: { group: string; items: { to: string; label: string; icon: ReactNode; badge?: string }[] }[] = [
  { group: '', items: [{ to: '/dashboard', label: 'Home', icon: <LayoutDashboard className={ic} /> }] },
  { group: 'Discover', items: [
    { to: '/atlas', label: 'Career Atlas', icon: <Compass className={ic} /> },
    { to: '/matching', label: 'Role Matching', icon: <Target className={ic} /> },
    { to: '/profile', label: 'Profile & Skills', icon: <User className={ic} /> },
    { to: '/career-map', label: 'Career Map', icon: <Network className={ic} /> },
    { to: '/market', label: 'Job Market', icon: <ChartLine className={ic} /> },
  ] },
  { group: 'Grow', items: [
    { to: '/learning', label: 'Learning Plan', icon: <GraduationCap className={ic} /> },
    { to: '/assessments', label: 'Assessments', icon: <ClipboardCheck className={ic} /> },
    { to: '/interviews', label: 'Mock Interviews', icon: <Mic className={ic} />, badge: 'Voice' },
  ] },
  { group: 'Apply', items: [
    { to: '/jobs', label: 'Jobs', icon: <Briefcase className={ic} /> },
    { to: '/resume', label: 'CV Builder', icon: <FileText className={ic} /> },
    { to: '/applications', label: 'Applications', icon: <BookOpenCheck className={ic} /> },
  ] },
  { group: '', items: [{ to: '/settings', label: 'Settings', icon: <SlidersHorizontal className={ic} /> }] },
];

export function LogoMark({ className = 'size-8' }: { className?: string }) {
  return <svg viewBox="0 0 32 32" className={className} aria-hidden><rect width="32" height="32" rx="9" fill="var(--cp-primary)" /><path d="M9 21l7-11 7 11" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /><circle cx="16" cy="22" r="2.2" fill="var(--cp-marigold)" /></svg>;
}
export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      <span className="font-display text-[18px] font-bold tracking-tight">CareerPilot</span>
    </div>
  );
}

export const initials = (name?: string) => (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

const navCls = (active: boolean) => cx('flex min-h-[42px] items-center gap-3 rounded-[12px] px-3 text-[15px] transition-colors duration-200', active ? 'bg-primary-soft font-semibold text-primary-ink' : 'font-medium text-muted hover:bg-black/[0.04] hover:text-ink dark:hover:bg-white/5');

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const me = useMe();
  const meta = useMeta();
  const qc = useQueryClient();
  // Career-switch line under the name ("QA Engineer → Frontend Developer"), from the profile's current and first target role.
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api.get<{ profile: { currentRoleSlug: string | null; targetRoleSlugs: string[] } }>('/profile'), enabled: !!me.data, staleTime: 60_000 });
  const roleName = (slug?: string | null) => (slug ? meta.data?.roles.find((r) => r.slug === slug)?.name : undefined);
  const target = roleName(profile.data?.profile.targetRoleSlugs?.[0]);
  const pivot = target ? `${roleName(profile.data?.profile.currentRoleSlug) ?? 'Career switcher'} → ${target}` : null;
  const logout = async () => {
    await api.post('/auth/logout');
    qc.clear();
    window.location.href = '/';
  };
  return (
    <nav aria-label="Main" className="flex min-h-full flex-col gap-4 px-4 pt-[18px] pb-5">
      <Link to="/dashboard" onClick={onNavigate} className="px-2 py-1"><Logo /></Link>
      <JourneyCard onNavigate={onNavigate} />
      {NAV.map((g, i) => (
        <div key={g.group || i} className="flex flex-col gap-0.5">
          {g.group && <div className="px-3 pb-1 text-caption font-semibold tracking-[.06em] text-muted uppercase">{g.group}</div>}
          {g.items.map((it) => (
            <NavLink key={it.to} to={it.to} onClick={onNavigate} className={({ isActive }) => navCls(isActive)}>
              {it.icon}<span className="flex-1 whitespace-nowrap">{it.label}</span>
              {it.badge && <span className="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-bold uppercase text-accent-ink">{it.badge}</span>}
            </NavLink>
          ))}
        </div>
      ))}
      {me.data && (
        <div className="mt-auto flex items-center gap-2.5 rounded-[14px] border border-line bg-surface p-2.5">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] font-bold text-accent-ink" aria-hidden>{initials(me.data.displayName)}</span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-body-sm font-semibold">{me.data.displayName}</span>
            {pivot ? (
              <span className="truncate text-caption text-muted" title={pivot}>{pivot}</span>
            ) : meta.data && (
              <Link to="/settings" onClick={onNavigate} className="truncate text-caption text-muted hover:text-ink" title="AI provider settings">
                {meta.data.ai.configured ? `AI · ${meta.data.ai.provider}` : 'Heuristic mode · add AI key'}
              </Link>
            )}
          </span>
          <button onClick={logout} aria-label="Sign out" className="inline-flex size-9 items-center justify-center rounded-[10px] text-muted hover:bg-black/5 hover:text-ink dark:hover:bg-white/5"><LogOut className="size-4" /></button>
        </div>
      )}
    </nav>
  );
}

/** Slim top bar for focus screens (interview setup, live call, replay): back link, breadcrumb, theme toggle. */
export function FocusBar({ back, children, right }: { back?: { to: string; label: string }; children?: ReactNode; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-line bg-canvas/95 px-4 py-3 backdrop-blur md:px-6">
      {back && <Link to={back.to} className="inline-flex h-11 items-center gap-2 rounded-[12px] pr-3 pl-2 font-semibold text-muted hover:text-ink"><ArrowLeft className="size-[18px]" />{back.label}</Link>}
      {children}
      <div className="ml-auto flex items-center gap-3">{right}<ThemeToggle /></div>
    </header>
  );
}

export function AppShell() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const fullBleed = loc.pathname.startsWith('/career-map');
  // Interview sessions and roadmaps are focused, full-screen views (no sidebar), as in the design.
  if (/^\/(interviews\/\d+|roadmap\/)/.test(loc.pathname)) {
    return <main id="main" className="min-h-screen"><Suspense fallback={<div className="p-8"><Loading rows={4} /></div>}><Outlet /></Suspense></main>;
  }
  // A learning plan and its study sessions are focused views too; the page draws its own sticky top bar.
  if (/^\/learning\/\d+/.test(loc.pathname)) {
    return <main id="main" className="mx-auto min-h-screen w-full max-w-[1280px] px-4 pb-12 md:px-8"><Suspense fallback={<div className="py-8"><Loading rows={4} /></div>}><Outlet /></Suspense><GlobalSearch /></main>;
  }
  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <aside className="sticky top-0 hidden h-screen w-[260px] shrink-0 overflow-y-auto border-r border-line lg:block"><Sidebar /></aside>
      {open && (
        <div className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={() => setOpen(false)}>
          <aside className="h-full w-[260px] overflow-y-auto bg-canvas" onClick={(e) => e.stopPropagation()}><Sidebar onNavigate={() => setOpen(false)} /></aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-canvas/90 px-4 backdrop-blur lg:hidden">
          <button className="inline-flex size-11 items-center justify-center rounded-[12px]" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>{open ? <X className="size-5" /> : <Menu className="size-5" />}</button>
          <Logo />
          <button type="button" onClick={openSearch} aria-label="Search roles, jobs and skills" className="ml-auto inline-flex size-11 items-center justify-center rounded-[12px] border border-line bg-surface text-ink hover:border-primary/50"><Search className="size-[18px]" /></button>
          <ThemeToggle />
        </header>
        <GlobalSearch />
        <main id="main" className={cx('w-full flex-1', fullBleed ? 'px-4 py-6 md:px-8' : 'max-w-[1180px] px-4 pt-7 pb-12 md:px-10')}>
          <Suspense fallback={<Loading rows={4} />}><Outlet /></Suspense>
        </main>
      </div>
    </div>
  );
}
