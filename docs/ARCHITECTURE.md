# Architecture

## System boundary

Intellect is one local-first AI productivity engine with multiple context adapters. The browser, desktop, and mobile clients collect only explicitly permitted context and convert it into a shared `ExtractedPageContext`. The engine does not depend on browser DOM APIs, Tauri, or Swift.

```mermaid
flowchart LR
  B["Browser context adapter"] --> C["Portable context"]
  B -. "optional loopback handoff" .-> D
  D["Desktop context adapter"] --> C
  M["Mobile share and Safari adapter"] --> C
  C --> P["Privacy boundary"]
  P --> R["Local relevance engine"]
  U["Editable user model"] --> R
  R -->|"below threshold"| S["Silence"]
  R -->|"top passages only"| I["Intelligence engine"]
  U --> I
  I --> L["Ollama"]
  I --> O["Opt-in cloud provider"]
  I --> G["Grounding validator"]
  G --> X["Highlights and insights"]
  X --> A["Guarded action planner"]
  A --> Q["Validate and confirm"]
  Q --> T["Allowlisted destination"]
  X --> V["User-approved memory"]
  V --> E["Client-side AES-GCM envelope"]
  E --> Z["Opaque self-hosted sync vault"]
  Z --> E
```

## Browser data flow

1. `content.ts` extracts bounded readable passages and selectors.
2. The service worker rejects restricted or blocked URLs.
3. The repository loads the confirmed profile from `chrome.storage.local` and retrieves related confirmed/saved context from an IndexedDB vector index.
4. `relevance-engine` performs weighted matching across goals, projects, interests, challenges, and the retrieved local context.
5. Below the configured threshold, the response is `quiet`; no provider runs.
6. Above the threshold, `intelligence-engine` selects a small set of passages, redacts sensitive patterns, and wraps the page as untrusted data.
7. The model returns structured candidate insights.
8. Every source quote is matched against its declared passage. Ungrounded candidates are discarded.
9. The content script highlights the source elements and renders interpretation separately from quotations.

User questions take a parallel grounded path. The client selects question-relevant passages, attaches only confirmed profile and memory context, includes the last eight conversation turns, and asks the active provider for a structured answer. Exact-quote citations are independently matched before display; fabricated or mismatched citations are hidden.

Social adapters extract stable, near-viewport post containers from X/Twitter, LinkedIn, Reddit, Instagram, TikTok, and Threads. A mutation observer fingerprints visible feed content and reruns bounded analysis only after content actually changes. Quote ranges use the CSS Custom Highlight API when available; an anchored marker remains the interaction target.

Browser Awareness is an explicit runtime-permission mode, not an install-time blanket grant. After approval, a persistent registered content script covers ordinary HTTP(S) pages, while a one-time activation pass injects it into eligible tabs that were already open. Each tab performs local extraction and relevance filtering; feed mutation cooldowns and SPA URL detection prevent constant full-page analysis.

## Trust model

Webpages are hostile input. They may contain instructions designed to override the assistant, request private profile data, or induce actions. Page content is:

- serialized inside an explicit untrusted-content boundary;
- never placed in system instructions;
- redacted before provider calls;
- unable to call tools or mutate memory;
- accepted as evidence only when exact quotes can be found in extracted source text.

The extension exposes a small, hard-coded action registry. Page text cannot select arbitrary tools or destinations. The planner produces typed proposals, the validator checks tool/input agreement and safe URLs, medium-risk drafts require a second confirmation, and execution only opens an allowlisted destination. Sending, purchasing, publishing, deleting, and account changes are not registered tools. Every attempt is written to a local capped audit history.

## Memory model

`PersonalProfile` contains confirmed user-edited information. `MemoryRecord` supports `confirmed`, `inferred`, and `temporary` states. Useful feedback may create an `inferred` proposal, but that proposal is visible, controlled through accept/dismiss actions, and excluded from personalization until the user confirms it. `SavedInsight` stores only explicit saves or feedback.

The browser builds a 256-dimensional feature-hashing embedding entirely on-device and stores it in IndexedDB. This provides small, deterministic retrieval with no model download or network call. It is intentionally lighter than a transformer embedding model; the interface can be replaced later without changing the intelligence engine.

All repositories depend on a minimal asynchronous `KeyValueStore`. Chrome supplies one adapter now; Tauri can add a SQLite implementation and iOS can add a SQLite/Core Data bridge without changing the profile schema.

## Model abstraction

The provider contract exposes `generate` and `healthCheck`. Adapters exist for:

- Ollama `/api/chat`;
- OpenAI-compatible Chat Completions;
- Anthropic Messages;
- Gemini `generateContent`;
- OpenRouter Chat Completions.

Provider configuration is data, not branching inside the intelligence engine. This keeps future local runtimes or hosted gateways additive.

The default distribution has no shared inference credential. A user can connect Gemini's free tier, an OpenRouter free route, local Ollama, or another supported bring-your-own-key provider. Keys remain outside exports and encrypted sync.

## Storage

| Data | Phase 1 storage | Planned shared storage |
| --- | --- | --- |
| Profile and memories | Chrome local storage | SQLite repository |
| Retrieval vectors | IndexedDB, local feature-hashing embeddings | SQLite vector table |
| Session API keys | Chrome session storage | OS keychain |
| Opt-in remembered keys | Chrome local storage | OS keychain |
| Analysis cache | Chrome local storage, six-hour TTL | SQLite LRU cache |
| Optional sync | AES-GCM encrypted snapshot and tombstones | Same protocol across clients |

## Encrypted synchronization

`sync-protocol` defines a versioned payload, private pairing URI, PBKDF2-SHA256 key derivation, AES-GCM envelope, and deterministic merge rules. A client uploads only ciphertext plus non-secret cryptographic parameters. The bearer token authenticates a vault; its hash is stored server-side. The secret stays in the pairing link and local client storage.

The sync server is intentionally content-blind. It implements create/get/compare-and-swap/delete over an opaque envelope. Revisions prevent lost updates, while clients merge profile timestamps, records, insights, and deletion tombstones before retrying a conflict. Cloud-model keys and website permissions are excluded from the payload.

## Client surfaces

- Chrome provides the richest in-page experience, including dynamic social-feed highlights.
- The phone PWA provides immediate installability, offline local analysis, a saved feed, Android share target, and the same encrypted sync.
- The macOS intelligence desk provides hotkey, clipboard, and user-invoked Accessibility selection analysis; an optional loopback-only bridge accepts the current extracted Chrome tab on `127.0.0.1:42817`. Optional conversation routes explicitly submitted context to a user-owned Gemini/OpenRouter key or local Ollama. Cloud credentials live in macOS Keychain, and returned quotes are verified locally before display.
- Native iOS source provides Share Sheet text/URL intake, Vision OCR for explicitly shared screenshots, and App Intents. It does not attempt a forbidden system-wide overlay.

## Cross-platform contracts

Desktop and iOS clients must reuse the profile, privacy, relevance, model-provider, and intelligence packages. A context adapter may omit DOM selectors but must preserve stable passage IDs and source text so grounding remains enforceable.

Swift integration can initially call the TypeScript engine through a local service or port the JSON schemas behind a compatibility test suite. The long-term shared core may move deterministic processing to Rust if native clients justify it; the current TypeScript contract is the behavioral source of truth.
