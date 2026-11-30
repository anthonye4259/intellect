# Encrypted sync server

Intellect sync is zero-knowledge by design. Clients encrypt the complete memory snapshot with AES-GCM before upload. The server receives only:

- an opaque vault ID;
- a salted hash of the bearer token;
- the ciphertext envelope, salt, IV, schema version, and revision;
- creation and revision metadata.

The decryption secret is carried only in an `intellect://pair` link. The server never receives that link or its secret. Anyone who has a pairing link can read and change the vault, so handle it like a password.

## Run locally

```sh
npm ci
npm run build --workspace @intellect/sync-server
INTELLECT_SYNC_DATA_DIR="$PWD/.local/intellect-sync" npm run start --workspace @intellect/sync-server
```

The default address is `http://127.0.0.1:8787`. This is useful for browsers on the same computer, but a phone cannot reach a laptop loopback address.

## Run with Docker

```sh
docker compose up -d --build
curl http://127.0.0.1:8787/health
```

The compose file binds only to local loopback. For multiple devices, put the container behind an HTTPS reverse proxy or deploy it to a private server with a persistent volume. Do not expose a raw HTTP endpoint to the internet.

Required production properties:

- HTTPS with a valid certificate;
- a persistent volume mounted at `/data`;
- backups of the encrypted data directory;
- request and bandwidth limits at the proxy;
- `INTELLECT_SYNC_ALLOWED_ORIGINS` restricted to the published PWA and extension origins when practical;
- health checks against `/health`.

Environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `INTELLECT_SYNC_HOST` | `127.0.0.1` | Bind address; Docker sets `0.0.0.0` |
| `INTELLECT_SYNC_PORT` | `8787` | HTTP port |
| `INTELLECT_SYNC_DATA_DIR` | `./data` | Persistent vault directory |
| `INTELLECT_SYNC_ALLOWED_ORIGINS` | `*` | Comma-separated CORS origins |

## API

- `GET /health` — service health.
- `POST /v1/vaults` — create a vault and one bearer token; rate-limited per source address.
- `GET /v1/vaults/:id` — retrieve the current opaque encrypted envelope.
- `PUT /v1/vaults/:id` — compare-and-swap an envelope with `If-Match` revision.
- `DELETE /v1/vaults/:id` — permanently delete the remote vault.

Authentication failures return 404 to avoid confirming whether a vault exists. Writes are atomic and revision conflicts must be merged by the client.
