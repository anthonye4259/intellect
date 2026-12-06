# Intellect

Intellect is an open-source, local-first AI productivity assistant for the web, laptop, and phone. It learns an editable description of what matters to a person, notices the few source-backed details that connect to it, and explains both **why it noticed something** and **how it could affect them**—then helps keep the next step in view.

The current Chrome build (0.9.11) focuses on a simple Chrome-first workflow: relevant pages can show one small anchored signal while quiet pages stay empty, and high-confidence signals can land in the local **Next steps** inbox with a summary, why it matters, possible help or risk, and the exact source. In automatic Assist or Focus mode, Intellect locally detects one high-confidence jargon-heavy passage and, when a model is connected, places a small plain-English summary beside its source. You can also select any technical passage yourself; Intellect defines the key terms and keeps the exact source passage underlined while you read. Notes can be edited, copied in bulk, emailed as a reviewed Gmail digest, or kept entirely local.

> Understand the individual, not just the content—and protect their attention when nothing matters.

Intellect is intentionally persona-neutral: it is for startup professionals, founders, chiefs of staff, GTM teams, researchers, and students—not a GTM-only tool.

## What is working

### Web and social feeds

- Exact quote-level highlights and small anchored markers on X/Twitter, LinkedIn, Reddit, Instagram web, TikTok web, and Threads web.
- Dynamic-feed reanalysis as new posts enter an infinite scroll, with cooldown and fingerprint checks to avoid churn.
- One-time **Enable automatic awareness** setup that requests normal Chrome all-site access, activates existing tabs, and analyzes future pages and single-page-app navigations automatically.
- Keyboard shortcuts for the core loop: `⌘⇧I` / `Alt+Shift+I` opens the panel and `⌘⇧A` / `Alt+Shift+A` analyzes the current tab.
- Article, job, research, company, document, PDF text layer, and generic-page extraction.
- Separate impact cards for evidence, personal connection, plausible effect, affected areas, urgency, confidence, and suggested next step.
- A page-aware conversation in the overlay: ask anything about the current tab, get a plain-language answer, see why it matters to you, and inspect verified exact-quote citations.
- One-click setup choices for Gemini's free tier, OpenRouter free routes, or fully local Ollama. Every user supplies their own access, so the open-source project does not carry a shared model bill.
- Quiet, Assist, and Focus attention modes; Quiet leaves the page clean and keeps a recap only.
- Deterministic local relevance before any optional model call, including a valid “nothing needs you here” result.
- Natural-language onboarding, editable confirmed profile, saved insights, optional quiet memory notes in the **Next steps** inbox, reviewable memory proposals, export, and complete deletion. An automatic note includes a summary, why it matters, possible help or risk, and its source passage. Quiet notes stay local and never become confirmed profile context without approval.
- Optional daily reading digest that turns recently analyzed pages into one local note with what stood out, action points, relevance-based “you may have missed” suggestions, and source links. Email remains a reviewed Gmail draft; nothing is sent silently.
- Keyless local action planning with allowlisted tools for source opening, web research, email drafts, and calendar drafts.
- A review checkpoint before account drafts, plus a visible local action history. Sending, purchasing, publishing, deleting, and account changes are not exposed as tools.

### Laptop

- Chrome extension works on macOS, Windows, and Linux with the same local-first behavior.
- The same verified source packages for Edge and Firefox; see [cross-browser laptop builds](docs/CROSS_BROWSER.md).
- Native universal Intel/Apple Silicon macOS 12+ intelligence desk with `⌘⇧I`, clipboard/selection analysis, simple conversation, verified quotes, recent-turn context, and no required account or model.
- Optional loopback-only Mac–Chrome bridge. The extension can hand the current extracted tab to the open Mac desk over `127.0.0.1`; no page content is sent to a hosted Intellect service.
- User-owned Gemini Free, OpenRouter Free, and Ollama connections; cloud credentials live in macOS Keychain and the project carries no shared inference key.
- Optional one-time macOS Accessibility permission enables user-invoked selected-text analysis from other apps; it never continuously watches the screen.
- A temporary visual outline shows which selected text was read, then disappears.

