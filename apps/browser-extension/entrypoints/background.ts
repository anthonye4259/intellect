import {
  authorizeAction,
  buildActionDestination,
  createActionLogEntry,
  planAgentActions,
  workspaceActionItemId,
} from '@intellect/action-engine';
import {
  analyzePage,
  chatWithPage,
  createAnalysisCacheKey,
  explainSelection,
  type AnalysisResult,
} from '@intellect/intelligence-engine';
import { createModelProvider } from '@intellect/model-providers';
import {
  hasProfileContext,
  PersonalMemoryRepository,
  type SavedInsight,
  type WorkspaceItem,
} from '@intellect/personal-memory';
import { mayAnalyzeUrl } from '@intellect/privacy';
import type { ContentCommand, RuntimeRequest, RuntimeResponse } from '../lib/messages';
import { activateExistingWebTabs, ensureContentScript, hasBrowserAwarenessAccess, syncPassiveContentRegistration } from '../lib/permissions';
import { IndexedDbVectorMemory } from '../lib/vector-memory';
import { syncIfConnected } from '../lib/sync';
import { isMacBridgeRunning, sendContextToMac, sendNoteToMac } from '../lib/bridge';
import { buildDailyDigest } from '../lib/daily-digest';
import {
  ChromeStorageStore,
  clearActionLog,
  getActionLog,
  getCachedAnalysis,
  getDailyUsage,
  getProviderSettings,
  getSettings,
  recordActionLog,
  recordUsage,
  saveSettings,
  SETTINGS_KEY,
  setCachedAnalysis,
  updateActionLog,
} from '../lib/storage';

const memory = new PersonalMemoryRepository(new ChromeStorageStore());
const semanticMemory = new IndexedDbVectorMemory();
const QUIET_RECAP_ALARM = 'intellect-quiet-recap';
const QUIET_RECAP_NOTIFICATION = 'intellect-quiet-recap-notification';
const DAILY_DIGEST_ALARM = 'intellect-daily-digest';
const DAILY_DIGEST_NOTIFICATION = 'intellect-daily-digest-notification';
const RECAP_PERMISSIONS: chrome.permissions.Permissions = { permissions: ['alarms', 'notifications'] };
const AUTOMATIC_MEMORY_BLOCKED_HOSTS = new Set([
  'chatgpt.com',
  'chat.openai.com',
  'claude.ai',
  'gemini.google.com',
  'mail.google.com',
  'outlook.live.com',
]);

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function automaticInsightFromAnalysis(
  context: Parameters<typeof analyzePage>[0],
  analysis: AnalysisResult,
): SavedInsight | undefined {
  if (analysis.status !== 'relevant' || analysis.insights.length === 0) return undefined;
  try {
    const hostname = new URL(context.url).hostname.toLowerCase();
    if ([...AUTOMATIC_MEMORY_BLOCKED_HOSTS].some((host) => hostname === host || hostname.endsWith(`.${host}`))) return undefined;
  } catch {
    return undefined;
  }
  const insight = [...analysis.insights]
    .sort((left, right) => right.confidence - left.confidence)[0];
  if (!insight || (analysis.relevanceScore < 50 && insight.confidence < 0.65)) return undefined;
  const now = new Date().toISOString();
  const id = `automatic:${stableHash(`${context.url}|${insight.sourceQuote}`)}`;
  return {
    id,
    url: context.url,
    title: insight.title,
    summary: analysis.summary,
    whyItMatters: insight.whyItMatters,
    potentialEffect: insight.potentialEffect,
    ...(insight.suggestedAction ? { suggestedAction: insight.suggestedAction } : {}),
    affectedAreas: insight.affectedAreas,
    urgency: insight.urgency,
    sourceQuote: insight.sourceQuote,
    category: insight.category,
    capture: 'automatic',
    createdAt: now,
  };
}

