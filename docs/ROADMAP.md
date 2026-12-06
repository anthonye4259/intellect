# Roadmap

## Shipped in source — v0.9

- [x] Local-first Chrome extension with one-sentence onboarding and no required model.
- [x] Exact source grounding, quiet results, impact summaries, saved intelligence, and explicit memory proposals.
- [x] Live X/Twitter, LinkedIn, Reddit, Instagram, TikTok, and Threads web adapters.
- [x] Dynamic infinite-feed refresh with bounded Quiet, Assist, and Focus modes.
- [x] Manual/allow-list/allow-all site policies, redaction, caching, usage caps, and runtime permissions.
- [x] Optional Ollama, OpenAI-compatible, Anthropic, Gemini, and OpenRouter adapters.
- [x] End-to-end encrypted pairing, sync, conflict merge, tombstones, disconnect, and remote deletion.
- [x] Self-hostable sync server with Docker packaging and opaque authenticated storage.
- [x] Installable offline phone PWA with Android Share Target, saved feed, and sync.
- [x] Native universal Intel/Apple Silicon macOS menu-bar app with clipboard and user-invoked selected-text analysis.
- [x] Native iOS source with SwiftUI, Share Extension, screenshot OCR, App Intents, and tests.
- [x] Keyless guarded action engine with deterministic plans, allowlisted tools, review checkpoints, and local audit history.
- [x] Browser and phone actions for opening sources, researching topics, and preparing email/calendar drafts without silently submitting them.
- [x] One-time Chrome Browser Awareness setup with all-tab registration, activation of existing tabs, SPA navigation detection, pause/resume, exclusions, and permission-revocation handling.
- [x] Grounded conversation with the current page, personalized plain-language explanations, verified citations, follow-up prompts, and recent-turn context.
- [x] Guided no-owner-cost model setup for Gemini Free, OpenRouter Free, and local Ollama using user-owned credentials.
- [x] Granola-style native Mac intelligence desk with local clipboard/selection analysis and explicit source conversation.
- [x] Mac Keychain storage for user-owned Gemini/OpenRouter keys, local Ollama routing, source redaction, citation verification, and browser-companion handoff.
- [x] Loopback-only Mac–Chrome bridge that sends the current extracted tab to the native Mac desk with one local permission approval.
- [x] Local next-steps inbox: turn an insight into a note or task, mark tasks done, and keep the workspace in encrypted browser sync.
- [x] Optional daily reading digest: summarize recently analyzed content into a local note with action points, relevance-based “you may have missed” items, and source links; email remains a reviewed Gmail draft.
- [x] GitHub CI for TypeScript, macOS compilation, iOS project compilation, Pages, and tagged releases.

## Publisher and infrastructure work

- [ ] Publish the Chrome extension from the maintainer’s Chrome Web Store account.
- [x] Publish the phone PWA at `https://anthonye4259.github.io/intellect/` with GitHub Pages.
- [ ] Deploy the encrypted sync container behind HTTPS with persistent storage, or document the chosen third-party host.
- [ ] Configure Apple bundle/App Group identifiers and a signing team for native iPhone sideload/TestFlight builds.
- [ ] Notarize the universal Intel/Apple Silicon Mac build with an Apple Developer identity.
- [ ] Add privacy-policy and support URLs to store listings.
- [ ] Complete independent security, accessibility, and privacy review.

## Next engineering priorities

- [ ] Add signed OAuth connectors one at a time, with granular scopes, previews, revocation, and per-tool evaluation before any direct account mutation is considered.
- [ ] Reuse the browser extension as a packaged Safari Web Extension after signed iOS/macOS containers are available.
- [ ] Add encrypted sync to the native Mac and native iOS clients; the Mac–Chrome bridge is local context handoff, while browser and PWA sync remain the current interoperable memory pair.
- [x] Add a user-controlled daily/weekly Quiet recap with local notifications.
- [ ] Add optional Gmail OAuth for an explicitly enabled automatic digest send; the current build only opens a reviewed draft.
- [ ] Add richer clustering across repeated saved signals without silently confirming memory.
- [x] Add Edge and Firefox release packaging.
- [ ] Add Android native share/OCR client only if the PWA share flow proves insufficient.
- [ ] Add credentialed provider compatibility checks in private release CI.

## Success measures

- Different profiles rank meaningfully different passages from the same source.
- Most visited content stays quiet; inline markers remain rare and intentional.
- Every displayed claim is connected to exact source text.
- Users can distinguish why something was noticed from how it may affect them.
- Users can inspect, export, disconnect, and delete every stored personal datum.
- Sync conflicts never silently lose a device’s saved intelligence.
- Phone use feels faster than screenshotting into a generic chatbot.
