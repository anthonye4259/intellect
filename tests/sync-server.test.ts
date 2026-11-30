import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSyncServer } from '../apps/sync-server/src/server.js';
import { afterEach, describe, expect, it } from 'vitest';

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe('self-hosted sync server', () => {
  it('stores only an authenticated opaque envelope and detects conflicts', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'intellect-sync-'));
    directories.push(directory);
    const server = createSyncServer({ dataDirectory: directory });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not start.');
    const baseUrl = `http://127.0.0.1:${address.port}`;
    try {
      const created = await fetch(`${baseUrl}/v1/vaults`, { method: 'POST' });
      expect(created.status).toBe(201);
      const credentials = await created.json() as { vaultId: string; accessToken: string };
      const envelope = {
        version: 1,
        vaultId: credentials.vaultId,
        revision: 0,
        deviceId: 'device-test',
        updatedAt: '2026-11-30T12:00:00.000Z',
        algorithm: 'AES-GCM',
        kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 310000, salt: 'salt' },
        iv: 'opaque-iv',
        ciphertext: 'opaque-ciphertext',
      };
      const saved = await fetch(`${baseUrl}/v1/vaults/${credentials.vaultId}`, {
        method: 'PUT',
        headers: { authorization: `Bearer ${credentials.accessToken}`, 'content-type': 'application/json', 'if-match': '0' },
        body: JSON.stringify(envelope),
      });
      expect(saved.status).toBe(200);
      const downloaded = await fetch(`${baseUrl}/v1/vaults/${credentials.vaultId}`, {
        headers: { authorization: `Bearer ${credentials.accessToken}` },
      });
      expect(await downloaded.json()).toMatchObject({ ciphertext: 'opaque-ciphertext', revision: 1 });
      const conflict = await fetch(`${baseUrl}/v1/vaults/${credentials.vaultId}`, {
        method: 'PUT',
        headers: { authorization: `Bearer ${credentials.accessToken}`, 'content-type': 'application/json', 'if-match': '0' },
        body: JSON.stringify(envelope),
      });
      expect(conflict.status).toBe(409);
      const unauthorized = await fetch(`${baseUrl}/v1/vaults/${credentials.vaultId}`, {
        headers: { authorization: 'Bearer wrong' },
      });
      expect(unauthorized.status).toBe(404);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});