async function captureAutomaticMemory(
  context: Parameters<typeof analyzePage>[0],
  analysis: AnalysisResult,
  enabled: boolean,
): Promise<void> {
  if (!enabled) return;
  const insight = automaticInsightFromAnalysis(context, analysis);
  if (!insight) return;
  const prior = (await memory.listInsights()).find((item) => item.id === insight.id);
  await memory.saveAutomaticInsight(insight);
  if (!prior) await memory.proposeMemoryFromAutomaticInsight(insight.id);
  const noteSections = [
    `Summary\n${insight.summary}`,
    `Why it matters\n${insight.whyItMatters}`,
    insight.suggestedAction ? `Action points\n• ${insight.suggestedAction}` : '',
    `Possible help or risk\n${insight.potentialEffect ?? 'No clear help or risk identified yet.'}`,
    insight.affectedAreas?.length ? `Relevant areas\n${insight.affectedAreas.join(', ')}` : '',
    insight.sourceQuote ? `Source passage\n“${insight.sourceQuote}”` : '',
    analysis.contactSuggestions?.length
      ? `People worth knowing\n${analysis.contactSuggestions.map((suggestion) => [
        `${suggestion.name} — ${suggestion.action}`,
        suggestion.role || suggestion.organization ? [suggestion.role, suggestion.organization].filter(Boolean).join(' · ') : '',
        suggestion.reason,
        suggestion.message ? `Suggested note: ${suggestion.message}` : '',
        `Evidence: “${suggestion.sourceQuote}”`,
      ].filter(Boolean).join('\n')).join('\n\n')}`
      : '',
  ].filter(Boolean);
  await memory.saveAutomaticWorkspaceNote({
    id: `automatic-note:${stableHash(insight.id)}`,
    kind: 'note',
    title: insight.title,
    content: noteSections.join('\n\n').slice(0, 4_000),
    capture: 'automatic',
    status: 'open',
    sourceUrl: insight.url,
    sourceTitle: context.title,
    createdAt: insight.createdAt,
    updatedAt: insight.createdAt,
  });
  await semanticMemory.sync(await memory.exportAll());
  void syncIfConnected().catch(() => undefined);
}

async function hasQuietRecapPermission(): Promise<boolean> {
  return chrome.permissions.contains(RECAP_PERMISSIONS);
}

async function scheduleQuietRecap(): Promise<void> {
  await chrome.alarms.clear(QUIET_RECAP_ALARM).catch(() => false);
  const settings = await getSettings();
  if (!settings.recapNotificationsEnabled || !(await hasQuietRecapPermission())) return;
  const periodInMinutes = settings.recapCadence === 'weekly' ? 7 * 24 * 60 : 24 * 60;
  await chrome.alarms.create(QUIET_RECAP_ALARM, { delayInMinutes: periodInMinutes, periodInMinutes });
}

async function scheduleDailyDigest(): Promise<void> {
  await chrome.alarms.clear(DAILY_DIGEST_ALARM).catch(() => false);
  const settings = await getSettings();
  if (!settings.dailyDigestEnabled || !(await hasQuietRecapPermission())) return;
  await chrome.alarms.create(DAILY_DIGEST_ALARM, {
    delayInMinutes: 24 * 60,
    periodInMinutes: 24 * 60,
  });
}

async function showDailyDigest(): Promise<void> {
  const settings = await getSettings();
  if (!settings.dailyDigestEnabled || !(await hasQuietRecapPermission())) return;
  const snapshot = await memory.exportAll();
  const digest = buildDailyDigest(snapshot.insights, snapshot.workspace ?? []);
  if (!digest) return;
  await memory.saveAutomaticWorkspaceNote(digest.item);
  await semanticMemory.sync(await memory.exportAll());
  void syncIfConnected().catch(() => undefined);
  await chrome.notifications.create(DAILY_DIGEST_NOTIFICATION, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
    title: 'Your Intellect digest is ready',
    message: `${digest.insightCount + digest.noteCount} item${digest.insightCount + digest.noteCount === 1 ? '' : 's'} summarized · ${digest.actionCount} action point${digest.actionCount === 1 ? '' : 's'}`,
    priority: 0,
  });
}

