import {
  authorizeAction,
  buildActionDestination,
  createActionLogEntry,
  planAgentActions,
  validateActionProposal,
  workspaceActionItemId,
  type AgentPlanningContext,
} from '@intellect/action-engine';
import { parseActionLog } from '../apps/browser-extension/lib/storage';
import { describe, expect, it } from 'vitest';

const context: AgentPlanningContext = {
  insightId: 'insight-1',
  category: 'opportunity',
  title: 'Agentic shopping adoption',
  whyItMatters: 'This could affect the user’s commerce project.',
  potentialEffect: 'New distribution channels may emerge.',
  suggestedAction: 'Reach out to a potential partner and follow up soon.',
  sourceUrl: 'https://example.com/story',
  sourceTitle: 'AI shopping agents grow',
  sourceQuote: 'Sales through agents increased.',
  urgency: 'soon',
};

describe('guarded action engine', () => {
  it('plans useful actions without inventing irreversible tools', () => {
    const actions = planAgentActions(context, new Date('2026-01-01T12:00:00.000Z'));
    expect(actions.map((action) => action.tool)).toEqual([
      'open_source',
      'research_topic',
      'create_task',
      'draft_email',
      'draft_calendar',
    ]);
    expect(actions.some((action) => ['purchase', 'send', 'delete', 'publish'].includes(action.tool))).toBe(false);
  });

  it('requires explicit confirmation before opening account drafts', () => {
    const email = planAgentActions(context).find((action) => action.tool === 'draft_email')!;
    expect(authorizeAction(email, false).ok).toBe(false);
    expect(authorizeAction(email, true).ok).toBe(true);
  });

  it('builds reviewable destinations rather than executing mutations', () => {
    const actions = planAgentActions(context, new Date('2026-01-01T12:00:00.000Z'));
    expect(buildActionDestination(actions[1]!)).toContain('google.com/search');
    expect(buildActionDestination(actions[3]!)).toContain('mail.google.com/mail');
    expect(buildActionDestination(actions[4]!)).toContain('calendar.google.com/calendar/render');
  });

  it('can plan a local task without requiring account access', () => {
    const task = planAgentActions(context).find((action) => action.tool === 'create_task');
    expect(task?.input.kind).toBe('create_task');
    expect(task && authorizeAction(task, false).ok).toBe(true);
  });

  it('rejects unsafe source URLs', () => {
    const action = planAgentActions(context)[0]!;
    const unsafe = { ...action, source: { ...action.source, url: 'javascript:alert(1)' } };
    expect(validateActionProposal(unsafe).ok).toBe(false);
  });

  it('does not allow a medium-risk draft to skip confirmation', () => {
    const email = planAgentActions(context).find((action) => action.tool === 'draft_email')!;
    const bypass = { ...email, requiresConfirmation: false };
    expect(validateActionProposal(bypass).ok).toBe(false);
    expect(authorizeAction(bypass, true).ok).toBe(false);
  });

  it('records a reversible token for local workspace actions', () => {
    const task = planAgentActions(context, new Date('2026-01-01T12:00:00.000Z')).find((action) => action.tool === 'create_task')!;
    const log = createActionLogEntry(
      task,
      'completed',
      'Task saved locally.',
      undefined,
      { kind: 'workspace', itemId: 'workspace:task-1', state: 'available' },
      new Date('2026-01-01T12:01:00.000Z'),
    );
    expect(log.undo).toEqual({ kind: 'workspace', itemId: 'workspace:task-1', state: 'available' });
  });

  it('keeps repeated plans for one insight on the same local item', () => {
    const first = planAgentActions(context, new Date('2026-01-01T12:00:00.000Z')).find((action) => action.tool === 'create_task')!;
    const second = planAgentActions(context, new Date('2026-01-01T13:00:00.000Z')).find((action) => action.tool === 'create_task')!;
    expect(workspaceActionItemId(first)).toBe(workspaceActionItemId(second));
  });

  it('filters malformed local action history before rendering or undoing it', () => {
    const valid = {
      id: 'log-1',
      proposalId: 'action-1',
      tool: 'create_task' as const,
      title: 'Save a task',
      risk: 'low' as const,
      status: 'completed' as const,
      createdAt: '2026-01-01T00:00:00.000Z',
      message: 'Saved locally.',
      undo: { kind: 'workspace' as const, itemId: 'workspace-1', state: 'available' as const },
    };
    expect(parseActionLog([
      valid,
      { ...valid, id: 'bad-risk', risk: 'unknown' },
      { ...valid, id: 'bad-destination', destination: 'javascript:alert(1)' },
      { ...valid, id: 'bad-undo', undo: { kind: 'workspace', itemId: '', state: 'available' } },
    ])).toEqual([valid]);
  });
});
