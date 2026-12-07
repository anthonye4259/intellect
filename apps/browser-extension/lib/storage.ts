import {
  DEFAULT_PROVIDERS,
  type ProviderId,
  type ProviderSettings,
} from '@intellect/model-providers';
import type { KeyValueStore } from '@intellect/personal-memory';
import {
  DEFAULT_SITE_ACCESS_POLICY,
  type SiteAccessPolicy,
} from '@intellect/privacy';
import type { ActionLogEntry } from '@intellect/action-engine';

export interface AppSettings {
  version: 2;
  assistantEnabled: boolean;
  agentEnabled: boolean;
  autoAnalyze: boolean;
  /** True after the user has saved the automatic-analysis preference. */
  autoAnalyzeConfigured: boolean;
  automaticMemoryEnabled: boolean;
  /** True after the user has explicitly saved the quiet-memory preference. */
  automaticMemoryConfigured: boolean;
  passiveHighlights: boolean;
  desktopBridgeEnabled: boolean;
  recapNotificationsEnabled: boolean;
  dailyDigestEnabled: boolean;
  recapCadence: 'daily' | 'weekly';
  attentionMode: 'quiet' | 'assist' | 'focus';
  activeProvider: ProviderId;
  providerSettings: Record<ProviderId, ProviderSettings>;
  relevanceThreshold: number;
  maxModelCallsPerDay: number;
  maxSourceCharacters: number;
  siteAccess: SiteAccessPolicy;
}

export interface DailyUsage {
  day: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
}

export const SETTINGS_KEY = 'intellect.settings.v1';
const PROVIDER_KEYS_KEY = 'intellect.provider-keys.v1';
const DAILY_USAGE_KEY = 'intellect.usage.v1';
const CACHE_KEY = 'intellect.analysis-cache.v1';
const ACTION_LOG_KEY = 'intellect.action-log.v1';
const PROVIDER_IDS: ProviderId[] = ['ollama', 'openai', 'anthropic', 'gemini', 'openrouter'];
const RECAP_CADENCES = ['daily', 'weekly'] as const;
const ATTENTION_MODES = ['quiet', 'assist', 'focus'] as const;
const SITE_ACCESS_MODES = ['manual', 'allow-all', 'allow-list'] as const;

const ACTION_TOOLS = new Set(['open_source', 'research_topic', 'draft_email', 'draft_calendar', 'save_note', 'create_task']);
const ACTION_RISKS = new Set(['low', 'medium', 'high']);
const ACTION_STATUSES = new Set(['completed', 'rejected', 'failed']);

function isSafeHttpUrl(value: string): boolean {
  try {
    const protocol = new URL(value).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidActionLogEntry(value: unknown): value is ActionLogEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<ActionLogEntry>;
  if (
    typeof entry.id !== 'string' || !entry.id.trim() || entry.id.length > 240 ||
    typeof entry.proposalId !== 'string' || !entry.proposalId.trim() || entry.proposalId.length > 240 ||
    typeof entry.tool !== 'string' || !ACTION_TOOLS.has(entry.tool) ||
    typeof entry.title !== 'string' || !entry.title.trim() || entry.title.length > 240 ||
    typeof entry.risk !== 'string' || !ACTION_RISKS.has(entry.risk) ||
    typeof entry.status !== 'string' || !ACTION_STATUSES.has(entry.status) ||
    typeof entry.createdAt !== 'string' || Number.isNaN(Date.parse(entry.createdAt)) ||
    typeof entry.message !== 'string' || entry.message.length > 500
  ) return false;
  if (entry.destination !== undefined && (
    typeof entry.destination !== 'string' || !isSafeHttpUrl(entry.destination)
  )) return false;
  if (entry.undo !== undefined) {
    if (!entry.undo || entry.undo.kind !== 'workspace' ||
      typeof entry.undo.itemId !== 'string' || !entry.undo.itemId.trim() || entry.undo.itemId.length > 240 ||
      (entry.undo.state !== 'available' && entry.undo.state !== 'undone')) return false;
  }
  return true;
}

export function parseActionLog(value: unknown): ActionLogEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isValidActionLogEntry).slice(0, 100);
}