async function showQuietRecap(): Promise<void> {
  const settings = await getSettings();
  if (!settings.recapNotificationsEnabled || !(await hasQuietRecapPermission())) return;
  const snapshot = await memory.exportAll();
  const windowMs = settings.recapCadence === 'weekly' ? 7 * 24 * 60 * 60 * 1_000 : 24 * 60 * 60 * 1_000;
  const since = Date.now() - windowMs;
  const recentInsights = snapshot.insights.filter((insight) => Date.parse(insight.createdAt) >= since).length;
  const openTasks = (snapshot.workspace ?? []).filter((item) => item.kind === 'task' && item.status === 'open').length;
  const openNotes = (snapshot.workspace ?? []).filter((item) => item.kind === 'note' && item.status === 'open').length;
  const parts = [
    recentInsights ? `${recentInsights} saved signal${recentInsights === 1 ? '' : 's'}` : '',
    openTasks ? `${openTasks} open task${openTasks === 1 ? '' : 's'}` : '',
    openNotes ? `${openNotes} open note${openNotes === 1 ? '' : 's'}` : '',
  ].filter(Boolean);
  if (parts.length === 0) return;
  await chrome.notifications.create(QUIET_RECAP_NOTIFICATION, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
    title: 'Your Intellect recap',
    message: parts.join(' · '),
    priority: 0,
  });
}

async function sendToActiveTab(command: ContentCommand): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  await ensureContentScript(tab.id).catch(() => undefined);
  await chrome.tabs.sendMessage(tab.id, command).catch(() => undefined);
}

async function sendActiveTabToMac(): Promise<boolean> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return false;
  await ensureContentScript(tab.id).catch(() => undefined);
  const response = await chrome.tabs.sendMessage(tab.id, {
    type: 'INTELLECT_SEND_CONTEXT_TO_MAC',
  } satisfies ContentCommand).catch(() => undefined) as { ok?: boolean } | undefined;
  return response?.ok === true;
}

async function sendActiveTabToMacIfOptedIn(): Promise<void> {
  const settings = await getSettings();
  if (!settings.desktopBridgeEnabled || !settings.autoAnalyze) return;
  if (!(await hasBrowserAwarenessAccess(settings)) || !(await isMacBridgeRunning())) return;
  await sendActiveTabToMac();
}

