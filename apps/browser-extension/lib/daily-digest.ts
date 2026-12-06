import type { SavedInsight, WorkspaceItem } from '@intellect/personal-memory';

export interface DailyDigestResult {
  item: WorkspaceItem;
  insightCount: number;
  noteCount: number;
  actionCount: number;
  missedCount: number;
}

const MAX_ITEMS = 8;
const MAX_ACTIONS = 8;
const MAX_MISSED = 4;

function compact(value: string, limit = 360): string {
  const normalized = value.replace(/\s+/g, ' ').trim();
  return normalized.length > limit ? `${normalized.slice(0, limit - 1).trimEnd()}…` : normalized;
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function displayDate(date: Date): string {
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

function isRecent(value: string, since: number, until: number): boolean {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp >= since && timestamp <= until;
}

function urgencyRank(value: SavedInsight['urgency']): number {
  return value === 'now' ? 0 : value === 'soon' ? 1 : value === 'watch' ? 2 : 3;
}

function actionForInsight(insight: SavedInsight): string | undefined {
  if (insight.suggestedAction?.trim()) return compact(insight.suggestedAction, 260);
  if (insight.urgency === 'now') return `Review “${compact(insight.title, 120)}” today and decide whether it changes an immediate action.`;
  if (insight.urgency === 'soon') return `Review “${compact(insight.title, 120)}” soon and capture the next step if it affects your work.`;
  return undefined;
}

function insightKey(insight: SavedInsight): string {
  return `${insight.title.trim().toLowerCase()}|${insight.url}`;
}

function noteKey(note: WorkspaceItem): string {
  return `${note.title.trim().toLowerCase()}|${note.sourceUrl ?? ''}`;
}

/**
 * Builds a local, source-backed digest from the pages Intellect actually
 * analyzed during the requested window. It deliberately does not inspect
 * browser history or claim to know what the user missed outside extracted
 * page content; the missed section is a relevance-based suggestion.
 */
export function buildDailyDigest(
  insights: SavedInsight[],
  workspace: WorkspaceItem[],
  now = new Date(),
  windowMs = 24 * 60 * 60 * 1_000,
): DailyDigestResult | undefined {
  const until = now.getTime();
  const since = until - windowMs;
  const recentInsights = insights
    .filter((insight) => isRecent(insight.createdAt, since, until))
    .sort((left, right) => urgencyRank(left.urgency) - urgencyRank(right.urgency) || right.createdAt.localeCompare(left.createdAt));
  const insightKeys = new Set(recentInsights.map(insightKey));
  const recentNotes = workspace
    .filter((item) => item.kind === 'note' && item.status === 'open' && !item.id.startsWith('daily-digest:'))
    .filter((item) => isRecent(item.createdAt, since, until))
    .filter((item) => !insightKeys.has(noteKey(item)))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const recentTasks = workspace
    .filter((item) => item.kind === 'task' && item.status === 'open')
    .filter((item) => isRecent(item.updatedAt, since, until))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));

  if (recentInsights.length === 0 && recentNotes.length === 0 && recentTasks.length === 0) return undefined;

  const entries = [
    ...recentInsights.slice(0, MAX_ITEMS).map((insight) => `• ${compact(insight.title, 150)} — ${compact(insight.summary)}`),
    ...recentNotes.slice(0, Math.max(0, MAX_ITEMS - recentInsights.length)).map((note) => `• ${compact(note.title, 150)} — ${compact(note.content)}`),
  ].slice(0, MAX_ITEMS);
  const actionPoints = [
    ...recentTasks.map((task) => `• ${compact(task.title, 180)}${task.content ? ` — ${compact(task.content, 220)}` : ''}`),
    ...recentInsights.map(actionForInsight).filter((action): action is string => Boolean(action)).map((action) => `• ${action}`),
  ].slice(0, MAX_ACTIONS);
  const missed = recentInsights
    .filter((insight) => insight.urgency === 'now' || insight.urgency === 'soon' || insight.category === 'risk')
    .slice(0, MAX_MISSED)
    .map((insight) => `• ${compact(insight.title, 150)} — ${compact(insight.whyItMatters, 260)}${insight.potentialEffect ? ` Possible effect: ${compact(insight.potentialEffect, 220)}` : ''}`);
  const sources = [...recentInsights, ...recentNotes]
    .filter((item) => 'url' in item ? Boolean(item.url) : Boolean(item.sourceUrl))
    .slice(0, MAX_ITEMS)
    .map((item) => 'url' in item ? `• ${compact(item.title, 150)} — ${item.url}` : `• ${compact(item.sourceTitle ?? item.title, 150)} — ${item.sourceUrl}`);
  const sections = [
    `Summary\nYou had ${recentInsights.length + recentNotes.length} source-backed item${recentInsights.length + recentNotes.length === 1 ? '' : 's'} worth keeping from the last day. This digest only uses pages Intellect actually analyzed and notes saved locally.`,
    `What stood out\n${entries.join('\n')}`,
    `Action points\n${actionPoints.length ? actionPoints.join('\n') : '• No clear action point was identified. Keep the useful context for reference.'}`,
    `You may have missed\n${missed.length ? `${missed.join('\n')}\n\nThese are relevance-based suggestions from extracted page content, not facts about anything Intellect could not read.` : '• No additional high-urgency item was identified in the extracted content.'}`,
    sources.length ? `Sources\n${sources.join('\n')}` : '',
  ].filter(Boolean);
  const createdAt = now.toISOString();
  return {
    item: {
      id: `daily-digest:${dayKey(now)}`,
      kind: 'note',
      title: `Daily digest — ${displayDate(now)}`,
      content: sections.join('\n\n').slice(0, 4_000),
      capture: 'automatic',
      status: 'open',
      sourceTitle: 'Intellect daily digest',
      createdAt,
      updatedAt: createdAt,
    },
    insightCount: recentInsights.length,
    noteCount: recentNotes.length,
    actionCount: actionPoints.length,
    missedCount: missed.length,
  };
}