export const DEFAULT_SETTINGS: AppSettings = {
  version: 2,
  assistantEnabled: true,
  agentEnabled: true,
  // New installs should feel invisible: local filtering starts automatically
  // and the launcher stays hidden until there is something useful to show.
  autoAnalyze: true,
  autoAnalyzeConfigured: false,
  // Quiet memory is local, source-backed, and guarded by high-confidence
  // relevance plus a denylist for conversation/account domains. It starts on
  // so the core product promise works without another setup screen.
  automaticMemoryEnabled: true,
  automaticMemoryConfigured: false,
  passiveHighlights: true,
  desktopBridgeEnabled: false,
  recapNotificationsEnabled: false,
  dailyDigestEnabled: false,
  recapCadence: 'daily',
  attentionMode: 'assist',
  // v1 requires users to connect their own cloud API key before automatic
  // awareness. Ollama remains in the internal provider type for compatibility
  // with older data, but is no longer the default or a selectable route.
  activeProvider: 'openai',
  providerSettings: structuredClone(DEFAULT_PROVIDERS),
  relevanceThreshold: 28,
  maxModelCallsPerDay: 30,
  maxSourceCharacters: 16_000,
  siteAccess: structuredClone(DEFAULT_SITE_ACCESS_POLICY),
};

function boundedNumber(value: unknown, fallback: number, minimum: number, maximum: number): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? Math.min(maximum, Math.max(minimum, numeric)) : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isProviderId(value: unknown): value is ProviderId {
  return typeof value === 'string' && PROVIDER_IDS.includes(value as ProviderId);
}

function boundedString(value: unknown, fallback: string, maximum: number): string {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maximum
    ? value.trim()
    : fallback;
}

function hostList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0 && item.length <= 253))].slice(0, 100);
}

function providerPatch(value: unknown): Partial<ProviderSettings> {
  if (!isRecord(value)) return {};
  const patch: Partial<ProviderSettings> = {};
  const model = boundedString(value.model, '', 200);
  const baseUrl = boundedString(value.baseUrl, '', 500);
  if (model) patch.model = model;
  if (baseUrl) patch.baseUrl = baseUrl;
  if (typeof value.enabled === 'boolean') patch.enabled = value.enabled;
  if (typeof value.rememberKey === 'boolean') patch.rememberKey = value.rememberKey;
  return patch;
}

export class ChromeStorageStore implements KeyValueStore {
  async get<T>(key: string): Promise<T | undefined> {
    const result = await chrome.storage.local.get(key);
    return result[key] as T | undefined;
  }

  async set<T>(key: string, value: T): Promise<void> {
    await chrome.storage.local.set({ [key]: value });
  }

  async remove(key: string): Promise<void> {
    await chrome.storage.local.remove(key);
  }
}

