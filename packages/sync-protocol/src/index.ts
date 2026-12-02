import type { MemoryRecord, PersonalMemorySnapshot, PersonalProfile, SavedInsight, WorkspaceItem } from '@intellect/personal-memory';

export type SyncCollection = 'record' | 'insight' | 'workspace';

export interface SyncTombstone {
  collection: SyncCollection;
  id: string;
  deletedAt: string;
}

export interface SyncPayload {
  schemaVersion: 1;
  deviceId: string;
  updatedAt: string;
  memory: PersonalMemorySnapshot;
  settings?: Record<string, unknown>;
  tombstones: SyncTombstone[];
}

export interface EncryptedSyncEnvelope {
  version: 1;
  vaultId: string;
  revision: number;
  deviceId: string;
  updatedAt: string;
  algorithm: 'AES-GCM';
  kdf: {
    name: 'PBKDF2';
    hash: 'SHA-256';
    iterations: number;
    salt: string;
  };
  iv: string;
  ciphertext: string;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const PBKDF2_ITERATIONS = 310_000;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

async function deriveKey(secret: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function createSyncSecret(): string {
  return bytesToBase64Url(randomBytes(32));
}

export function createDeviceId(): string {
  return `device-${bytesToBase64Url(randomBytes(12))}`;
}

export async function encryptSyncPayload(
  payload: SyncPayload,
  options: { vaultId: string; secret: string; revision?: number },
): Promise<EncryptedSyncEnvelope> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveKey(options.secret, salt, PBKDF2_ITERATIONS);
  const additionalData = textEncoder.encode(`${options.vaultId}:v1`);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData },
    key,
    textEncoder.encode(JSON.stringify(payload)),
  );
  return {
    version: 1,
    vaultId: options.vaultId,
    revision: options.revision ?? 0,
    deviceId: payload.deviceId,
    updatedAt: payload.updatedAt,
    algorithm: 'AES-GCM',
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: PBKDF2_ITERATIONS,
      salt: bytesToBase64Url(salt),
    },
    iv: bytesToBase64Url(iv),
    ciphertext: bytesToBase64Url(new Uint8Array(encrypted)),
  };
}

export async function decryptSyncPayload(
  envelope: EncryptedSyncEnvelope,
  secret: string,
): Promise<SyncPayload> {
  if (envelope.version !== 1 || envelope.algorithm !== 'AES-GCM') {
    throw new Error('Unsupported Intellect sync envelope.');
  }
  const salt = base64UrlToBytes(envelope.kdf.salt);
  const iv = base64UrlToBytes(envelope.iv);
  const key = await deriveKey(secret, salt, envelope.kdf.iterations);
  const decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: textEncoder.encode(`${envelope.vaultId}:v1`),
    },
    key,
    base64UrlToBytes(envelope.ciphertext) as BufferSource,
  );
  const payload = JSON.parse(textDecoder.decode(decrypted)) as SyncPayload;
  if (payload.schemaVersion !== 1 || !payload.memory || !Array.isArray(payload.tombstones)) {
    throw new Error('Invalid Intellect sync payload.');
  }
  return payload;
}

function newest<T>(left: T, right: T, timestamp: (item: T) => string): T {
  return Date.parse(timestamp(right)) >= Date.parse(timestamp(left)) ? right : left;
}

function mergeById<T extends { id: string }>(
  left: T[],
  right: T[],
  timestamp: (item: T) => string,
): T[] {
  const merged = new Map<string, T>();
  for (const item of [...left, ...right]) {
    const existing = merged.get(item.id);
    merged.set(item.id, existing ? newest(existing, item, timestamp) : item);
  }
  return [...merged.values()].sort((a, b) => Date.parse(timestamp(b)) - Date.parse(timestamp(a)));
}

function mergeProfile(left: PersonalProfile, right: PersonalProfile): PersonalProfile {
  const hasContext = (profile: PersonalProfile) => Boolean(
    profile.onboardingText || profile.professionalBackground || profile.interests.length ||
    profile.currentProjects.length || profile.shortTermGoals.length || profile.peopleOrganizations.length,
  );
  if (hasContext(left) && !hasContext(right)) return left;
  if (hasContext(right) && !hasContext(left)) return right;
  return newest(left, right, (profile) => profile.updatedAt);
}

function applyTombstones<T extends { id: string }>(
  items: T[],
  tombstones: SyncTombstone[],
  collection: SyncCollection,
  timestamp: (item: T) => string,
): T[] {
  const deleted = new Map(
    tombstones.filter((tombstone) => tombstone.collection === collection).map((item) => [item.id, item.deletedAt]),
  );
  return items.filter((item) => {
    const deletedAt = deleted.get(item.id);
    return !deletedAt || Date.parse(timestamp(item)) > Date.parse(deletedAt);
  });
}

export function mergeSyncPayloads(local: SyncPayload, remote: SyncPayload): SyncPayload {
  const tombstones = mergeById(
    [...local.tombstones.map((item) => ({ ...item, id: `${item.collection}:${item.id}` })),
      ...remote.tombstones.map((item) => ({ ...item, id: `${item.collection}:${item.id}` }))],
    [],
    (item) => item.deletedAt,
  ).map(({ id: compoundId, ...item }) => ({
    ...item,
    id: compoundId.slice(compoundId.indexOf(':') + 1),
  }));
  const records = applyTombstones<MemoryRecord>(
    mergeById(local.memory.records, remote.memory.records, (record) => record.updatedAt),
    tombstones,
    'record',
    (record) => record.updatedAt,
  );
  const insights = applyTombstones<SavedInsight>(
    mergeById(local.memory.insights, remote.memory.insights, (insight) => insight.createdAt),
    tombstones,
    'insight',
    (insight) => insight.createdAt,
  );
  const workspace = applyTombstones<WorkspaceItem>(
    mergeById(local.memory.workspace ?? [], remote.memory.workspace ?? [], (item) => item.updatedAt),
    tombstones,
    'workspace',
    (item) => item.updatedAt,
  );
  return {
    schemaVersion: 1,
    deviceId: local.deviceId,
    updatedAt: new Date(Math.max(Date.parse(local.updatedAt), Date.parse(remote.updatedAt))).toISOString(),
    memory: {
      profile: mergeProfile(local.memory.profile, remote.memory.profile),
      records,
      insights,
      workspace,
    },
    settings: { ...(remote.settings ?? {}), ...(local.settings ?? {}) },
    tombstones,
  };
}

export function createPairingUri(input: {
  serverUrl: string;
  vaultId: string;
  accessToken: string;
  secret: string;
}): string {
  const url = new URL('intellect://pair');
  url.searchParams.set('server', input.serverUrl);
  url.searchParams.set('vault', input.vaultId);
  url.searchParams.set('token', input.accessToken);
  url.searchParams.set('secret', input.secret);
  return url.toString();
}

export function parsePairingUri(value: string): {
  serverUrl: string;
  vaultId: string;
  accessToken: string;
  secret: string;
} {
  const url = new URL(value);
  if (url.protocol !== 'intellect:' || url.hostname !== 'pair') throw new Error('Invalid Intellect pairing link.');
  const serverUrl = url.searchParams.get('server');
  const vaultId = url.searchParams.get('vault');
  const accessToken = url.searchParams.get('token');
  const secret = url.searchParams.get('secret');
  if (!serverUrl || !vaultId || !accessToken || !secret) throw new Error('Incomplete Intellect pairing link.');
  return { serverUrl, vaultId, accessToken, secret };
}
