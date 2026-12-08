import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from './api';

export interface Me { id: number; email: string; displayName: string }
export interface Meta {
  ai: { configured: boolean; provider: string; model: string | null };
  taskDimensions: { key: string; label: string; description: string }[];
  workValues: { key: string; label: string }[];
  skills: { slug: string; name: string; category: string }[];
  roles: { slug: string; name: string }[];
}

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api.get<{ user: Me | null }>('/auth/me').then((r) => r.user), staleTime: 60_000 });
export const useMeta = () => useQuery({ queryKey: ['meta'], queryFn: () => api.get<Meta>('/meta'), staleTime: 5 * 60_000 });

/** Mutation that invalidates the given query keys on success. */
export function useAction<TVars, TResult>(fn: (v: TVars) => Promise<TResult>, invalidate: QueryKey[] = [], onSuccess?: (r: TResult) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (r) => {
      await Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k })));
      onSuccess?.(r);
    },
  });
}

export type Theme = 'light' | 'dark' | 'system';
const THEME_EVENT = 'cp-theme-change';
export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(() => {
    try { return (localStorage.getItem('cp-theme') as Theme) || 'system'; } catch { return 'system'; }
  });
  useEffect(() => {
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    try { localStorage.setItem('cp-theme', theme); } catch { /* storage unavailable */ }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  // Several toggles can be mounted at once (mobile bar + page header); keep them in step.
  useEffect(() => {
    const sync = (e: Event) => setThemeState((e as CustomEvent<Theme>).detail);
    window.addEventListener(THEME_EVENT, sync);
    return () => window.removeEventListener(THEME_EVENT, sync);
  }, []);
  const setTheme = (t: Theme) => { setThemeState(t); window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: t })); };
  const dark = theme === 'dark' || (theme === 'system' && typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark');
  return { theme, setTheme, dark, toggle: () => setTheme(dark ? 'light' : 'dark') };
}

/** Per-browser display preferences from Settings: text size and reduced motion (applied as html data attributes). */
export type TextSize = 'small' | 'default' | 'large';
export interface DisplayPrefs { textSize: TextSize; reduceMotion: boolean }
const PREFS_KEY = 'cp-display';
function readPrefs(): DisplayPrefs {
  try { return { textSize: 'default', reduceMotion: false, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') }; } catch { return { textSize: 'default', reduceMotion: false }; }
}
export function applyDisplayPrefs(p: DisplayPrefs = readPrefs()) {
  const el = document.documentElement;
  el.dataset.textSize = p.textSize;
  if (p.reduceMotion) el.dataset.reduceMotion = 'true'; else delete el.dataset.reduceMotion;
}
export function useDisplayPrefs() {
  const [prefs, setPrefs] = useState<DisplayPrefs>(readPrefs);
  const update = (patch: Partial<DisplayPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
    applyDisplayPrefs(next);
  };
  return { prefs, update };
}