export function normalizeSettings(stored: unknown): AppSettings {
  const candidate = isRecord(stored) ? stored : {};
  const storedProviders = isRecord(candidate.providerSettings) ? candidate.providerSettings : {};
  const storedSiteAccess = isRecord(candidate.siteAccess) ? candidate.siteAccess : {};
  // Older builds defaulted this to false but had no way to distinguish a
  // deliberate opt-out from an untouched default. Treat an unmarked profile as
  // the new automatic default; once the user saves settings, the marker keeps
  // their explicit choice intact.
  const autoAnalyzeConfigured = typeof candidate.autoAnalyzeConfigured === 'boolean'
    ? candidate.autoAnalyzeConfigured
    : false;
  const automaticMemoryConfigured = typeof candidate.automaticMemoryConfigured === 'boolean'
    ? candidate.automaticMemoryConfigured
    : false;
  const requestedProvider = isProviderId(candidate.activeProvider) ? candidate.activeProvider : DEFAULT_SETTINGS.activeProvider;
  const activeProvider = requestedProvider === 'ollama' ? DEFAULT_SETTINGS.activeProvider : requestedProvider;
  return {
    ...DEFAULT_SETTINGS,
    version: 2,
    assistantEnabled: typeof candidate.assistantEnabled === 'boolean' ? candidate.assistantEnabled : DEFAULT_SETTINGS.assistantEnabled,
    agentEnabled: typeof candidate.agentEnabled === 'boolean' ? candidate.agentEnabled : DEFAULT_SETTINGS.agentEnabled,
    autoAnalyze: autoAnalyzeConfigured && typeof candidate.autoAnalyze === 'boolean'
      ? candidate.autoAnalyze
      : DEFAULT_SETTINGS.autoAnalyze,
    autoAnalyzeConfigured,
    automaticMemoryEnabled: automaticMemoryConfigured && typeof candidate.automaticMemoryEnabled === 'boolean'
      ? candidate.automaticMemoryEnabled
      : DEFAULT_SETTINGS.automaticMemoryEnabled,
    automaticMemoryConfigured,
    passiveHighlights: typeof candidate.passiveHighlights === 'boolean' ? candidate.passiveHighlights : DEFAULT_SETTINGS.passiveHighlights,
    desktopBridgeEnabled: typeof candidate.desktopBridgeEnabled === 'boolean' ? candidate.desktopBridgeEnabled : DEFAULT_SETTINGS.desktopBridgeEnabled,
    recapNotificationsEnabled: typeof candidate.recapNotificationsEnabled === 'boolean' ? candidate.recapNotificationsEnabled : DEFAULT_SETTINGS.recapNotificationsEnabled,
    dailyDigestEnabled: typeof candidate.dailyDigestEnabled === 'boolean' ? candidate.dailyDigestEnabled : DEFAULT_SETTINGS.dailyDigestEnabled,
    recapCadence: RECAP_CADENCES.includes(candidate.recapCadence as (typeof RECAP_CADENCES)[number]) ? candidate.recapCadence as AppSettings['recapCadence'] : DEFAULT_SETTINGS.recapCadence,
    attentionMode: ATTENTION_MODES.includes(candidate.attentionMode as (typeof ATTENTION_MODES)[number]) ? candidate.attentionMode as AppSettings['attentionMode'] : DEFAULT_SETTINGS.attentionMode,
    activeProvider,
    providerSettings: {
      ollama: { ...DEFAULT_PROVIDERS.ollama, ...providerPatch(storedProviders.ollama) },
      openai: { ...DEFAULT_PROVIDERS.openai, ...providerPatch(storedProviders.openai) },
      anthropic: { ...DEFAULT_PROVIDERS.anthropic, ...providerPatch(storedProviders.anthropic) },
      gemini: { ...DEFAULT_PROVIDERS.gemini, ...providerPatch(storedProviders.gemini) },
      openrouter: { ...DEFAULT_PROVIDERS.openrouter, ...providerPatch(storedProviders.openrouter) },
    },
    relevanceThreshold: boundedNumber(candidate.relevanceThreshold, DEFAULT_SETTINGS.relevanceThreshold, 10, 70),
    maxModelCallsPerDay: boundedNumber(candidate.maxModelCallsPerDay, DEFAULT_SETTINGS.maxModelCallsPerDay, 1, 500),
    maxSourceCharacters: boundedNumber(candidate.maxSourceCharacters, DEFAULT_SETTINGS.maxSourceCharacters, 2_000, 50_000),
    siteAccess: {
      mode: SITE_ACCESS_MODES.includes(storedSiteAccess.mode as (typeof SITE_ACCESS_MODES)[number]) ? storedSiteAccess.mode as SiteAccessPolicy['mode'] : DEFAULT_SITE_ACCESS_POLICY.mode,
      allowedHosts: hostList(storedSiteAccess.allowedHosts),
      blockedHosts: hostList(storedSiteAccess.blockedHosts),
      redactSensitiveData: typeof storedSiteAccess.redactSensitiveData === 'boolean'
        ? storedSiteAccess.redactSensitiveData
        : DEFAULT_SITE_ACCESS_POLICY.redactSensitiveData,
    },
  };
}

export async function getSettings(): Promise<AppSettings> {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  return normalizeSettings(result[SETTINGS_KEY]);
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  // Any explicit save is a user acknowledgement of the current automatic
  // analysis choice. This prevents future migrations from overriding a
  // deliberate off switch.
  const sanitized = normalizeSettings({
    ...settings,
    autoAnalyzeConfigured: true,
    automaticMemoryConfigured: true,
  });
  await chrome.storage.local.set({ [SETTINGS_KEY]: sanitized });
}

async function getStoredKeys(area: chrome.storage.StorageArea): Promise<Partial<Record<ProviderId, string>>> {
  const result = await area.get(PROVIDER_KEYS_KEY);
  return (result[PROVIDER_KEYS_KEY] as Partial<Record<ProviderId, string>> | undefined) ?? {};
}

export async function saveProviderKey(
  id: ProviderId,
  apiKey: string,
  remember: boolean,
): Promise<void> {
  const sessionKeys = await getStoredKeys(chrome.storage.session);
  const localKeys = await getStoredKeys(chrome.storage.local);
  const trimmed = apiKey.trim();
  if (!trimmed) {
    delete sessionKeys[id];
    delete localKeys[id];
  } else if (remember) {
    localKeys[id] = trimmed;
    delete sessionKeys[id];
  } else {
    sessionKeys[id] = trimmed;
    delete localKeys[id];
  }
  await Promise.all([
    chrome.storage.session.set({ [PROVIDER_KEYS_KEY]: sessionKeys }),
    chrome.storage.local.set({ [PROVIDER_KEYS_KEY]: localKeys }),
  ]);
}

/**
 * Move an existing provider key between session-only and browser-local storage.
 * An empty key in the settings form means "keep the current key", so deleting
 * a key remains an explicit action through saveProviderKey('', ...).
 */
