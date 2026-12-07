import { PersonalMemoryRepository } from '@intellect/personal-memory';
import {
  createDeviceId,
  createPairingUri,
  createSyncSecret,
  decryptSyncPayload,
  encryptSyncPayload,
  mergeSyncPayloads,
  parsePairingUri,
  type EncryptedSyncEnvelope,
  type SyncCollection,
  type SyncPayload,
  type SyncTombstone,
} from '@intellect/sync-protocol';
import {
  ChromeStorageStore,
  getSettings,
  saveSettings,
  type AppSettings,
} from './storage';

export interface SyncConfiguration {
  enabled: boolean;
  serverUrl: string;
  vaultId: string;
  deviceId: string;
  revision: number;
  lastSyncedAt?: string;
  lastSyncError?: string;
  rememberCredentials: boolean;
  accessToken?: string;
  secret?: string;
}

export const SYNC_CONFIGURATION_KEY = 'intellect.sync-config.v1';
const CREDENTIALS_KEY = 'intellect.sync-credentials.v1';
const TOMBSTONES_KEY = 'intellect.sync-tombstones.v1';
const memory = new PersonalMemoryRepository(new ChromeStorageStore());

function normalizeServerUrl(value: string): string {
  const url = new URL(value.trim());
  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && localHost)) {
    throw new Error('Sync servers must use HTTPS. HTTP is allowed only for a local server.');
  }
  return url.origin;
}

async function credentialsFrom(area: chrome.storage.StorageArea): Promise<{ accessToken?: string; secret?: string }> {
  const result = await area.get(CREDENTIALS_KEY);
  return (result[CREDENTIALS_KEY] as { accessToken?: string; secret?: string } | undefined) ?? {};
}

export async function getSyncConfiguration(): Promise<SyncConfiguration | undefined> {
  const result = await chrome.storage.local.get(SYNC_CONFIGURATION_KEY);
  const metadata = result[SYNC_CONFIGURATION_KEY] as Omit<SyncConfiguration, 'accessToken' | 'secret'> | undefined;
  if (!metadata) return undefined;
  const [session, local] = await Promise.all([
    credentialsFrom(chrome.storage.session),
    credentialsFrom(chrome.storage.local),
  ]);
  return { ...metadata, ...local, ...session };
}

async function saveSyncConfiguration(configuration: SyncConfiguration): Promise<void> {
  const { accessToken, secret, ...metadata } = configuration;
  await chrome.storage.local.set({ [SYNC_CONFIGURATION_KEY]: metadata });
  const credentials = accessToken && secret ? { accessToken, secret } : {};
  if (configuration.rememberCredentials) {
    await Promise.all([
      chrome.storage.local.set({ [CREDENTIALS_KEY]: credentials }),
      chrome.storage.session.remove(CREDENTIALS_KEY),
    ]);
  } else {
    await Promise.all([
      chrome.storage.session.set({ [CREDENTIALS_KEY]: credentials }),
      chrome.storage.local.remove(CREDENTIALS_KEY),
    ]);
  }
}

async function requestServerPermission(serverUrl: string): Promise<void> {
  const origin = `${new URL(serverUrl).origin}/*`;
  if (await chrome.permissions.contains({ origins: [origin] })) return;
  const granted = await chrome.permissions.request({ origins: [origin] });
  if (!granted) throw new Error('Chrome did not grant access to the sync server.');
}

function preferences(settings: AppSettings): Record<string, unknown> {
  return {
    attentionMode: settings.attentionMode,
    relevanceThreshold: settings.relevanceThreshold,
    passiveHighlights: settings.passiveHighlights,
    maxModelCallsPerDay: settings.maxModelCallsPerDay,
    maxSourceCharacters: settings.maxSourceCharacters,
  };
}

async function applyPreferences(value: Record<string, unknown> | undefined): Promise<void> {
  if (!value) return;
  const current = await getSettings();
  const attentionMode = value.attentionMode;
  await saveSettings({
    ...current,
    ...(attentionMode === 'quiet' || attentionMode === 'assist' || attentionMode === 'focus'
      ? { attentionMode }
      : {}),
    ...(typeof value.relevanceThreshold === 'number' ? { relevanceThreshold: value.relevanceThreshold } : {}),
    ...(typeof value.passiveHighlights === 'boolean' ? { passiveHighlights: value.passiveHighlights } : {}),
    ...(typeof value.maxModelCallsPerDay === 'number' ? { maxModelCallsPerDay: value.maxModelCallsPerDay } : {}),
    ...(typeof value.maxSourceCharacters === 'number' ? { maxSourceCharacters: value.maxSourceCharacters } : {}),
  });
}

async function tombstones(): Promise<SyncTombstone[]> {
  const result = await chrome.storage.local.get(TOMBSTONES_KEY);
  return (result[TOMBSTONES_KEY] as SyncTombstone[] | undefined) ?? [];
}

export async function recordSyncTombstone(collection: SyncCollection, id: string): Promise<void> {
  const existing = await tombstones();
  const next = existing.filter((item) => !(item.collection === collection && item.id === id));
  next.push({ collection, id, deletedAt: new Date().toISOString() });
  await chrome.storage.local.set({ [TOMBSTONES_KEY]: next.slice(-1_000) });
}

async function localPayload(deviceId: string): Promise<SyncPayload> {
  return {
    schemaVersion: 1,
    deviceId,
    updatedAt: new Date().toISOString(),
    memory: await memory.exportAll(),
    settings: preferences(await getSettings()),
    tombstones: await tombstones(),
  };
}

