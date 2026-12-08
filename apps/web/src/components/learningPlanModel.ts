import { ClipboardCheck, Code2, FileText, Globe, RotateCcw, Video, type LucideIcon } from 'lucide-react';
import type { Resource, Task } from '../lib/types';
import type { LearningFormat } from './LearningFormatPicker';
import type { YouTubeLearningSource } from './YouTubeLearningPlayer';

export interface LearningOption { nodeKey: string; label: string; projectBrief: string; docs: Resource[]; videos: Resource[]; series: YouTubeLearningSource[]; youtubeSearchUrl: string }
export interface PlanDetail {
  plan: { id: number; title: string; status: string; learningFormat: LearningFormat; weeklyHours: number; studyDaysPerWeek: number; startDate: string; deadline: string | null; projectedEndDate: string; totalHours: number; feasible: boolean; feasibilityNote: string; skippedNodeKeys: string[] };
  role: { slug: string; name: string };
  milestones: { id: number; title: string; targetDate: string; status: string; nodeKeys: string[] }[];
  tasks: Task[];
  revisions: { id: number; reason: string; summary: string; createdAt: string; changes: Record<string, unknown> }[];
  resources: Resource[];
  learningOptions: LearningOption[];
  videoSeries: YouTubeLearningSource[];
  stats: { done: number; total: number; doneHours: number; pastDue: number };
  jobSuggestions: { skillSlug: string; skillName: string; jobs: string[] }[];
}

/** How an item is studied — drives the coloured kind pill and the session viewer. */
export type ItemKind = 'video' | 'web' | 'docs' | 'practice' | 'assessment' | 'review';
export const KIND: Record<ItemKind, { label: string; cls: string; Icon: LucideIcon }> = {
  video: { label: 'YouTube', cls: 'bg-accent-soft text-accent-ink', Icon: Video },
  web: { label: 'Website', cls: 'bg-info/10 text-info', Icon: Globe },
  docs: { label: 'Docs', cls: 'bg-success-soft text-success', Icon: FileText },
  practice: { label: 'Practice', cls: 'bg-primary-soft text-primary-ink', Icon: Code2 },
  assessment: { label: 'Assessment', cls: 'bg-rec-soft text-vermillion', Icon: ClipboardCheck },
  review: { label: 'Review', cls: 'bg-accent-soft text-accent-ink', Icon: RotateCcw },
};

export const isClosed = (t: Task) => t.status === 'done' || t.status === 'skipped';
export const fmtHours = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : `${+h.toFixed(1)} h`);

export function taskKind(t: Task, resources: Resource[], format: LearningFormat): ItemKind {
  if (t.type === 'remedial') return 'review';
  if (t.type === 'assessment') return 'assessment';
  if (t.type === 'practice' || t.type === 'project') return 'practice';
  if (/^Watch on YouTube/i.test(t.title)) return 'video';
  const types = resources.filter((r) => t.resourceIds.includes(r.id)).map((r) => r.type);
  if (types.some((x) => /video/i.test(x))) return 'video';
  if (types.some((x) => /doc|guide|book|article|reference/i.test(x))) return 'docs';
  if (types.length) return 'web';
  return format === 'youtube' ? 'video' : 'docs';
}

export interface PlanSession { key: string; n: number; date: string | null; tasks: Task[] }
/** A session is one sitting: the tasks scheduled on the same day. Items not scheduled yet are grouped by topic. */
export function weekSessions(tasks: Task[]): PlanSession[] {
  const dated = new Map<string, Task[]>();
  const undated = new Map<string, Task[]>();
  for (const t of tasks) {
    const [map, key] = t.scheduledDate ? [dated, t.scheduledDate] : [undated, t.nodeKey];
    map.set(key, [...(map.get(key) ?? []), t]);
  }
  const out = [...[...dated.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, ts]) => ({ key: `d:${date}`, date, tasks: ts })), ...[...undated.entries()].map(([k, ts]) => ({ key: `n:${k}`, date: null, tasks: ts }))];
  return out.map((s, i) => ({ ...s, n: i + 1 }));
}

export type SessionState = 'done' | 'progress' | 'next' | 'todo';
export const SESSION_STATE: Record<SessionState, { label: string; cls: string; cta: string }> = {
  done: { label: 'Done', cls: 'bg-success-soft text-success', cta: 'Review' },
  progress: { label: 'In progress', cls: 'bg-accent-soft text-accent-ink', cta: 'Continue' },
  next: { label: 'Up next', cls: 'bg-primary-soft text-primary-ink', cta: 'Start' },
  todo: { label: 'Not started', cls: 'bg-surface-2 text-muted', cta: 'Open' },
};
export function sessionStates(sessions: PlanSession[]): SessionState[] {
  let nextGiven = false;
  return sessions.map((s) => {
    const closed = s.tasks.filter(isClosed).length;
    if (closed === s.tasks.length) return 'done';
    if (closed > 0 && !nextGiven) { nextGiven = true; return 'progress'; }
    if (!nextGiven) { nextGiven = true; return 'next'; }
    return 'todo';
  });
}

export const sessionName = (s: PlanSession) => `Session ${s.n} · ${s.tasks[0].title}${s.tasks.length > 1 ? ` + ${s.tasks.length - 1} more` : ''}`;
export const shortDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

export function weekRange(startDate: string, w: number) {
  const start = new Date(`${startDate.slice(0, 10)}T00:00:00`);
  start.setDate(start.getDate() + w * 7);
  const end = new Date(start); end.setDate(end.getDate() + 6);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const f = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return { text: `${f(start)} – ${f(end)}`, isNow: today >= start && today <= end };
}
