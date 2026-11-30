import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

interface StoredEnvelope {
  version: 1;
  vaultId: string;
  revision: number;
  deviceId: string;
  updatedAt: string;
  algorithm: 'AES-GCM';
  kdf: Record<string, unknown>;
  iv: string;
  ciphertext: string;
}

interface VaultRecord {
  vaultId: string;
  tokenHash: string;
  createdAt: string;
  revision: number;
  envelope?: StoredEnvelope;
}

export interface SyncServerOptions {
  dataDirectory: string;
  allowedOrigins?: string[];
  maxBodyBytes?: number;
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function safeEqualHex(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left, 'hex');
  const rightBytes = Buffer.from(right, 'hex');
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  response.end(body);
}

function sendEmpty(response: ServerResponse, status: number, headers: Record<string, string> = {}): void {
  response.writeHead(status, { 'cache-control': 'no-store', ...headers });
  response.end();
}

async function readJson(request: IncomingMessage, maximum: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maximum) throw new Error('BODY_TOO_LARGE');
    chunks.push(buffer);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}

function bearerToken(request: IncomingMessage): string | undefined {
  const authorization = request.headers.authorization;
  return authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : undefined;
}

function validEnvelope(value: unknown, vaultId: string): value is StoredEnvelope {
  if (!value || typeof value !== 'object') return false;
  const envelope = value as Partial<StoredEnvelope>;
  return envelope.version === 1 &&
    envelope.vaultId === vaultId &&
    Number.isInteger(envelope.revision) &&
    typeof envelope.deviceId === 'string' && envelope.deviceId.length <= 200 &&
    typeof envelope.updatedAt === 'string' &&
    envelope.algorithm === 'AES-GCM' &&
    typeof envelope.kdf === 'object' && envelope.kdf !== null &&
    typeof envelope.iv === 'string' && envelope.iv.length <= 200 &&
    typeof envelope.ciphertext === 'string' && envelope.ciphertext.length <= 2_500_000;
}

function recordPath(dataDirectory: string, vaultId: string): string {
  if (!/^vault-[a-f0-9-]{20,60}$/i.test(vaultId)) throw new Error('INVALID_VAULT_ID');
  return join(dataDirectory, 'vaults', `${vaultId}.json`);
}

