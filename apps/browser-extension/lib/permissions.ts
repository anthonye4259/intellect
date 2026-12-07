import type { ProviderSettings } from '@intellect/model-providers';
import { mayAnalyzeUrl, type SiteAccessPolicy } from '@intellect/privacy';
import { saveSettings, type AppSettings } from './storage';
import { MAC_BRIDGE_ORIGIN } from './bridge';

const PASSIVE_SCRIPT_ID = 'intellect-passive-access-v1';
const CONTENT_SCRIPT_FILE = 'content-scripts/content.js';
export const ALL_WEB_ORIGINS = ['http://*/*', 'https://*/*'];

/**
 * Remote model traffic must be encrypted. Plain HTTP is only accepted for a
 * model server running on this device, where it never leaves the local host.
 */
export function isSafeProviderBaseUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    return url.protocol === 'https:' || (url.protocol === 'http:' && localHost);
  } catch {
    return false;
  }
}

export async function requestMacBridgeAccess(): Promise<boolean> {
  if (await chrome.permissions.contains({ origins: [MAC_BRIDGE_ORIGIN] })) return true;
  return chrome.permissions.request({ origins: [MAC_BRIDGE_ORIGIN] });
}

function normalizedHost(value: string): string | undefined {
  const candidate = value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!candidate || /[^a-z0-9.*:-]/.test(candidate)) return undefined;
  return candidate;
}

export function hostPatterns(value: string): string[] {
  const host = normalizedHost(value);
  if (!host) return [];
  return [`http://${host}/*`, `https://${host}/*`];
}

export function providerOriginPattern(provider: ProviderSettings): string | undefined {
  if (!provider.enabled) return undefined;
  if (!isSafeProviderBaseUrl(provider.baseUrl)) return undefined;
  try {
    const origin = new URL(provider.baseUrl).origin;
    return `${origin}/*`;
  } catch {
    return undefined;
  }
}

export function passiveAccessPatterns(policy: SiteAccessPolicy): {
  matches: string[];
  excludeMatches: string[];
} {
  const excludeMatches = policy.blockedHosts.flatMap((host) => {
    return hostPatterns(host);
  });
  if (policy.mode === 'manual') return { matches: [], excludeMatches };
  if (policy.mode === 'allow-all') {
    return { matches: ALL_WEB_ORIGINS, excludeMatches };
  }
  const matches = policy.allowedHosts.flatMap((host) => {
    return hostPatterns(host);
  });
  return { matches: [...new Set(matches)], excludeMatches };
}

export function requiredOptionalOrigins(settings: AppSettings): string[] {
  const passive = settings.assistantEnabled
    ? passiveAccessPatterns(settings.siteAccess).matches
    : [];
  const provider = providerOriginPattern(settings.providerSettings[settings.activeProvider]);
  return [...new Set([...passive, ...(provider ? [provider] : [])])];
}

export async function requestRequiredOrigins(settings: AppSettings): Promise<boolean> {
  const origins = requiredOptionalOrigins(settings);
  if (origins.length === 0) return true;
  if (await chrome.permissions.contains({ origins })) return true;
  return chrome.permissions.request({ origins });
}

export function browserAwarenessSettings(settings: AppSettings): AppSettings {
  return {
    ...settings,
    assistantEnabled: true,
    autoAnalyze: true,
    siteAccess: { ...settings.siteAccess, mode: 'allow-all' },
  };
}

export async function hasBrowserAwarenessAccess(settings: AppSettings): Promise<boolean> {
  if (!settings.assistantEnabled || !settings.autoAnalyze || settings.siteAccess.mode === 'manual') {
    return false;
  }
  const { matches } = passiveAccessPatterns(settings.siteAccess);
  return hasAllOrigins(matches);
}

export async function revokeAllOptionalOrigins(): Promise<boolean> {
  const granted = await chrome.permissions.getAll();
  const origins = (granted.origins ?? []).filter(
    (origin) => origin.startsWith('http://') || origin.startsWith('https://') || origin === '<all_urls>',
  );
  if (origins.length === 0) return true;
  return chrome.permissions.remove({ origins });
}

