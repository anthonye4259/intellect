import { buildDailyDigest } from '../apps/browser-extension/lib/daily-digest';
import type { SavedInsight, WorkspaceItem } from '@intellect/personal-memory';
import { describe, expect, it } from 'vitest';

const now = new Date('2026-12-06T18:00:00.000Z');

function insight(overrides: Partial<SavedInsight> = {}): SavedInsight {
  return {
    id: 'insight-1',
    url: 'https://example.com/research',
    title: 'A useful research result',
    summary: 'The result changes how the project should be evaluated.',
    whyItMatters: 'It affects the current decision.',
    potentialEffect: 'It could reduce unnecessary work.',
    suggestedAction: 'Compare the result with the current plan.',
    urgency: 'soon',
    capture: 'automatic',
    createdAt: '2026-12-06T12:00:00.000Z',
    ...overrides,
  };
}

function workspace(overrides: Partial<WorkspaceItem> = {}): WorkspaceItem {
  return {
    id: 'task-1',
    kind: 'task',
    title: 'Follow up with the team',
    content: 'Share the relevant evidence.',
    status: 'open',
    createdAt: '2026-12-06T13:00:00.000Z',
    updatedAt: '2026-12-06T13:00:00.000Z',
    ...overrides,
  };
}

describe('daily reading digest', () => {
  it('creates a source-backed digest with actions and relevance-based missed items', () => {
    const result = buildDailyDigest(
      [insight()],
      [workspace()],
      now,
    );

    expect(result?.item.title).toContain('Daily digest');
    expect(result?.item.content).toContain('What stood out');
    expect(result?.item.content).toContain('Action points');
    expect(result?.item.content).toContain('Compare the result with the current plan.');
    expect(result?.item.content).toContain('You may have missed');
    expect(result?.item.content).toContain('https://example.com/research');
    expect(result?.actionCount).toBe(2);
    expect(result?.missedCount).toBe(1);
  });

  it('does not create a digest for an empty or stale window', () => {
    expect(buildDailyDigest([], [], now)).toBeUndefined();
    expect(buildDailyDigest([insight({ createdAt: '2026-12-01T12:00:00.000Z' })], [], now)).toBeUndefined();
  });

  it('does not count a previous digest as new reading', () => {
    const result = buildDailyDigest([], [workspace({
      id: 'daily-digest:2026-12-05',
      kind: 'note',
      title: 'Daily digest — December 5, 2026',
      content: 'An earlier digest',
      capture: 'automatic',
    })], now);

    expect(result).toBeUndefined();
  });
});
