import type { ActionLogEntry, AgentActionProposal, AgentPlanningContext } from '@intellect/action-engine';
import type { ExtractedPageContext } from '@intellect/context-extraction';
import type {
  AnalysisResult,
  PageChatAnswer,
  PageConversationTurn,
  SelectionExplanation,
} from '@intellect/intelligence-engine';
import type { ProviderId } from '@intellect/model-providers';
import type { SavedInsight, WorkspaceItem } from '@intellect/personal-memory';
import type { AppSettings } from './storage';

export type RuntimeRequest =
  | { type: 'ANALYZE_PAGE'; context: ExtractedPageContext; intent: 'automatic' | 'manual'; force?: boolean }
  | { type: 'EXPLAIN_SELECTION'; selection: string; title: string; url: string }
  | { type: 'CHAT_WITH_PAGE'; question: string; context: ExtractedPageContext; history: PageConversationTurn[] }
  | { type: 'SAVE_INSIGHT'; insight: SavedInsight }
  | { type: 'ADD_WORKSPACE_ITEM'; item: WorkspaceItem }
  | { type: 'FEEDBACK'; insightId: string; feedback: 'useful' | 'not-useful' }
  | { type: 'PLAN_ACTIONS'; context: AgentPlanningContext }
  | { type: 'EXECUTE_ACTION'; action: AgentActionProposal; confirmed: boolean }
  | { type: 'GET_ACTION_LOG' }
  | { type: 'UNDO_ACTION'; actionLogId: string }
  | { type: 'CLEAR_ACTION_LOG' }
  | { type: 'TEST_PROVIDER'; providerId: ProviderId }
  | { type: 'CHECK_MAC_BRIDGE' }
  | { type: 'SEND_ACTIVE_TAB_TO_MAC' }
  | { type: 'SEND_CONTEXT_TO_MAC'; context: ExtractedPageContext }
  | { type: 'SEND_NOTE_TO_MAC'; item: WorkspaceItem };

export type RuntimeResponse =
  | { ok: true; analysis: AnalysisResult; cached?: boolean }
  | { ok: true; explanation: SelectionExplanation }
  | { ok: true; chat: PageChatAnswer }
  | { ok: true; actions: AgentActionProposal[] }
  | { ok: true; actionLog: ActionLogEntry[] }
  | { ok: true; workspaceItem: WorkspaceItem }
  | { ok: true; execution: ActionLogEntry }
  | { ok: true; connected: boolean }
  | { ok: true; sent: boolean; message: string }
  | { ok: true; message: string }
  | { ok: false; error: string; code?: string };

export type ContentCommand =
  | { type: 'INTELLECT_PING' }
  | { type: 'INTELLECT_UPDATE_SETTINGS'; settings: AppSettings }
  | { type: 'INTELLECT_SET_ENABLED'; enabled: boolean }
  | { type: 'INTELLECT_TOGGLE_PANEL' }
  | { type: 'INTELLECT_TRIGGER_ANALYSIS' }
  | { type: 'INTELLECT_SHOW_SELECTION'; selection?: string }
  | { type: 'INTELLECT_SEND_CONTEXT_TO_MAC' };

export function sendRuntimeMessage(request: RuntimeRequest): Promise<RuntimeResponse> {
  return chrome.runtime.sendMessage(request) as Promise<RuntimeResponse>;
}