async function fetchEnvelope(configuration: SyncConfiguration): Promise<EncryptedSyncEnvelope | undefined> {
  const response = await fetch(`${configuration.serverUrl}/v1/vaults/${configuration.vaultId}`, {
    headers: { authorization: `Bearer ${configuration.accessToken}` },
    cache: 'no-store',
  });
  if (response.status === 204) return undefined;
  if (!response.ok) throw new Error(`Sync download failed (${response.status}).`);
  return response.json() as Promise<EncryptedSyncEnvelope>;
}

async function uploadEnvelope(
  configuration: SyncConfiguration,
  payload: SyncPayload,
  revision: number,
): Promise<EncryptedSyncEnvelope | undefined> {
  const envelope = await encryptSyncPayload(payload, {
    vaultId: configuration.vaultId,
    secret: configuration.secret!,
    revision,
  });
  const response = await fetch(`${configuration.serverUrl}/v1/vaults/${configuration.vaultId}`, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${configuration.accessToken}`,
      'content-type': 'application/json',
      'if-match': String(revision),
    },
    body: JSON.stringify(envelope),
  });
  if (response.status === 409) return undefined;
  if (!response.ok) throw new Error(`Sync upload failed (${response.status}).`);
  return response.json() as Promise<EncryptedSyncEnvelope>;
}

function clearSyncError(configuration: SyncConfiguration): SyncConfiguration {
  const { lastSyncError: _lastSyncError, ...withoutError } = configuration;
  return withoutError;
}

export async function syncNow(): Promise<SyncConfiguration> {
  const loadedConfiguration = await getSyncConfiguration();
  if (!loadedConfiguration?.enabled || !loadedConfiguration.accessToken || !loadedConfiguration.secret) {
    throw new Error('Sync is not connected on this device.');
  }
  let configuration: SyncConfiguration = loadedConfiguration;
  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const remoteEnvelope = await fetchEnvelope(configuration);
      const local = await localPayload(configuration.deviceId);
      const merged = remoteEnvelope
        ? mergeSyncPayloads(local, await decryptSyncPayload(remoteEnvelope, configuration.secret!))
        : local;
      const revision = remoteEnvelope?.revision ?? configuration.revision;
      const saved = await uploadEnvelope(configuration, merged, revision);
      if (!saved) continue;
      await memory.replaceAll(merged.memory);
      await applyPreferences(merged.settings);
      await chrome.storage.local.set({ [TOMBSTONES_KEY]: merged.tombstones });
      configuration = {
        ...clearSyncError(configuration),
        revision: saved.revision,
        lastSyncedAt: new Date().toISOString(),
      };
      await saveSyncConfiguration(configuration);
      return configuration;
    }
    throw new Error('Sync changed on another device. Try again.');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Sync failed.';
    try {
      const current = await getSyncConfiguration();
      if (current?.vaultId === configuration.vaultId) {
        await saveSyncConfiguration({ ...current, lastSyncError: message });
      }
    } catch {
      // The original sync error is more useful than a secondary storage error.
    }
    throw error;
  }
}

export async function syncIfConnected(): Promise<SyncConfiguration | undefined> {
  const configuration = await getSyncConfiguration();
  if (!configuration?.enabled || !configuration.accessToken || !configuration.secret) return undefined;
  return syncNow();
}

export async function createSyncVault(serverUrl: string, rememberCredentials: boolean): Promise<SyncConfiguration> {
  const normalized = normalizeServerUrl(serverUrl);
  await requestServerPermission(normalized);
  const response = await fetch(`${normalized}/v1/vaults`, { method: 'POST' });
  if (!response.ok) throw new Error(`Could not create sync vault (${response.status}).`);
  const created = await response.json() as { vaultId: string; accessToken: string; revision: number };
  const configuration: SyncConfiguration = {
    enabled: true,
    serverUrl: normalized,
    vaultId: created.vaultId,
    deviceId: createDeviceId(),
    revision: created.revision,
    rememberCredentials,
    accessToken: created.accessToken,
    secret: createSyncSecret(),
  };
  await saveSyncConfiguration(configuration);
  return syncNow();
}

export async function pairSyncVault(pairingLink: string, rememberCredentials: boolean): Promise<SyncConfiguration> {
  const paired = parsePairingUri(pairingLink.trim());
  const serverUrl = normalizeServerUrl(paired.serverUrl);
  await requestServerPermission(serverUrl);
  const configuration: SyncConfiguration = {
    enabled: true,
    serverUrl,
    vaultId: paired.vaultId,
    deviceId: createDeviceId(),
    revision: 0,
    rememberCredentials,
    accessToken: paired.accessToken,
    secret: paired.secret,
  };
  await saveSyncConfiguration(configuration);
  return syncNow();
}

export function pairingLink(configuration: SyncConfiguration): string {
  if (!configuration.accessToken || !configuration.secret) throw new Error('Sync credentials are unavailable.');
  return createPairingUri({
    serverUrl: configuration.serverUrl,
    vaultId: configuration.vaultId,
    accessToken: configuration.accessToken,
    secret: configuration.secret,
  });
}

export async function disconnectSync(): Promise<void> {
  await Promise.all([
    chrome.storage.local.remove([SYNC_CONFIGURATION_KEY, CREDENTIALS_KEY, TOMBSTONES_KEY]),
    chrome.storage.session.remove(CREDENTIALS_KEY),
  ]);
}

export async function deleteSyncVault(): Promise<void> {
  const configuration = await getSyncConfiguration();
  if (!configuration?.accessToken) throw new Error('Sync credentials are unavailable on this device.');
  const response = await fetch(`${configuration.serverUrl}/v1/vaults/${configuration.vaultId}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${configuration.accessToken}` },
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`Could not delete the remote vault (${response.status}).`);
  }
  await disconnectSync();
}