export async function setProviderKeyPersistence(id: ProviderId, remember: boolean): Promise<void> {
  const sessionKeys = await getStoredKeys(chrome.storage.session);
  const localKeys = await getStoredKeys(chrome.storage.local);
  const existing = sessionKeys[id] ?? localKeys[id];
  if (!existing) return;

  if (remember) {
    localKeys[id] = existing;
    delete sessionKeys[id];
  } else {
    sessionKeys[id] = existing;
    delete localKeys[id];
  }

  await Promise.all([
    chrome.storage.session.set({ [PROVIDER_KEYS_KEY]: sessionKeys }),
    chrome.storage.local.set({ [PROVIDER_KEYS_KEY]: localKeys }),
  ]);
}

export async function hasProviderKey(id: ProviderId): Promise<boolean> {
  const [session, local] = await Promise.all([
    getStoredKeys(chrome.storage.session),
    getStoredKeys(chrome.storage.local),
  ]);
  return Boolean(session[id] || local[id]);
}

export async function getActiveProviderSettings(): Promise<ProviderSettings> {
  const settings = await getSettings();
  return getProviderSettings(settings.activeProvider);
}

export async function getProviderSettings(id: ProviderId): Promise<ProviderSettings> {
  const settings = await getSettings();
  const selected = structuredClone(settings.providerSettings[id] ?? DEFAULT_PROVIDERS.ollama);
  if (selected.id === 'ollama') return selected;
  const [session, local] = await Promise.all([
    getStoredKeys(chrome.storage.session),
    getStoredKeys(chrome.storage.local),
  ]);
  const apiKey = session[selected.id] ?? local[selected.id];
  return apiKey ? { ...selected, apiKey } : selected;
}

export async function getDailyUsage(): Promise<DailyUsage> {
  const today = new Date().toISOString().slice(0, 10);
  const result = await chrome.storage.local.get(DAILY_USAGE_KEY);
  const usage = result[DAILY_USAGE_KEY] as DailyUsage | undefined;
  return usage?.day === today
    ? usage
    : { day: today, calls: 0, inputTokens: 0, outputTokens: 0 };
}

export async function recordUsage(inputTokens = 0, outputTokens = 0): Promise<DailyUsage> {
  const usage = await getDailyUsage();
  const next = {
    ...usage,
    calls: usage.calls + 1,
    inputTokens: usage.inputTokens + inputTokens,
    outputTokens: usage.outputTokens + outputTokens,
  };
  await chrome.storage.local.set({ [DAILY_USAGE_KEY]: next });
  return next;
}

export async function getCachedAnalysis<T>(key: string): Promise<T | undefined> {
  const result = await chrome.storage.local.get(CACHE_KEY);
  const cache = (result[CACHE_KEY] as Record<string, { value: T; createdAt: number }> | undefined) ?? {};
  const item = cache[key];
  if (!item || Date.now() - item.createdAt > 6 * 60 * 60 * 1000) return undefined;
  return item.value;
}

export async function setCachedAnalysis<T>(key: string, value: T): Promise<void> {
  const result = await chrome.storage.local.get(CACHE_KEY);
  const cache = (result[CACHE_KEY] as Record<string, { value: T; createdAt: number }> | undefined) ?? {};
  const entries = Object.entries(cache)
    .filter(([entryKey]) => entryKey !== key)
    .sort(([, a], [, b]) => b.createdAt - a.createdAt)
    .slice(0, 24);
  await chrome.storage.local.set({
    [CACHE_KEY]: Object.fromEntries([[key, { value, createdAt: Date.now() }], ...entries]),
  });
}

export async function clearAnalysisCache(): Promise<void> {
  await chrome.storage.local.remove(CACHE_KEY);
}

export async function getActionLog(): Promise<ActionLogEntry[]> {
  const result = await chrome.storage.local.get(ACTION_LOG_KEY);
  return parseActionLog(result[ACTION_LOG_KEY]);
}

export async function recordActionLog(entry: ActionLogEntry): Promise<void> {
  if (!isValidActionLogEntry(entry)) return;
  const existing = await getActionLog();
  await chrome.storage.local.set({ [ACTION_LOG_KEY]: [entry, ...existing].slice(0, 100) });
}

export async function updateActionLog(id: string, patch: Partial<ActionLogEntry>): Promise<ActionLogEntry | undefined> {
  const existing = await getActionLog();
  const current = existing.find((entry) => entry.id === id);
  if (!current) return undefined;
  const updated = { ...current, ...patch };
  if (!isValidActionLogEntry(updated)) return undefined;
  await chrome.storage.local.set({
    [ACTION_LOG_KEY]: existing.map((entry) => (entry.id === id ? updated : entry)),
  });
  return updated;
}

export async function clearActionLog(): Promise<void> {
  await chrome.storage.local.remove(ACTION_LOG_KEY);
}
