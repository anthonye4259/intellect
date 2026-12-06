# Chrome Web Store release

The production build is store-ready, but publication still requires the maintainer's Chrome Web Store account and legal disclosures.

## Release artifact

```bash
npm ci
npm run check
npm run package:chrome
shasum -a 256 apps/browser-extension/.output/*-chrome.zip
```

Upload the generated Chrome zip. Do not upload a private API key, `.env` file, or local signing material.

Version 0.4 starts in instant local mode. The store listing should lead with: **install, write one sentence about what matters to you, and see the few posts that affect you—no account, key, Terminal command, or model download.** Optional model providers belong in secondary feature copy, not in installation instructions.

## Permission disclosure

- `storage`: stores the confirmed profile, settings, saved insights, optional quiet-memory notes in the local Next steps inbox, reviewable proposals, feedback, cache, usage counters, and optional encrypted-sync configuration locally. Quiet-memory notes are off by default and never become confirmed profile context automatically.
- `contextMenus`: offers “Simplify with Intellect” for user-selected text. Intellect underlines the exact selected passage and returns a plain-English explanation plus only the key terms that need defining. In automatic Assist or Focus mode, it can also detect one high-confidence jargon-heavy passage locally and show a small summary when a user-connected model is available.
- `activeTab`: gives temporary access only after the user invokes the extension.
- `scripting`: injects the assistant into the active tab or user-approved passive sites.
- Optional `alarms` and `notifications`: schedule the user-enabled quiet recap or daily reading digest and notify the user when a local digest is ready. These permissions are requested only when the user turns on one of those settings.
- Optional site access: requested at runtime for the exact allow-list, “all sites” passive mode, the chosen model-provider origin, or the user-entered sync-server origin.

Incognito access is disabled. Manual mode does not request persistent access to ordinary webpages.

## Store materials still owned by the publisher

1. Supply support and privacy-policy URLs under the publisher's domain.
2. Capture current screenshots at 1280×800 or 640×400 after loading the production build.
3. Complete the data-use questionnaire consistently with `SECURITY.md` and the permission disclosure above.
4. Upload and submit through the publisher account.
5. Record the store item ID in the release notes and documentation.

The repository's tagged-release workflow packages the same verified source and publishes a checksum alongside the zip.