### Phone

- Installable responsive PWA with offline shell, local profile, local analysis, saved signal feed, and encrypted sync.
- Android Web Share Target support for text, titles, and URLs.
- iPhone home-screen installation through Safari with paste/share-in workflows and no App Store dependency.
- Native SwiftUI source for iOS 17+ with a Share Sheet for text and URLs, on-device Vision OCR for explicitly shared screenshots, and Shortcuts/Siri/Spotlight App Intents.

### Privacy and continuity

- End-to-end encrypted, opt-in sync across extension and phone web clients.
- AES-GCM encryption in the client; the server stores only an opaque ciphertext envelope and never receives the decryption secret.
- Conflict-safe revisions, local/remote merge, delete tombstones, private pairing links, disconnect, and permanent remote-vault deletion.
- Self-hostable Node server and Docker image; no account, telemetry, advertising, or hosted dependency.
- Ollama, OpenAI-compatible APIs, Anthropic, Gemini, and OpenRouter are optional upgrades. The free local path is the default.

## Fastest way to use it

### Chrome on a laptop

Until the Chrome Web Store listing is published:

Start with the [guided Chrome install page](https://anthonye4259.github.io/intellect/install.html), or follow these steps:

1. Download and unzip the `*-chrome.zip` asset from the latest GitHub release.
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the unzipped folder.
3. Pin Intellect, enter one sentence about what matters to you, choose **Save & enable awareness**, and approve Chrome’s one-time website-access prompt.

No Terminal, account, model download, or API key is needed. Store publication will reduce this to one click.

Quiet memory is optional. After automatic awareness is enabled, open Privacy in the extension settings and turn on **Quiet memory** if you want high-confidence relevant pages written as physical, source-backed notes in **Next steps**. Chat, email, and other conversation domains are excluded from automatic memory capture by default.

To decode a technical passage, select it on any ordinary web page and choose **Simplify with Intellect** from the small selection chip or the browser context menu. The selected source is underlined on the page while Intellect shows a plain-English explanation and definitions for only the terms that need them.

For a copy-paste checklist, see [Install Intellect on a laptop](docs/INSTALL_LAPTOP.md).

If you do not want to install an extension, use the [no-extension bookmarklet](docs/NO_EXTENSION.md) for one-click manual page analysis. Automatic tab awareness and in-page highlights require the extension because Chrome does not let a normal website inspect or draw over other tabs.

### macOS companion

The Chrome Web Store distribution does not require this companion. It remains open-source for contributors who want a native menu-bar build, but Chrome users can ignore this section.

1. Open the latest `Intellect-*-macOS.dmg` from the GitHub release.
2. Drag **Intellect** to Applications. Tagged releases are signed and notarized; local builds may require Control-click → **Open** the first time.
3. Add one sentence about what matters to you.
4. Copy text anywhere and press `⌘⇧I`.
5. Optionally choose **Enable Selected Text…** once to analyze the current selection without copying.
6. Choose **Model settings** only if you want conversation; connect Gemini Free, OpenRouter Free, or Ollama. The Chrome companion remains the browser eyes for automatic tab highlights.

With both the Mac app and extension open, choose **Connect Mac desk** in the extension popup once. Intellect then shares the current extracted tab with the Mac desk locally; the extension remains fully usable if the Mac app is closed.

### Phone without an app store

Open **[Intellect for phone](https://anthonye4259.github.io/intellect/)**. The repository publishes this installable web app to GitHub Pages on every `main` build.

- iPhone: Safari → Share → **Add to Home Screen**.
- Android: Chrome → **Install app**. Installed Chromium browsers can also expose Intellect in the system Share menu.

The native iPhone Share Sheet is source-ready but still requires Xcode and Apple signing to install, even when it is sideloaded rather than distributed through the App Store. See [apps/ios/README.md](apps/ios/README.md).

## Attention modes

| Mode | Behavior |
| --- | --- |
| Quiet recap | No inline markers; results stay in the panel or saved recap |
| Assist | At most two subtle, high-value markers |
| Focus | Up to four markers for active research or decision work |

Automatic analysis begins only after the user chooses **Enable automatic awareness** and approves Chrome’s website-access prompt. Intellect then registers its content script for ordinary HTTP(S) tabs, activates eligible tabs that are already open, and handles future page loads and single-page-app navigation. Manual use remains available with temporary `activeTab` access. Blocked hosts always win, and Chrome internal pages remain inaccessible.

## Free and paid models

No model is required for highlights, relevance, summaries, and guarded action plans. The deterministic local engine is always free and runs immediately. Page conversation needs a language model, but the maintainer does not need to fund it:

- Ollama is free and local, but requires a separate model download and enough disk/RAM.
- Gemini has a user-owned free tier, subject to Google's current limits and data-use terms.
- OpenRouter exposes user-owned free routes, subject to provider availability and rate limits.
- OpenAI and Anthropic remain optional bring-your-own-key choices.

Cloud keys default to browser-session storage and are excluded from sync, exports, logs, prompts, and ordinary settings. Remembering a key is an explicit opt-in.

## Encrypted sync

Run the bundled server locally:

```sh
docker compose up -d --build
```

Then open **Settings → Sync**, create a private vault, and copy the pairing link to the other device. A phone cannot reach a laptop’s `127.0.0.1`; cross-device use requires an HTTPS deployment or private network address. See [docs/SYNC_SERVER.md](docs/SYNC_SERVER.md).

## Architecture

```text
apps/browser-extension       Chrome UI, live feed adapters, exact highlights, memory and sync client
apps/mobile-web              Installable offline phone PWA and Android share target
apps/desktop                 Native macOS menu-bar, selected-text companion, and loopback browser bridge
apps/ios                     SwiftUI app, Share Extension, Vision OCR, and App Intents source
apps/sync-server             Self-hosted opaque encrypted-vault service
packages/context-extraction  DOM and social-feed context adapters
packages/action-engine       Allowlisted planning, validation, approval, destinations, and audit records
packages/relevance-engine    Fast model-free personalization and silence decision
packages/intelligence-engine Grounded insights and impact orchestration
packages/personal-memory     User-owned profile, memory proposals, export and deletion
packages/model-providers     Optional local/cloud model adapters
packages/privacy             URL policy, redaction and prompt-injection boundary
packages/sync-protocol       Client encryption, pairing and conflict-safe merge
packages/shared-ui           Reusable React primitives
tests                        Cross-package behavior, safety and server integration
```

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/AGENT_ACTIONS.md](docs/AGENT_ACTIONS.md), [docs/ROADMAP.md](docs/ROADMAP.md), and [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Development

```sh
npm ci
npm run check             # types, tests, extension, PWA, sync server, manifest
npm run dev               # Chrome extension development
npm run package:chrome    # Chrome release zip

apps/desktop/IntellectMac/build.sh
```

The iOS build uses XcodeGen and full Xcode. Its checked source can still be syntax-checked with Command Line Tools; GitHub CI generates and compiles the actual iOS project on a macOS runner.

## Trust boundaries

- Webpages and shared content are untrusted data, never system instruction.
- Model insights without an exact source quote are discarded.
- Intellect opens only allowlisted sources, searches, and reviewable drafts after an explicit click. It cannot send, purchase, publish, delete, change accounts, or execute webpage instructions.
- Saving and feedback require a direct user action.
- Incognito access is disabled.
- Blocked hosts are rejected before analysis.
- Sensitive patterns are redacted before optional provider calls.
- Every stored personal datum is inspectable, exportable, and deletable.

See [SECURITY.md](SECURITY.md) before reporting a vulnerability.

## Platform boundary

iOS does not allow an ordinary third-party app to continuously read or draw over X, Instagram, iMessage, or other native apps. Intellect therefore uses the surfaces Apple actually permits: Share Sheet, screenshots selected by the user, App Intents, and a Safari Web Extension container. The Chrome extension provides the richest automatic overlay on laptop web feeds; the phone experience is intentionally quieter and user-invoked.

## Contributing and license

Read [CONTRIBUTING.md](CONTRIBUTING.md). Intellect is licensed under Apache License 2.0; see [LICENSE](LICENSE).
