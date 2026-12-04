export type AgentToolName =
  | 'open_source'
  | 'research_topic'
  | 'draft_email'
  | 'draft_calendar'
  | 'save_note'
  | 'create_task';

export type ActionRisk = 'low' | 'medium' | 'high';
export type ActionStatus = 'completed' | 'rejected' | 'failed';

export interface AgentPlanningContext {
  insightId: string;
  category: string;
  title: string;
  whyItMatters: string;
  potentialEffect: string;
  suggestedAction?: string;
  sourceUrl: string;
  sourceTitle: string;
  sourceQuote?: string;
  urgency?: 'now' | 'soon' | 'later' | string;
}

export type AgentActionInput =
  | { kind: 'open_source'; url: string }
  | { kind: 'research_topic'; query: string }
  | { kind: 'draft_email'; subject: string; body: string }
  | { kind: 'draft_calendar'; title: string; details: string; startAt: string; endAt: string }
  | { kind: 'save_note'; title: string; content: string }
  | { kind: 'create_task'; title: string; content: string };

export interface AgentActionProposal {
  id: string;
  tool: AgentToolName;
  title: string;
  description: string;
  risk: ActionRisk;
  requiresConfirmation: boolean;
  input: AgentActionInput;
  source: {
    insightId: string;
    url: string;
    title: string;
    quote?: string;
  };
  createdAt: string;
}

export interface ActionLogEntry {
  id: string;
  proposalId: string;
  tool: AgentToolName;
  title: string;
  risk: ActionRisk;
  status: ActionStatus;
  createdAt: string;
  message: string;
  destination?: string;
  undo?: ActionUndo;
}

export interface ActionUndo {
  kind: 'workspace';
  itemId: string;
  state: 'available' | 'undone';
}

export interface ActionValidationResult {
  ok: boolean;
  error?: string;
}

const MAX_TEXT = 4_000;

function isSafeWebUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function compact(value: string, limit = 300): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, limit);
}