async function handleRequest(request: RuntimeRequest): Promise<RuntimeResponse> {
  if (request.type === 'CHECK_MAC_BRIDGE') {
    return { ok: true, connected: await isMacBridgeRunning() };
  }

  if (request.type === 'SEND_ACTIVE_TAB_TO_MAC') {
    const sent = await sendActiveTabToMac();
    if (sent) {
      const settings = await getSettings();
      await saveSettings({ ...settings, desktopBridgeEnabled: true });
    }
    return {
      ok: true,
      sent,
      message: sent
        ? 'Current tab sent to the Mac intelligence desk.'
        : 'Start Intellect on the Mac and approve its local bridge access first.',
    };
  }

  if (request.type === 'SEND_CONTEXT_TO_MAC') {
    const sent = await sendContextToMac(request.context);
    return {
      ok: true,
      sent,
      message: sent ? 'Current tab sent to the Mac intelligence desk.' : 'Mac desk is not running.',
    };
  }

  if (request.type === 'SEND_NOTE_TO_MAC') {
    const sent = await sendNoteToMac(request.item);
    return {
      ok: true,
      sent,
      message: sent
        ? 'Note sent to the Mac. Confirm the Apple Notes prompt there.'
        : 'Start Intellect on the Mac and connect the local bridge first.',
    };
  }

  if (request.type === 'GET_ACTION_LOG') {
    return { ok: true, actionLog: await getActionLog() };
  }

  if (request.type === 'UNDO_ACTION') {
    const entry = (await getActionLog()).find((candidate) => candidate.id === request.actionLogId);
    if (!entry?.undo || entry.undo.kind !== 'workspace') {
      return { ok: false, error: 'This action cannot be undone.', code: 'UNDO_UNAVAILABLE' };
    }
    if (entry.undo.state === 'undone') {
      return { ok: false, error: 'This action has already been undone.', code: 'UNDO_COMPLETE' };
    }
    try {
      await memory.deleteWorkspaceItem(entry.undo.itemId);
      await semanticMemory.sync(await memory.exportAll());
      void syncIfConnected().catch(() => undefined);
      await updateActionLog(entry.id, {
        message: `${entry.message} Undone from action history.`,
        undo: { ...entry.undo, state: 'undone' },
      });
      return { ok: true, message: 'The local item was removed.' };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not undo that action.', code: 'UNDO_FAILED' };
    }
  }

  if (request.type === 'CLEAR_ACTION_LOG') {
    await clearActionLog();
    return { ok: true, message: 'Action history cleared.' };
  }

  if (request.type === 'PLAN_ACTIONS') {
    const settings = await getSettings();
    if (!settings.agentEnabled) {
      return { ok: false, error: 'Agent actions are paused in settings.', code: 'AGENT_PAUSED' };
    }
    return { ok: true, actions: planAgentActions(request.context) };
  }

  if (request.type === 'EXECUTE_ACTION') {
    const settings = await getSettings();
    if (!settings.agentEnabled) {
      return { ok: false, error: 'Agent actions are paused in settings.', code: 'AGENT_PAUSED' };
    }
    const permission = authorizeAction(request.action, request.confirmed);
    if (!permission.ok) {
      const rejected = createActionLogEntry(
        request.action,
        'rejected',
        permission.error ?? 'Action rejected.',
      );
      await recordActionLog(rejected);
      return { ok: false, error: rejected.message, code: 'ACTION_REJECTED' };
    }

    try {
      if (request.action.input.kind === 'save_note' || request.action.input.kind === 'create_task') {
        const now = new Date().toISOString();
        const itemId = workspaceActionItemId(request.action) ?? `workspace:${request.action.id}`;
        const item: WorkspaceItem = {
          id: itemId,
          kind: request.action.input.kind === 'create_task' ? 'task' : 'note',
          title: request.action.input.title,
          content: request.action.input.content,
          status: 'open',
          sourceUrl: request.action.source.url,
          sourceTitle: request.action.source.title,
          createdAt: now,
          updatedAt: now,
        };
        await memory.upsertWorkspaceItem(item);
        await semanticMemory.sync(await memory.exportAll());
        void syncIfConnected().catch(() => undefined);
        const completed = createActionLogEntry(
          request.action,
          'completed',
          request.action.input.kind === 'create_task'
            ? 'Task saved in the local Next steps inbox.'
            : 'Note saved in the local Next steps inbox.',
          undefined,
          { kind: 'workspace', itemId, state: 'available' },
        );
        await recordActionLog(completed);
        return { ok: true, execution: completed };
      }
      const destination = buildActionDestination(request.action);
      await chrome.tabs.create({ url: destination, active: true });
      const completed = createActionLogEntry(
        request.action,
        'completed',
        request.action.requiresConfirmation
          ? 'Opened a reviewable draft. Nothing was sent or saved automatically.'
          : 'Opened the requested page.',
        destination,
      );
      await recordActionLog(completed);
      return { ok: true, execution: completed };
    } catch (error) {
      const failed = createActionLogEntry(
        request.action,
        'failed',
        error instanceof Error ? error.message : 'The action failed.',
      );
      await recordActionLog(failed);
      return { ok: false, error: failed.message, code: 'ACTION_FAILED' };
    }
  }

  if (request.type === 'SAVE_INSIGHT') {
    await memory.saveInsight(request.insight);
    await semanticMemory.sync(await memory.exportAll());
    void syncIfConnected().catch(() => undefined);
    return { ok: true, message: 'Insight saved locally.' };
  }

  if (request.type === 'ADD_WORKSPACE_ITEM') {
    await memory.upsertWorkspaceItem(request.item);
    await semanticMemory.sync(await memory.exportAll());
    void syncIfConnected().catch(() => undefined);
    return { ok: true, workspaceItem: request.item };
  }

  if (request.type === 'FEEDBACK') {
    await memory.updateInsightFeedback(request.insightId, request.feedback);
    const proposal = request.feedback === 'useful'
      ? await memory.proposeMemoryFromInsight(request.insightId)
      : undefined;
    await semanticMemory.sync(await memory.exportAll());
    void syncIfConnected().catch(() => undefined);
    return {
      ok: true,
      message: proposal
        ? 'Feedback saved. A memory proposal is ready for your review.'
        : 'Feedback saved.',
    };
  }

  if (request.type === 'TEST_PROVIDER') {
    const providerSettings = await getProviderSettings(request.providerId);
    const health = await createModelProvider(providerSettings).healthCheck();
    return health.ok
      ? { ok: true, message: health.message }
      : { ok: false, error: health.message, code: 'PROVIDER_UNAVAILABLE' };
  }

  const settings = await getSettings();
  const snapshot = await memory.exportAll();
  const profile = snapshot.profile;
  if (!hasProfileContext(profile)) {
    return {
      ok: false,
      error: 'Finish your personal profile before analyzing a page.',
      code: 'PROFILE_REQUIRED',
    };
  }

  const providerSettings = await getProviderSettings(settings.activeProvider);
  const provider = providerSettings.enabled && Boolean(providerSettings.apiKey?.trim())
    ? createModelProvider(providerSettings)
    : undefined;

  if (request.type === 'CHAT_WITH_PAGE') {
    if (!settings.assistantEnabled) {
      return { ok: false, error: 'The assistant is paused.', code: 'ASSISTANT_PAUSED' };
    }
    if (!mayAnalyzeUrl(request.context.url, settings.siteAccess, 'manual')) {
      return { ok: false, error: 'This site is blocked in privacy settings.', code: 'SITE_NOT_ALLOWED' };
    }
    if (!provider || !providerSettings.apiKey) {
      return {
        ok: false,
        error: 'Connect an AI provider and API key in Intelligence settings to start a conversation.',
        code: 'MODEL_REQUIRED',
      };
    }
    if (providerSettings.id !== 'ollama') {
      const usage = await getDailyUsage();
      if (usage.calls >= settings.maxModelCallsPerDay) {
        return {
          ok: false,
          error: `Daily model-call limit reached (${settings.maxModelCallsPerDay}). Increase it in settings or try again tomorrow.`,
          code: 'DAILY_LIMIT',
        };
      }
    }
    try {
      await semanticMemory.sync(snapshot);
      const related = await semanticMemory.search(
        `${request.question}\n${request.context.title}\n${request.context.description}`.slice(0, 12_000),
        5,
      );
      const personalMemory = [
        ...snapshot.records
          .filter((record) => record.status === 'confirmed')
          .map((record) => record.content),
        ...related
          .filter((match) => match.document.kind !== 'profile')
          .map((match) => match.document.text),
      ].filter((value, index, values) => values.indexOf(value) === index).slice(0, 8);
      const chat = await chatWithPage(request.question, request.context, profile, {
        provider,
        history: request.history,
        personalMemory,
        maxSourceCharacters: settings.maxSourceCharacters,
        redactSensitive: settings.siteAccess.redactSensitiveData,
      });
      if (providerSettings.id !== 'ollama') {
        await recordUsage(chat.provider.inputTokens ?? 0, chat.provider.outputTokens ?? 0);
      }
      return { ok: true, chat };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'The model could not answer right now.',
        code: 'PROVIDER_UNAVAILABLE',
      };
    }
  }

  if (request.type === 'EXPLAIN_SELECTION') {
    if (!settings.assistantEnabled) {
      return { ok: false, error: 'The assistant is paused.', code: 'ASSISTANT_PAUSED' };
    }
    if (!mayAnalyzeUrl(request.url, settings.siteAccess, 'manual')) {
      return { ok: false, error: 'This site is blocked in privacy settings.', code: 'SITE_NOT_ALLOWED' };
    }
    if (!provider) {
      return {
        ok: false,
        error: 'Connect an AI provider and API key in Intelligence settings to simplify selected text.',
        code: 'MODEL_REQUIRED',
      };
    }
    const usage = await getDailyUsage();
    if (usage.calls >= settings.maxModelCallsPerDay) {
      return {
        ok: false,
        error: `Daily cloud-model limit reached (${settings.maxModelCallsPerDay}).`,
        code: 'DAILY_LIMIT',
      };
    }
    const explanation = await explainSelection(
      request.selection,
      { title: request.title, url: request.url },
      profile,
      provider,
    );
    if (!explanation.warning && provider) await recordUsage();
    return { ok: true, explanation };
  }

  if (!settings.assistantEnabled) {
    return { ok: false, error: 'The assistant is paused.', code: 'ASSISTANT_PAUSED' };
  }
  if (!mayAnalyzeUrl(request.context.url, settings.siteAccess, request.intent)) {
    return {
      ok: false,
      error:
        request.intent === 'automatic'
          ? 'Automatic analysis is not allowed for this site.'
          : 'This site is blocked in privacy settings.',
      code: 'SITE_NOT_ALLOWED',
    };
  }

  if (request.intent === 'automatic' && !provider) {
    return {
      ok: false,
      error: 'Connect an AI provider and API key in Intelligence settings before enabling automatic awareness.',
      code: 'MODEL_REQUIRED',
    };
  }

  const newestRecord = snapshot.records[0]?.updatedAt ?? 'none';
  const newestInsight = snapshot.insights[0]?.createdAt ?? 'none';
  const memoryVersion = `${snapshot.records.length}-${snapshot.insights.length}-${newestRecord}-${newestInsight}`;
  const cacheKey = `${createAnalysisCacheKey(request.context, profile)}-${providerSettings.id}-${providerSettings.model}-${memoryVersion}`;
  if (!request.force) {
    const cached = await getCachedAnalysis<AnalysisResult>(cacheKey);
    if (cached) {
      await captureAutomaticMemory(request.context, cached, settings.automaticMemoryEnabled && request.intent === 'automatic');
      return { ok: true, analysis: cached, cached: true };
    }
  }

  if (providerSettings.id !== 'ollama') {
    const usage = await getDailyUsage();
    if (usage.calls >= settings.maxModelCallsPerDay) {
      return {
        ok: false,
        error: `Daily model-call limit reached (${settings.maxModelCallsPerDay}). Local relevance remains available for manual analysis.`,
        code: 'DAILY_LIMIT',
      };
    }
  }

  const analysis = await analyzePage(request.context, profile, {
    ...(provider ? { provider } : {}),
    relevanceThreshold: settings.relevanceThreshold,
    maxSourceCharacters: settings.maxSourceCharacters,
    redactSensitive: settings.siteAccess.redactSensitiveData,
    personalMemory: await (async () => {
      await semanticMemory.sync(snapshot);
      const query = [
        request.context.title,
        request.context.description,
        ...request.context.passages.slice(0, 12).map((passage) => passage.text),
      ].join(' ').slice(0, 20_000);
      const related = await semanticMemory.search(query, 5);
      return [
        ...snapshot.records
          .filter((record) => record.status === 'confirmed')
          .map((record) => record.content),
        ...related
          .filter((match) => match.document.kind !== 'profile')
          .map((match) => match.document.text),
      ].filter((value, index, values) => values.indexOf(value) === index).slice(0, 8);
    })(),
  });
  if (analysis.provider.used && provider) {
    await recordUsage(analysis.provider.inputTokens ?? 0, analysis.provider.outputTokens ?? 0);
  }
  if (!analysis.provider.warning) await setCachedAnalysis(cacheKey, analysis);
  await captureAutomaticMemory(request.context, analysis, settings.automaticMemoryEnabled && request.intent === 'automatic');
  return { ok: true, analysis };
}

