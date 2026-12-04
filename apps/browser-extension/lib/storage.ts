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
  version: 1;
  assistantEnabled: boolean;
  agentEnabled: boolean;
  autoAnalyze: boolean;
  passiveHighlights: boolean;
  desktopBridgeEnabled: boolean;
  recapNotificationsEnabled: boolean;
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

export const DEFAULT_SETTINGS: AppSettings = {
  version: 1,
  assistantEnabled: true,
  agentEnabled: true,
  autoAnalyze: false,
  passiveHighlights: true,
  desktopBridgeEnabled: false,
  recapNotificationsEnabled: false,
  recapCadence: 'daily',
  attentionMode: 'assist',
  activeProvider: 'ollama',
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

function mergeSettings(stored?: Partial<AppSettings>): AppSettings {
  const storedProviders: Partial<Record<ProviderId, Partial<ProviderSettings>>> =
    stored?.providerSettings ?? {};
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    providerSettings: {
      ollama: { ...DEFAULT_PROVIDERS.ollama, ...storedProviders.ollama },
      openai: { ...DEFAULT_PROVIDERS.openai, ...storedProviders.openai },
      anthropic: { ...DEFAULT_PROVIDERS.anthropic, ...storedProviders.anthropic },
      gemini: { ...DEFAULT_PROVIDERS.gemini, ...storedProviders.gemini },
      openrouter: { ...DEFAULT_PROVIDERS.openrouter, ...storedProviders.openrouter },
    },
    relevanceThreshold: boundedNumber(stored?.relevanceThreshold, DEFAULT_SETTINGS.relevanceThreshold, 10, 70),
    maxModelCallsPerDay: boundedNumber(stored?.maxModelCallsPerDay, DEFAULT_SETTINGS.maxModelCallsPerDay, 1, 500),
    maxSourceCharacters: boundedNumber(stored?.maxSourceCharacters, DEFAULT_SETTINGS.maxSourceCharacters, 2_000, 50_000),
    siteAccess: { ...DEFAULT_SITE_ACCESS_POLICY, ...stored?.siteAccess },
  };
}

export async function getSettings(): Promise<AppSettings> {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  return mergeSettings(result[SETTINGS_KEY] as Partial<AppSettings> | undefined);
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const sanitized = structuredClone(settings);
  for (const id of Object.keys(sanitized.providerSettings) as ProviderId[]) {
    delete sanitized.providerSettings[id].apiKey;
  }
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
  const selected = structuredClone(settings.providerSettings[id]);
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
  return (result[ACTION_LOG_KEY] as ActionLogEntry[] | undefined) ?? [];
}

export async function recordActionLog(entry: ActionLogEntry): Promise<void> {
  const existing = await getActionLog();
  await chrome.storage.local.set({ [ACTION_LOG_KEY]: [entry, ...existing].slice(0, 100) });
}

export async function updateActionLog(id: string, patch: Partial<ActionLogEntry>): Promise<ActionLogEntry | undefined> {
  const existing = await getActionLog();
  const current = existing.find((entry) => entry.id === id);
  if (!current) return undefined;
  const updated = { ...current, ...patch };
  await chrome.storage.local.set({
    [ACTION_LOG_KEY]: existing.map((entry) => (entry.id === id ? updated : entry)),
  });
  return updated;
}

export async function clearActionLog(): Promise<void> {
  await chrome.storage.local.remove(ACTION_LOG_KEY);
}
