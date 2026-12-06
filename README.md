# Intellect

Intellect is an open-source, local-first AI reading and information notetaker for Chrome on a laptop. It learns an editable description of what matters to a person, notices the few source-backed details that connect to it, and explains both **why it noticed something** and **how it could affect them**—then helps keep the next step in view.

The current Chrome build (0.9.18) focuses on a simple Chrome-first workflow: relevant pages can show one small anchored signal while quiet pages stay empty, and high-confidence signals can land in the local **Next steps** inbox with a summary, why it matters, possible help or risk, an action point when one is supported, and the exact source. In automatic Assist or Focus mode, Intellect locally detects one high-confidence jargon-heavy passage and, when a model is connected, places a small plain-English summary beside its source. You can also select any technical passage yourself; Intellect defines the key terms and keeps the exact source passage underlined while you read. When a page explicitly names a person who is relevant to your profile, Intellect can suggest whether to message, connect, or follow, subtly underlines the exact evidence passage in the page, carries verified identity from article authors and LinkedIn/X/social profile headings, opens a verified profile link, copies a reviewable note, or saves the recommendation locally. It never infers identity from a face or sends outreach. Notes can be edited, copied in bulk, emailed as a reviewed Gmail digest, or kept entirely local.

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
- Natural-language onboarding, editable confirmed profile, saved insights, quiet memory notes in the **Next steps** inbox, reviewable memory proposals, export, and complete deletion. Quiet memory is on by default after automatic awareness is approved, writes only high-confidence source-backed notes, and never becomes confirmed profile context without approval.
- Optional daily reading digest that turns recently analyzed pages into one local note with what stood out, action points, relevance-based “you may have missed” suggestions, and source links. Email remains a reviewed Gmail draft; nothing is sent silently.
- Keyless local action planning with allowlisted tools for source opening, web research, email drafts, and calendar drafts.
- A review checkpoint before account drafts, plus a visible local action history. Sending, purchasing, publishing, deleting, and account changes are not exposed as tools.

### Laptop

- Chrome extension works on macOS, Windows, and Linux with the same local-first behavior.

The current release is intentionally Chrome-only. Phone, Safari, native desktop, Edge, and Firefox builds are future work; they are not part of the install or support path below.

### Privacy and continuity

- End-to-end encrypted, opt-in sync for backing up and moving extension memory between Chrome profiles.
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

After automatic awareness is enabled, Intellect quietly writes high-confidence relevant pages as physical, source-backed notes in **Next steps**. You can pause **Quiet memory** in Privacy at any time. Chat, email, and other conversation domains are excluded from automatic memory capture by default.

To decode a technical passage, select it on any ordinary web page and choose **Simplify with Intellect** from the small selection chip or the browser context menu. The selected source is underlined on the page while Intellect shows a plain-English explanation and definitions for only the terms that need them.

For a copy-paste checklist, see [Install Intellect on a laptop](docs/INSTALL_LAPTOP.md).

If you do not want to install an extension, use the [no-extension bookmarklet](docs/NO_EXTENSION.md) for one-click manual page analysis. Automatic tab awareness and in-page highlights require the extension because Chrome does not let a normal website inspect or draw over other tabs.

### Phone and other browsers

There is no phone, Safari, Edge, Firefox, or native Mac installer in the current distribution. Keeping one Chrome build is deliberate: it makes the first-run experience, permissions, and support path simple while the core reading layer is validated.

## Attention modes

| Mode | Behavior |
| --- | --- |
| Quiet recap | No inline markers; results stay in the panel or saved recap |
| Assist | At most two subtle, high-value markers |
| Focus | Up to four markers for active research or decision work |

Automatic analysis begins only after the user chooses **Enable automatic awareness** and approves Chrome’s website-access prompt. Intellect then registers its content script for ordinary HTTP(S) tabs, activates eligible tabs that are already open, and handles future page loads and single-page-app navigation. Manual use remains available with temporary `activeTab` access. Blocked hosts always win, and Chrome internal pages remain inaccessible.

## Free and paid models

Local relevance and source highlights run immediately without a key. Chat, jargon explanations, and deeper summaries require each user to connect a model; the maintainer does not carry a shared inference bill:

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

Then open **Settings → Sync**, create a private vault, and copy the pairing link to another Chrome profile. Cross-device use requires an HTTPS deployment or private network address. See [docs/SYNC_SERVER.md](docs/SYNC_SERVER.md).

## Architecture

```text
apps/browser-extension       Chrome UI, live feed adapters, exact highlights, memory and sync client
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
npm run check             # types, tests, Chrome extension, sync server, manifest
npm run dev               # Chrome extension development
npm run package:chrome    # Chrome release zip
```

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

The supported surface today is Chrome on a laptop. Chrome grants the extension a clear, user-approved path to read ordinary web tabs and place exact, source-backed highlights in the page. Phone and native-app overlays are intentionally out of scope for this release; they will require separate platform-specific work and permissions.

## Contributing and license

Read [CONTRIBUTING.md](CONTRIBUTING.md). Intellect is licensed under Apache License 2.0; see [LICENSE](LICENSE).
