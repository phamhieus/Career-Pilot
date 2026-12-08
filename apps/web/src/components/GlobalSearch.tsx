import { useQuery } from '@tanstack/react-query';
import { Briefcase, Compass, Search, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../lib/api';
import { useMeta } from '../lib/hooks';
import type { JobListItem } from '../lib/types';
import { cx } from './ui';

const OPEN_EVENT = 'cp:open-search';
/** Opens the global search from anywhere (buttons, menus). Ctrl/⌘ K does the same. */
export const openSearch = () => window.dispatchEvent(new Event(OPEN_EVENT));
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const SEARCH_SHORTCUT = isMac ? '⌘ K' : 'Ctrl K';

/** Search field look-alike from the design ("Search roles, jobs, skills… Ctrl K"); opens the search dialog. */
export function SearchTrigger({ className }: { className?: string }) {
  return (
    <button type="button" onClick={openSearch} aria-label="Search roles, jobs and skills" aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
      className={cx('flex h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-[12px] border border-line bg-surface px-3.5 text-left text-[15px] text-muted transition-colors hover:border-primary/40', className)}>
      <Search className="size-[18px] shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">Search roles, jobs, skills…</span>
      <kbd className="rounded-[6px] border border-line px-1.5 py-0.5 font-sans text-caption">{SEARCH_SHORTCUT}</kbd>
    </button>
  );
}

interface Hit { key: string; group: 'Roles' | 'Skills' | 'Jobs'; label: string; hint?: string; to: string; icon: ReactNode }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Global search dialog: roles and skills match instantly from cached metadata; jobs are searched on the server as you type. */
export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const meta = useMeta();
  const input = useRef<HTMLInputElement>(null);
  const restore = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const show = () => { restore.current = document.activeElement as HTMLElement | null; setOpen(true); };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); show(); }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_EVENT, show);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener(OPEN_EVENT, show); };
  }, []);
  useEffect(() => { if (open) requestAnimationFrame(() => input.current?.focus()); }, [open]);
  useEffect(() => { const id = setTimeout(() => setDebounced(q.trim()), 200); return () => clearTimeout(id); }, [q]);

  const jobs = useQuery({
    queryKey: ['search-jobs', debounced],
    enabled: open && debounced.length >= 2,
    staleTime: 30_000,
    queryFn: () => api.get<{ items: JobListItem[] }>(`/jobs?q=${encodeURIComponent(debounced)}&limit=5`),
  });

  const hits = useMemo<Hit[]>(() => {
    const term = norm(q.trim());
    if (!term) return [];
    const rank = (name: string) => { const n = norm(name); return n.startsWith(term) ? 0 : n.split(/[\s/&-]+/).some((w) => w.startsWith(term)) ? 1 : n.includes(term) ? 2 : -1; };
    const pick = <T extends { name: string }>(list: T[], n: number) => list.map((x) => ({ x, r: rank(x.name) })).filter((v) => v.r >= 0).sort((a, b) => a.r - b.r || a.x.name.localeCompare(b.x.name)).slice(0, n).map((v) => v.x);
    const roles: Hit[] = pick(meta.data?.roles ?? [], 5).map((r) => ({ key: `r:${r.slug}`, group: 'Roles', label: r.name, hint: 'Role profile', to: `/atlas/${r.slug}`, icon: <Compass className="size-4" /> }));
    const skills: Hit[] = pick(meta.data?.skills ?? [], 5).map((s) => ({ key: `s:${s.slug}`, group: 'Skills', label: s.name, hint: `${s.category} · jobs asking for it`, to: `/jobs?q=${encodeURIComponent(s.name)}`, icon: <Sparkles className="size-4" /> }));
    const found: Hit[] = debounced === q.trim() ? (jobs.data?.items ?? []).map((j) => ({ key: `j:${j.id}`, group: 'Jobs', label: j.title, hint: [j.company, j.location].filter(Boolean).join(' · '), to: `/jobs/${j.id}`, icon: <Briefcase className="size-4" /> })) : [];
    const all: Hit = { key: 'all-jobs', group: 'Jobs', label: `Search all jobs for “${q.trim()}”`, to: `/jobs?q=${encodeURIComponent(q.trim())}`, icon: <Search className="size-4" /> };
    return [...roles, ...skills, ...found, all];
  }, [q, debounced, meta.data, jobs.data]);


  if (!open) return null;
  const close = () => { setOpen(false); setQ(''); setDebounced(''); restore.current?.focus?.(); };
  const go = (h: Hit) => { close(); navigate(h.to); };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(hits.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter' && hits[active]) { e.preventDefault(); go(hits[active]); }
  };
  const groups = (['Roles', 'Skills', 'Jobs'] as const).map((g) => ({ g, items: hits.filter((h) => h.group === g) })).filter((x) => x.items.length);
  const activeId = hits[active] ? `search-opt-${hits[active].key}` : undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 px-4 pt-[12vh]" onMouseDown={close}>
      <div role="dialog" aria-modal="true" aria-label="Search" onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKeyDown}
        className="flex max-h-[70vh] w-full max-w-[600px] flex-col overflow-hidden rounded-[18px] border border-line bg-surface shadow-mockup">
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search className="size-[18px] shrink-0 text-muted" aria-hidden />
          <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} placeholder="Search roles, jobs, skills…" aria-label="Search roles, jobs and skills"
            role="combobox" aria-expanded={hits.length > 0} aria-controls="global-search-results" aria-activedescendant={activeId} aria-autocomplete="list"
            className="h-14 min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-faint" />
          <button type="button" onClick={close} aria-label="Close search" className="inline-flex size-9 items-center justify-center rounded-[10px] text-muted hover:bg-surface-2 hover:text-ink"><X className="size-4" /></button>
        </div>
        <div id="global-search-results" role="listbox" aria-label="Results" className="overflow-y-auto p-2">
          {!q.trim() && <p className="px-3 py-6 text-center text-body-sm text-muted">Type a role (“frontend”), a skill (“React”) or a company.</p>}
          {groups.map(({ g, items }) => (
            <div key={g} role="group" aria-label={g} className="mb-1">
              <div className="px-3 pt-2 pb-1 text-caption font-semibold tracking-[.06em] text-muted uppercase">{g}</div>
              {items.map((h) => {
                const i = hits.indexOf(h);
                return (
                  <div key={h.key} id={`search-opt-${h.key}`} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => go(h)}
                    className={cx('flex min-h-11 cursor-pointer items-center gap-3 rounded-[12px] px-3 py-2', i === active ? 'bg-primary-soft text-primary-ink' : 'text-ink')}>
                    <span className={cx('inline-flex size-8 shrink-0 items-center justify-center rounded-[10px]', i === active ? 'bg-surface' : 'bg-surface-2 text-ink-2')}>{h.icon}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{h.label}</span>{h.hint && <span className="block truncate text-caption text-muted">{h.hint}</span>}</span>
                  </div>
                );
              })}
            </div>
          ))}
          {searchingJobs(jobs.isFetching, q, debounced) && <p className="px-3 py-2 text-caption text-muted">Searching jobs…</p>}
        </div>
        <div className="flex gap-4 border-t border-line px-4 py-2 text-caption text-muted"><span>↑↓ to move</span><span>Enter to open</span><span>Esc to close</span></div>
      </div>
    </div>
  );
}

const searchingJobs = (fetching: boolean, q: string, debounced: string) => q.trim().length >= 2 && (fetching || debounced !== q.trim());