function identifier(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function plusMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

function proposal(
  context: AgentPlanningContext,
  tool: AgentToolName,
  title: string,
  description: string,
  risk: ActionRisk,
  input: AgentActionInput,
  createdAt: string,
): AgentActionProposal {
  return {
    id: `action-${identifier(`${context.insightId}-${tool}-${createdAt}`)}`,
    tool,
    title,
    description,
    risk,
    requiresConfirmation: risk !== 'low',
    input,
    source: {
      insightId: context.insightId,
      url: context.sourceUrl,
      title: compact(context.sourceTitle, 200),
      ...(context.sourceQuote ? { quote: compact(context.sourceQuote, 500) } : {}),
    },
    createdAt,
  };
}

export function planAgentActions(
  context: AgentPlanningContext,
  now = new Date(),
): AgentActionProposal[] {
  const createdAt = now.toISOString();
  const actions: AgentActionProposal[] = [];
  const topic = compact(`${context.title} ${context.sourceTitle}`, 240);

  if (isSafeWebUrl(context.sourceUrl)) {
    actions.push(proposal(
      context,
      'open_source',
      'Open the source',
      'Open the original page in a new tab.',
      'low',
      { kind: 'open_source', url: context.sourceUrl },
      createdAt,
    ));
  }

  actions.push(proposal(
    context,
    'research_topic',
    'Research this',
    'Search the web for more evidence and recent context.',
    'low',
    { kind: 'research_topic', query: topic },
    createdAt,
  ));

  const workspaceContent = compact(
    `${context.whyItMatters}\n\nPotential effect: ${context.potentialEffect}\n\nSource: ${context.sourceUrl}`,
    2_000,
  );
  if (context.suggestedAction || context.urgency === 'now' || context.urgency === 'soon') {
    actions.push(proposal(
      context,
      'create_task',
      'Add a follow-up task',
      'Save a reviewable task in your local Next steps inbox.',
      'low',
      {
        kind: 'create_task',
        title: compact(context.suggestedAction ?? `Review: ${context.title}`, 180),
        content: workspaceContent,
      },
      createdAt,
    ));
  }
  if (context.category === 'learning' || context.category === 'connection') {
    actions.push(proposal(
      context,
      'save_note',
      'Save a local note',
      'Keep this context in your local Next steps inbox.',
      'low',
      {
        kind: 'save_note',
        title: compact(context.title, 180),
        content: workspaceContent,
      },
      createdAt,
    ));
  }

  const actionText = `${context.category} ${context.suggestedAction ?? ''}`.toLowerCase();
  if (/contact|email|message|reach out|follow up|follow-up|connection|opportunit/.test(actionText)) {
    actions.push(proposal(
      context,
      'draft_email',
      'Draft a follow-up email',
      'Open a prefilled email draft. Nothing is sent automatically.',
      'medium',
      {
        kind: 'draft_email',
        subject: compact(`Following up: ${context.title}`, 180),
        body: compact(
          `I wanted to follow up on “${context.title}.”\n\nWhy it may matter: ${context.whyItMatters}\n\nPossible effect: ${context.potentialEffect}\n\nSource: ${context.sourceUrl}`,
          2_000,
        ),
      },
      createdAt,
    ));
  }

  if (context.urgency === 'now' || context.urgency === 'soon') {
    const start = plusMinutes(now, 60);
    const end = plusMinutes(start, 30);
    actions.push(proposal(
      context,
      'draft_calendar',
      'Schedule a review',
      'Open a prefilled calendar event. It is not saved automatically.',
      'medium',
      {
        kind: 'draft_calendar',
        title: compact(`Review: ${context.title}`, 180),
        details: compact(`${context.whyItMatters}\n\nSource: ${context.sourceUrl}`, 2_000),
        startAt: start.toISOString(),
        endAt: end.toISOString(),
      },
      createdAt,
    ));
  }

  return actions.slice(0, 6);
}

export function validateActionProposal(action: AgentActionProposal): ActionValidationResult {
  if (!action || typeof action !== 'object') return { ok: false, error: 'Invalid action metadata.' };
  const toolNames: AgentToolName[] = [
    'open_source',
    'research_topic',
    'draft_email',
    'draft_calendar',
    'save_note',
    'create_task',
  ];
  const risks: ActionRisk[] = ['low', 'medium', 'high'];
  if (
    typeof action.id !== 'string' || !action.id.trim() || action.id.length > 240 ||
    typeof action.title !== 'string' || !action.title.trim() || action.title.length > 240 ||
    typeof action.requiresConfirmation !== 'boolean' ||
    !toolNames.includes(action.tool) ||
    !risks.includes(action.risk) ||
    !action.input || typeof action.input.kind !== 'string' ||
    !action.source || typeof action.source.url !== 'string' ||
    typeof action.source.title !== 'string' || action.source.title.length > 240 ||
    typeof action.source.insightId !== 'string' ||
    typeof action.createdAt !== 'string' || Number.isNaN(Date.parse(action.createdAt))
  ) return { ok: false, error: 'Invalid action metadata.' };
  if (!isSafeWebUrl(action.source.url)) return { ok: false, error: 'The source URL is not safe.' };
  if (action.risk === 'high') return { ok: false, error: 'High-impact actions are not supported.' };
  if (action.risk !== 'low' && !action.requiresConfirmation) {
    return { ok: false, error: 'This action must require confirmation.' };
  }
  if (action.tool !== action.input.kind) return { ok: false, error: 'The tool and input do not match.' };

  if (action.input.kind === 'open_source' && !isSafeWebUrl(action.input.url)) {
    return { ok: false, error: 'The destination URL is not safe.' };
  }
  if (action.input.kind === 'research_topic' && (!action.input.query.trim() || action.input.query.length > 500)) {
    return { ok: false, error: 'The research query is invalid.' };
  }
  if (action.input.kind === 'draft_email' && (
    !action.input.subject.trim() || !action.input.body.trim() ||
    action.input.subject.length > 240 || action.input.body.length > MAX_TEXT
  )) return { ok: false, error: 'The email draft is invalid.' };
  if (action.input.kind === 'draft_calendar' && (
    !action.input.title.trim() || !action.input.details.trim() ||
    action.input.title.length > 240 || action.input.details.length > MAX_TEXT ||
    Number.isNaN(Date.parse(action.input.startAt)) || Number.isNaN(Date.parse(action.input.endAt))
  )) return { ok: false, error: 'The calendar draft is invalid.' };
  if ((action.input.kind === 'save_note' || action.input.kind === 'create_task') && (
    !action.input.title.trim() || !action.input.content.trim() ||
    action.input.title.length > 240 || action.input.content.length > MAX_TEXT
  )) return { ok: false, error: 'The local workspace item is invalid.' };

  return { ok: true };
}

export function authorizeAction(action: AgentActionProposal, confirmed: boolean): ActionValidationResult {
  const validation = validateActionProposal(action);
  if (!validation.ok) return validation;
  if (action.requiresConfirmation && !confirmed) {
    return { ok: false, error: 'Review and confirm this action first.' };
  }
  return { ok: true };
}

function calendarDate(value: string): string {
  return new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildActionDestination(action: AgentActionProposal): string {
  const validation = validateActionProposal(action);
  if (!validation.ok) throw new Error(validation.error);

  switch (action.input.kind) {
    case 'open_source':
      return action.input.url;
    case 'research_topic':
      return `https://www.google.com/search?q=${encodeURIComponent(action.input.query)}`;
    case 'draft_email': {
      const query = new URLSearchParams({ su: action.input.subject, body: action.input.body });
      return `https://mail.google.com/mail/?view=cm&fs=1&${query.toString()}`;
    }
    case 'draft_calendar': {
      const query = new URLSearchParams({
        action: 'TEMPLATE',
        text: action.input.title,
        details: action.input.details,
        dates: `${calendarDate(action.input.startAt)}/${calendarDate(action.input.endAt)}`,
      });
      return `https://calendar.google.com/calendar/render?${query.toString()}`;
    }
    case 'save_note':
    case 'create_task':
      throw new Error('Local workspace actions do not have a browser destination.');
  }
}

/**
 * Returns a stable local id for agent-created workspace items. Re-running a
 * plan for the same insight should update its task/note rather than create a
 * second copy in the user's inbox.
 */
export function workspaceActionItemId(action: AgentActionProposal): string | undefined {
  if (action.input.kind !== 'save_note' && action.input.kind !== 'create_task') return undefined;
  return `workspace:agent:${action.input.kind}:${identifier(action.source.insightId)}`;
}

export function createActionLogEntry(
  action: AgentActionProposal,
  status: ActionStatus,
  message: string,
  destination?: string,
  undo?: ActionUndo,
  now = new Date(),
): ActionLogEntry {
  return {
    id: `log-${identifier(`${action.id}-${status}-${now.toISOString()}`)}`,
    proposalId: action.id,
    tool: action.tool,
    title: action.title,
    risk: action.risk,
    status,
    createdAt: now.toISOString(),
    message: compact(message, 500),
    ...(destination ? { destination } : {}),
    ...(undo ? { undo } : {}),
  };
}
