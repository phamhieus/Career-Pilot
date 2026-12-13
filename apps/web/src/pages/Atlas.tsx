import { useQuery } from '@tanstack/react-query';
import { LayoutGrid, Network, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AtlasMap, DifficultyLegend, FamilyDot, type CareerMapData } from '../components/AtlasMap';
import { cx, ErrorState, Loading, PageHeader } from '../components/ui';
import { api } from '../lib/api';
import type { ProfileResponse } from '../lib/types';

interface AtlasFamily { id: number; slug: string; name: string; description: string; roles: { slug: string; name: string; summary: string; roadmap: 'curated' | 'generated' | null; activeJobs: number; demoJobs: number }[] }
type View = 'roles' | 'map';

export default function Atlas() {
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'map' ? 'map' : 'roles';
  const [q, setQ] = useState('');
  const [family, setFamily] = useState<string | null>(null);
  const atlas = useQuery({ queryKey: ['atlas'], queryFn: () => api.get<AtlasFamily[]>('/atlas') });
  const map = useQuery({ queryKey: ['career-map'], queryFn: () => api.get<CareerMapData>('/career-map') });
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api.get<ProfileResponse>('/profile') });
  const current = profile.data?.profile.currentRoleSlug ?? null;
  const targets = profile.data?.profile.targetRoleSlugs ?? [];
  const selected = params.get('role') ?? current ?? map.data?.nodes[0]?.slug ?? null;

  const filtered = useMemo(() => (atlas.data ?? []).filter((f) => !family || f.slug === family).map((f) => ({ ...f, roles: f.roles.filter((r) => !q || `${r.name} ${r.summary}`.toLowerCase().includes(q.toLowerCase())) })).filter((f) => f.roles.length), [atlas.data, q, family]);
  const famIndex = useMemo(() => new Map((atlas.data ?? []).map((f, i) => [f.slug, i])), [atlas.data]);
  const summaries = useMemo(() => Object.fromEntries((atlas.data ?? []).flatMap((f) => f.roles.map((r) => [r.slug, r.summary]))), [atlas.data]);
  const moves = (slug: string) => map.data?.edges.filter((e) => e.from === slug).length ?? 0;
  const roleCount = atlas.data?.reduce((n, f) => n + f.roles.length, 0) ?? 0;

  const setView = (v: View, role?: string) => setParams((p) => { const n = new URLSearchParams(p); if (v === 'map') n.set('view', 'map'); else n.delete('view'); if (role) n.set('role', role); return n; });
  const select = (slug: string) => setParams((p) => { const n = new URLSearchParams(p); n.set('role', slug); return n; }, { replace: true });

  const views: [View, string, typeof LayoutGrid][] = [['roles', 'Roles', LayoutGrid], ['map', 'Map', Network]];
  const chips: [string | null, string][] = [[null, 'All'], ...(atlas.data ?? []).map((f): [string, string] => [f.slug, f.name])];

  return (
    <>
      <PageHeader eyebrow="Discover" title="Career Atlas"
        subtitle={atlas.data ? `${roleCount} tech roles in ${atlas.data.length} career families. Browse what each role does, or switch to the map to see realistic moves between roles and how hard each one is.` : 'Browse what each tech role does, or switch to the map to see realistic moves between roles and how hard each one is.'} />

      <div className="flex flex-col gap-[22px]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="View" className="inline-flex rounded-[12px] bg-surface-2 p-1">
            {views.map(([id, l, Icon]) => (
              <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)} className={cx('inline-flex h-10 cursor-pointer items-center gap-2 rounded-[9px] px-4 text-body-sm font-semibold transition-colors', view === id ? 'bg-surface text-ink' : 'text-muted hover:text-ink')}>
                <Icon className="size-4" aria-hidden />{l}
              </button>
            ))}
          </div>
          <label className="flex h-11 min-w-0 flex-[0_1_300px] items-center gap-2.5 rounded-[12px] border border-line bg-surface px-3.5 text-muted focus-within:border-primary">
            <Search className="size-[18px] shrink-0" aria-hidden />
            <input aria-label="Search roles" placeholder="Search roles…" value={q} onChange={(e) => setQ(e.target.value)} className="min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-none placeholder:text-faint" />
          </label>
        </div>

        {view === 'roles' && (
          <>
            <div role="tablist" aria-label="Career families" className="flex flex-wrap gap-1.5">
              {chips.map(([id, l]) => (
                <button key={id ?? 'all'} type="button" role="tab" aria-selected={family === id} onClick={() => setFamily(id)} className={cx('h-9 cursor-pointer rounded-full border px-3 text-[13px] font-semibold transition-colors', family === id ? 'border-primary bg-primary-soft text-primary-ink' : 'border-line bg-surface text-ink hover:border-primary/40')}>{l}</button>
              ))}
            </div>
            {atlas.isLoading && <Loading rows={6} />}
            {atlas.error && <ErrorState error={atlas.error} retry={atlas.refetch} />}
            {atlas.data && filtered.length === 0 && <p className="text-muted">No roles match “{q}”.</p>}
            <div className="flex flex-col gap-7">
              {filtered.map((f) => (
                <section key={f.slug} aria-label={f.name} className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
                    <FamilyDot index={famIndex.get(f.slug) ?? 0} />
                    <h2 className="font-display text-[19px] font-bold">{f.name}</h2>
                    <span className="text-body-sm text-muted">{f.description}</span>
                  </div>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-3">
                    {f.roles.map((r) => {
                      const you = r.slug === current;
                      const target = !you && targets.includes(r.slug);
                      const n = moves(r.slug);
                      return (
                        <article key={r.slug} className={cx('flex flex-col gap-2 rounded-[18px] border bg-surface p-4', you ? 'border-accent-ink' : target ? 'border-primary' : 'border-line')}>
                          <div className="flex flex-wrap items-center gap-2">
                            <Link to={`/atlas/${r.slug}`} className="text-body font-bold hover:text-primary-ink">{r.name}</Link>
                            {you && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-extrabold text-accent-ink">YOU</span>}
                            {target && <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-extrabold text-primary-ink">TARGET</span>}
                          </div>
                          <span className="text-body-sm leading-normal text-muted">{r.summary}</span>
                          <span className="rounded-[10px] bg-canvas px-2.5 py-1.5 text-caption font-semibold text-muted">{f.slug === 'tech-leadership' ? 'Experienced practitioner → Lead → Organisation‑wide' : 'Junior → Middle → Senior'}</span>
                          <div className="mt-auto flex flex-wrap gap-2 pt-1">
                            <Link to={`/matching?role=${r.slug}`} className="inline-flex h-[38px] items-center rounded-[10px] border border-line px-3 text-[13px] font-semibold hover:border-primary/50">See my match</Link>
                            {n > 0 && (
                              <button type="button" onClick={() => setView('map', r.slug)} className="inline-flex h-[38px] cursor-pointer items-center gap-1.5 rounded-[10px] bg-primary-soft px-3 text-[13px] font-semibold text-primary-ink hover:brightness-[0.97]">
                                <Network className="size-3.5" aria-hidden />{n} move{n === 1 ? '' : 's'} on the map
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}

        {view === 'map' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <DifficultyLegend />
              {current && <button type="button" onClick={() => select(current)} className="h-[38px] cursor-pointer rounded-[10px] bg-primary-soft px-3.5 text-body-sm font-semibold text-primary-ink hover:brightness-[0.97]">Focus my current role</button>}
            </div>
            {map.isLoading && <Loading rows={4} />}
            {map.error && <ErrorState error={map.error} retry={map.refetch} />}
            {map.data && <AtlasMap data={map.data} selected={selected} onSelect={select} current={current} targets={targets} query={q} summaries={summaries} />}
          </>
        )}
      </div>
    </>
  );
}