async function hasAllOrigins(origins: string[]): Promise<boolean> {
  return origins.length === 0 || chrome.permissions.contains({ origins });
}

export async function syncPassiveContentRegistration(settings: AppSettings): Promise<void> {
  const updateExistingSettings = async () => {
    const tabs = await chrome.tabs.query({ url: ALL_WEB_ORIGINS });
    await Promise.allSettled(
      tabs
        .filter((tab) => tab.id)
        .map((tab) => chrome.tabs.sendMessage(
          tab.id!,
          { type: 'INTELLECT_UPDATE_SETTINGS', settings } satisfies import('./messages').ContentCommand,
        ).catch(() => undefined)),
    );
  };

  const current = await chrome.scripting.getRegisteredContentScripts({ ids: [PASSIVE_SCRIPT_ID] });
  if (current.length > 0) {
    await chrome.scripting.unregisterContentScripts({ ids: [PASSIVE_SCRIPT_ID] });
  }

  if (!settings.assistantEnabled) {
    await updateExistingSettings();
    return;
  }
  const { matches, excludeMatches } = passiveAccessPatterns(settings.siteAccess);
  if (matches.length === 0 || !(await hasAllOrigins(matches))) {
    await updateExistingSettings();
    return;
  }

  await chrome.scripting.registerContentScripts([
    {
      id: PASSIVE_SCRIPT_ID,
      matches,
      ...(excludeMatches.length > 0 ? { excludeMatches } : {}),
      js: [CONTENT_SCRIPT_FILE],
      runAt: 'document_idle',
      persistAcrossSessions: true,
    },
  ]);
  await updateExistingSettings();
}

export async function ensureContentScript(tabId: number): Promise<void> {
  const alreadyLoaded = await chrome.tabs
    .sendMessage(tabId, { type: 'INTELLECT_PING' })
    .then(() => true)
    .catch(() => false);
  if (alreadyLoaded) return;
  await chrome.scripting.executeScript({
    target: { tabId },
    files: [CONTENT_SCRIPT_FILE],
  });
}

export async function activateExistingWebTabs(settings: AppSettings): Promise<void> {
  if (!(await hasBrowserAwarenessAccess(settings))) return;
  const tabs = await chrome.tabs.query({ url: ALL_WEB_ORIGINS });
  await Promise.allSettled(
    tabs
      .filter((tab) => tab.id && tab.url && mayAnalyzeUrl(tab.url, settings.siteAccess, 'automatic'))
      .map(async (tab) => {
        await ensureContentScript(tab.id!);
        await chrome.tabs.sendMessage(tab.id!, { type: 'INTELLECT_SET_ENABLED', enabled: true } satisfies import('./messages').ContentCommand).catch(() => undefined);
      }),
  );
}

/** Update already-injected overlays without reloading the user's tabs. */
export async function setExistingWebTabsEnabled(enabled: boolean): Promise<void> {
  const tabs = await chrome.tabs.query({ url: ALL_WEB_ORIGINS });
  await Promise.allSettled(
    tabs
      .filter((tab) => tab.id)
      .map((tab) => chrome.tabs.sendMessage(tab.id!, { type: 'INTELLECT_SET_ENABLED', enabled } satisfies import('./messages').ContentCommand).catch(() => undefined)),
  );
}

/** Hide already-injected overlays immediately when the user pauses the assistant. */
export async function deactivateExistingWebTabs(): Promise<void> {
  await setExistingWebTabsEnabled(false);
}

export async function enableBrowserAwareness(settings: AppSettings): Promise<AppSettings | undefined> {
  const next = browserAwarenessSettings(settings);
  if (!(await requestRequiredOrigins(next))) return undefined;
  await saveSettings(next);
  await syncPassiveContentRegistration(next);
  await activateExistingWebTabs(next);
  return next;
}
