import { createEmptyProfile, type PersonalMemorySnapshot } from '@intellect/personal-memory';
import {
  createDeviceId,
  createPairingUri,
  createSyncSecret,
  decryptSyncPayload,
  encryptSyncPayload,
  mergeSyncPayloads,
  parsePairingUri,
  type SyncPayload,
} from '@intellect/sync-protocol';
import { describe, expect, it } from 'vitest';

function snapshot(updatedAt: string): PersonalMemorySnapshot {
  return {
    profile: { ...createEmptyProfile(updatedAt), interests: ['robotics'], updatedAt },
    records: [],
    insights: [],
  };
}

describe('encrypted sync protocol', () => {
  it('round-trips an encrypted payload without exposing profile text', async () => {
    const secret = createSyncSecret();
    const payload: SyncPayload = {
      schemaVersion: 1,
      deviceId: createDeviceId(),
      updatedAt: '2026-11-30T12:00:00.000Z',
      memory: snapshot('2026-11-30T12:00:00.000Z'),
      tombstones: [],
    };
    const envelope = await encryptSyncPayload(payload, { vaultId: 'vault-test', secret });
    expect(envelope.ciphertext).not.toContain('robotics');
    await expect(decryptSyncPayload(envelope, secret)).resolves.toEqual(payload);
    await expect(decryptSyncPayload(envelope, createSyncSecret())).rejects.toThrow();
  });

  it('merges newer records and honors deletion tombstones', () => {
    const base: SyncPayload = {
      schemaVersion: 1,
      deviceId: 'device-a',
      updatedAt: '2026-11-30T12:00:00.000Z',
      memory: snapshot('2026-11-30T12:00:00.000Z'),
      tombstones: [],
    };
    const local: SyncPayload = {
      ...base,
      memory: {
        ...base.memory,
        records: [{
          id: 'memory-1', category: 'project', content: 'old', status: 'confirmed', confidence: 1,
          source: 'manual', createdAt: '2026-11-30T10:00:00.000Z', updatedAt: '2026-11-30T10:00:00.000Z',
        }],
      },
    };
    const remote: SyncPayload = {
      ...base,
      deviceId: 'device-b',
      updatedAt: '2026-11-30T13:00:00.000Z',
      tombstones: [{ collection: 'record', id: 'memory-1', deletedAt: '2026-11-30T11:00:00.000Z' }],
    };
    expect(mergeSyncPayloads(local, remote).memory.records).toHaveLength(0);
  });

  it('creates a portable pairing link', () => {
    const input = {
      serverUrl: 'https://sync.example', vaultId: 'vault-1', accessToken: 'token-1', secret: createSyncSecret(),
    };
    expect(parsePairingUri(createPairingUri(input))).toEqual(input);
  });
});
