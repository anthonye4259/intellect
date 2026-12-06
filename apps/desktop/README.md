# Intellect for Mac

Intellect includes a native, Granola-style macOS AI productivity desk. Local relevance works immediately with no Node.js, Terminal command, account, API key, model runtime, or continuous screen recording. Optional page conversation connects to the user’s Gemini Free, OpenRouter Free, or local Ollama access.

## Use it

1. Download the latest Mac `.dmg` from the GitHub release and drag **Intellect** to Applications.
2. Open the app. Tagged releases are signed and notarized automatically; local builds may require Control-click → **Open** the first time.
3. Add one sentence about what matters to you.
4. Copy text in any application and press `⌘⇧I`.
5. Optional: choose **Enable Selected Text…** once. After macOS grants Accessibility access, select text in any accessible app and press `⌘⇧I`; Intellect outlines the exact selection briefly and analyzes only that user-invoked selection.
6. To ask questions, choose **Model settings** and connect Gemini Free, OpenRouter Free, or Ollama. Cloud keys are stored in macOS Keychain.
7. Install the Chrome companion, open both apps, and choose **Connect Mac desk** in the extension popup. The extension then sends the current extracted tab to this desk through a loopback-only connection on `127.0.0.1`; nothing is sent to an Intellect server.
8. In the extension’s **Next steps** inbox, choose **Apple Notes** on any note. The Mac companion asks for confirmation, then creates it in the default Apple Notes account.

The app analyzes clipboard text locally and shows up to three grounded personal connections. It may also return a quiet result when nothing appears relevant. Connected models add simple explanations, personalized impact, recent-turn context, suggested follow-ups, automatic sensitive-pattern redaction, and citations that are shown only when their quotes can be verified against the source.

## Privacy

- No continuous screen recording.
- Clipboard analysis needs no Accessibility permission. Direct selection analysis is optional and needs one macOS grant.
- Accessibility is queried only after the user invokes selection analysis; there is no continuous monitoring.
- No account or network request for local analysis. Model requests occur only after the user explicitly asks a question.
- Cloud API keys are stored in macOS Keychain, never embedded in the app, exported, or synced.
- The profile is stored in the app's local `UserDefaults` container.
- Clipboard text is analyzed in memory and is not retained.
- The Chrome bridge binds only to `127.0.0.1:42817`, accepts bounded extracted text, and cannot read the Mac or execute actions. Chrome approval is one-time and optional.
- Apple Notes writes are never automatic: they require a click in the extension, a local bridge connection, and a confirmation dialog in the Mac companion. macOS may also ask you to allow Intellect to control Notes.

## Build from source

The checked-in build script uses the macOS Command Line Tools and Swift/AppKit:

```sh
chmod +x apps/desktop/IntellectMac/build.sh
apps/desktop/IntellectMac/build.sh
```

Tagged releases produce a universal Intel/Apple Silicon build in GitHub Actions. When the repository's Apple signing secrets are configured, GitHub signs, notarizes, staples, and publishes both the DMG and ZIP automatically. Local builds remain ad-hoc signed.