async function readRecord(dataDirectory: string, vaultId: string): Promise<VaultRecord | undefined> {
  try {
    return JSON.parse(await readFile(recordPath(dataDirectory, vaultId), 'utf8')) as VaultRecord;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

async function writeRecord(dataDirectory: string, record: VaultRecord): Promise<void> {
  const path = recordPath(dataDirectory, record.vaultId);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
  await writeFile(temporary, JSON.stringify(record), { encoding: 'utf8', mode: 0o600 });
  await rename(temporary, path);
}

function applyCors(request: IncomingMessage, response: ServerResponse, allowedOrigins: string[]): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  const allowed = allowedOrigins.includes('*') || allowedOrigins.includes(origin);
  if (!allowed) {
    sendJson(response, 403, { error: 'Origin is not allowed.' });
    return false;
  }
  response.setHeader('access-control-allow-origin', allowedOrigins.includes('*') ? '*' : origin);
  response.setHeader('access-control-allow-headers', 'authorization, content-type, if-match');
  response.setHeader('access-control-allow-methods', 'GET, PUT, POST, DELETE, OPTIONS');
  response.setHeader('vary', 'origin');
  return true;
}

export function createSyncServer(options: SyncServerOptions): Server {
  const dataDirectory = resolve(options.dataDirectory);
  const allowedOrigins = options.allowedOrigins ?? ['*'];
  const maximumBody = options.maxBodyBytes ?? 3_000_000;
  const createsByAddress = new Map<string, number[]>();

  return createServer(async (request, response) => {
    try {
      if (!applyCors(request, response, allowedOrigins)) return;
      if (request.method === 'OPTIONS') {
        sendEmpty(response, 204);
        return;
      }
      const url = new URL(request.url ?? '/', 'http://localhost');
      if (request.method === 'GET' && url.pathname === '/health') {
        sendJson(response, 200, { ok: true, service: 'intellect-sync', version: 1 });
        return;
      }
      if (request.method === 'POST' && url.pathname === '/v1/vaults') {
        const address = request.socket.remoteAddress ?? 'unknown';
        const cutoff = Date.now() - 60 * 60 * 1_000;
        const recent = (createsByAddress.get(address) ?? []).filter((time) => time > cutoff);
        if (recent.length >= 10) {
          sendJson(response, 429, { error: 'Vault creation rate limit reached.' });
          return;
        }
        createsByAddress.set(address, [...recent, Date.now()]);
        const vaultId = `vault-${randomUUID()}`;
        const accessToken = randomBytes(32).toString('base64url');
        await writeRecord(dataDirectory, {
          vaultId,
          tokenHash: tokenHash(accessToken),
          createdAt: new Date().toISOString(),
          revision: 0,
        });
        sendJson(response, 201, { vaultId, accessToken, revision: 0 });
        return;
      }

      const match = url.pathname.match(/^\/v1\/vaults\/(vault-[a-f0-9-]{20,60})$/i);
      if (!match?.[1]) {
        sendJson(response, 404, { error: 'Not found.' });
        return;
      }
      const vaultId = match[1];
      const record = await readRecord(dataDirectory, vaultId);
      const token = bearerToken(request);
      if (!record || !token || !safeEqualHex(record.tokenHash, tokenHash(token))) {
        sendJson(response, 404, { error: 'Vault not found.' });
        return;
      }

      if (request.method === 'GET') {
        if (!record.envelope) {
          sendEmpty(response, 204, { 'x-intellect-revision': String(record.revision) });
          return;
        }
        sendJson(response, 200, record.envelope);
        return;
      }

      if (request.method === 'PUT') {
        const value = await readJson(request, maximumBody);
        if (!validEnvelope(value, vaultId)) {
          sendJson(response, 400, { error: 'Invalid encrypted envelope.' });
          return;
        }
        const expectedHeader = request.headers['if-match'];
        const expected = expectedHeader === undefined ? value.revision : Number(expectedHeader);
        if (!Number.isInteger(expected) || expected !== record.revision) {
          sendJson(response, 409, { error: 'Revision conflict.', revision: record.revision });
          return;
        }
        const revision = record.revision + 1;
        const envelope = { ...value, revision };
        await writeRecord(dataDirectory, { ...record, revision, envelope });
        sendJson(response, 200, envelope);
        return;
      }

      if (request.method === 'DELETE') {
        await unlink(recordPath(dataDirectory, vaultId));
        sendEmpty(response, 204);
        return;
      }

      sendJson(response, 405, { error: 'Method not allowed.' });
    } catch (error) {
      if (error instanceof SyntaxError) {
        sendJson(response, 400, { error: 'Invalid JSON.' });
      } else if (error instanceof Error && error.message === 'BODY_TOO_LARGE') {
        sendJson(response, 413, { error: 'Payload is too large.' });
      } else {
        console.error('Intellect sync request failed:', error instanceof Error ? error.message : 'unknown error');
        sendJson(response, 500, { error: 'Internal server error.' });
      }
    }
  });
}

const launchedDirectly = process.argv[1]
  ? import.meta.url === pathToFileURL(process.argv[1]).href
  : false;

if (launchedDirectly) {
  const port = Number(process.env.INTELLECT_SYNC_PORT ?? 8787);
  const dataDirectory = process.env.INTELLECT_SYNC_DATA_DIR ?? './data';
  const allowedOrigins = (process.env.INTELLECT_SYNC_ALLOWED_ORIGINS ?? '*')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const server = createSyncServer({ dataDirectory, allowedOrigins });
  const host = process.env.INTELLECT_SYNC_HOST ?? '127.0.0.1';
  server.listen(port, host, () => {
    console.log(`Intellect sync listening on http://${host}:${port}`);
  });
}
