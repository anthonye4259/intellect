# Roadmap

## Shipped in source — v0.9

- [x] Local-first Chrome extension with one-sentence onboarding and guided user-owned API-key setup.
- [x] Exact source grounding, quiet results, impact summaries, saved intelligence, and explicit memory proposals.
- [x] Live X/Twitter, LinkedIn, Reddit, Instagram, TikTok, and Threads web adapters.
- [x] Dynamic infinite-feed refresh with bounded Quiet, Assist, and Focus modes.
- [x] Manual/allow-list/allow-all site policies, redaction, caching, usage caps, and runtime permissions.
- [x] OpenAI-compatible, Anthropic, Gemini, and OpenRouter adapters.
- [x] End-to-end encrypted pairing, sync, conflict merge, tombstones, disconnect, and remote deletion.
- [x] Self-hostable sync server with Docker packaging and opaque authenticated storage.
- [x] Guarded action engine with deterministic plans, allowlisted tools, review checkpoints, and local audit history.
- [x] Browser actions for opening sources, researching topics, and preparing email/calendar drafts without silently submitting them.
- [x] One-time Chrome Browser Awareness setup with all-tab registration, activation of existing tabs, SPA navigation detection, pause/resume, exclusions, and permission-revocation handling.
- [x] Grounded conversation with the current page, personalized plain-language explanations, verified citations, follow-up prompts, and recent-turn context.
- [x] Guided bring-your-own-key model setup for OpenAI, Anthropic, Gemini, and OpenRouter.
- [x] Local next-steps inbox: turn an insight into a note or task, mark tasks done, and keep the workspace in encrypted browser sync.
- [x] Optional daily reading digest: summarize recently analyzed content into a local note with action points, relevance-based “you may have missed” items, and source links; email remains a reviewed Gmail draft.
- [x] GitHub CI for TypeScript, browser packaging, sync-server compilation, and tagged releases.

The current public distribution is the Chrome extension. Phone, Safari, native Mac, and native iOS surfaces are deliberately deferred until the Chrome reading experience is validated.

## Publisher and infrastructure work

- [ ] Publish the Chrome extension from the maintainer’s Chrome Web Store account.
- [ ] Publish a future phone companion after the Chrome experience is validated.
- [ ] Deploy the encrypted sync container behind HTTPS with persistent storage, or document the chosen third-party host.
- [ ] Add privacy-policy and support URLs to store listings.
- [ ] Complete independent security, accessibility, and privacy review.

## Next engineering priorities

- [ ] Add signed OAuth connectors one at a time, with granular scopes, previews, revocation, and per-tool evaluation before any direct account mutation is considered.
- [x] Add a user-controlled daily/weekly Quiet recap with local notifications.
- [ ] Add optional Gmail OAuth for an explicitly enabled automatic digest send; the current build only opens a reviewed draft.
- [ ] Add richer clustering across repeated saved signals without silently confirming memory.
- [ ] Add Safari, Edge, and Firefox packaging after Chrome v1 is stable.
- [ ] Add credentialed provider compatibility checks in private release CI.

## Success measures

- Different profiles rank meaningfully different passages from the same source.
- Most visited content stays quiet; inline markers remain rare and intentional.
- Every displayed claim is connected to exact source text.
- Users can distinguish why something was noticed from how it may affect them.
- Users can inspect, export, disconnect, and delete every stored personal datum.
- Sync conflicts never silently lose a device’s saved intelligence.
- A future phone companion should feel faster than screenshotting into a generic chatbot.