export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(() => {
    void chrome.contextMenus.removeAll().then(() => {
      chrome.contextMenus.create({
        id: 'intellect-explain-selection',
        title: 'Simplify with Intellect',
        contexts: ['selection'],
      });
    });
    void getSettings()
      .then(async (settings) => {
        await syncPassiveContentRegistration(settings);
        await activateExistingWebTabs(settings);
      })
      .catch(() => undefined);
    void scheduleQuietRecap().catch(() => undefined);
    void scheduleDailyDigest().catch(() => undefined);
  });

  chrome.runtime.onStartup.addListener(() => {
    void getSettings()
      .then(async (settings) => {
        await syncPassiveContentRegistration(settings);
        await activateExistingWebTabs(settings);
      })
      .catch(() => undefined);
    void syncIfConnected().catch(() => undefined);
    void scheduleQuietRecap().catch(() => undefined);
    void scheduleDailyDigest().catch(() => undefined);
  });

  chrome.permissions.onAdded.addListener(() => {
    void getSettings()
      .then(async (settings) => {
        await syncPassiveContentRegistration(settings);
        await activateExistingWebTabs(settings);
      })
      .catch(() => undefined);
    void scheduleQuietRecap().catch(() => undefined);
    void scheduleDailyDigest().catch(() => undefined);
  });

  chrome.permissions.onRemoved.addListener(() => {
    void getSettings().then(syncPassiveContentRegistration).catch(() => undefined);
    void scheduleQuietRecap().catch(() => undefined);
    void scheduleDailyDigest().catch(() => undefined);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes[SETTINGS_KEY]) {
      void scheduleQuietRecap().catch(() => undefined);
      void scheduleDailyDigest().catch(() => undefined);
    }
  });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === QUIET_RECAP_ALARM) void showQuietRecap().catch(() => undefined);
    if (alarm.name === DAILY_DIGEST_ALARM) void showDailyDigest().catch(() => undefined);
  });

  chrome.notifications.onClicked.addListener((notificationId) => {
    if (notificationId !== QUIET_RECAP_NOTIFICATION && notificationId !== DAILY_DIGEST_NOTIFICATION) return;
    void memory.exportAll().then((snapshot) => {
      const hasOpenWorkspace = (snapshot.workspace ?? []).some((item) => item.status === 'open');
      return chrome.tabs.create({ url: chrome.runtime.getURL(`options.html?tab=${hasOpenWorkspace ? 'inbox' : 'memory'}`) });
    }).catch(() => undefined);
  });

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== 'intellect-explain-selection' || !tab?.id) return;
    void ensureContentScript(tab.id)
      .then(() => chrome.tabs.sendMessage(tab.id!, {
        type: 'INTELLECT_SHOW_SELECTION',
        ...(info.selectionText ? { selection: info.selectionText } : {}),
      } satisfies ContentCommand))
      .catch(() => undefined);
  });

  chrome.commands.onCommand.addListener((command) => {
    if (command === 'toggle-assistant') void sendToActiveTab({ type: 'INTELLECT_TOGGLE_PANEL' });
    if (command === 'analyze-tab') void sendToActiveTab({ type: 'INTELLECT_TRIGGER_ANALYSIS' });
  });

  chrome.tabs.onActivated.addListener(() => {
    void sendActiveTabToMacIfOptedIn().catch(() => undefined);
  });

  chrome.runtime.onMessage.addListener(
    (request: RuntimeRequest, sender, sendResponse: (response: RuntimeResponse) => void) => {
      if (sender.id !== chrome.runtime.id) {
        sendResponse({ ok: false, error: 'Untrusted message sender.', code: 'UNTRUSTED_SENDER' });
        return false;
      }
      void handleRequest(request)
        .then(sendResponse)
        .catch((error: unknown) => {
          sendResponse({
            ok: false,
            error: error instanceof Error ? error.message : 'Unexpected extension error.',
            code: 'UNEXPECTED_ERROR',
          });
        });
      return true;
    },
  );
});
