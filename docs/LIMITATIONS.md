# Limitations and honest platform boundaries

The source release is functional but has not received an independent security, privacy, or accessibility audit.

## Current distribution

The supported public product is the Chrome extension on macOS, Windows, and Linux. Phone, Safari, native Mac, and native iOS clients are not part of the current release, so this build does not claim system-wide overlays, iMessage access, screen reading outside Chrome, or app-store distribution on those platforms.

Chrome still limits access to protected pages such as `chrome://` URLs, the Chrome Web Store, extension pages, inaccessible embedded frames, canvas pixels, and DRM video. A future phone or native client would need to follow each platform's permission and sharing model rather than attempting an invisible system-wide monitor.

## Browser permissions

Manual mode uses `activeTab`, which grants temporary access only after the user invokes the extension. Passive modes request optional origins at runtime and dynamically register content scripts on granted matches. “All except blocked” still means granting all HTTP(S) origins to Chrome; Intellect’s block list and exclusions then constrain analysis. Revoking all optional origins also disconnects provider and sync-server origins until they are granted again.

Browser Awareness covers ordinary HTTP(S) tabs, including inactive loaded tabs, after one explicit Chrome permission approval. Chrome may suspend or discard inactive tabs; those tabs are analyzed after Chrome reloads them. Protected `chrome://` pages, the Chrome Web Store, extension pages, inaccessible embedded frames, canvas pixels, and DRM video remain unreadable.

The optional local quiet recap uses Chrome's `alarms` and `notifications` permissions. It reports counts of explicitly saved insights and open local notes/tasks; it does not include page titles, quotes, URLs, or model-generated text in the notification. Recaps are off by default and can be set to daily or weekly in Intelligence settings. The optional daily reading digest uses the same permissions to create a local source-backed note from pages Intellect actually analyzed during the prior day. It includes action points and relevance-based “you may have missed” suggestions, not claims about pages or apps Intellect could not read. Email is a reviewed Gmail draft; the extension does not silently send mail.

## Sync credentials and hosting

The server cannot decrypt data, but a pairing link contains both bearer token and decryption secret. Anyone who obtains it can read and overwrite the encrypted vault. Chrome stores it in session storage by default; background sync after restart requires explicit browser-local persistence.

The bundled server is not a turnkey public SaaS. Cross-device use needs an HTTPS deployment with a persistent volume, backups, and proxy-level abuse controls. The local `127.0.0.1` server is reachable only from the same computer.

The Chrome extension is the current supported sync client. A future client must implement the same encrypted protocol before it is advertised as interoperable.

## API keys

Chrome extensions cannot directly use the operating-system keychain. Cloud keys are session-only by default. “Remember this key” stores it in extension-local browser storage and is explicitly less secure than a system keychain. Keys are never synced.

Page conversation requires a configured model and user-owned API key. Provider limits, availability, model names, prices, and data-use terms can change. The extension never bundles a shared maintainer key.

## Agent actions

The agent release is deliberately bounded. It can open the original source, open a web search, save a local note or task, or prepare a Gmail/Google Calendar draft after explicit review. It cannot submit the draft, choose recipients, buy anything, publish content, delete data, change account settings, or follow instructions embedded in a webpage. Direct provider connectors and OAuth account mutations are not implemented.

The action history is local to each browser installation and is not included in encrypted sync. Popup blockers or unavailable Google services can prevent a destination from opening.

## Extraction and highlights

Social sites change their DOM frequently. Adapters use several known selectors and generic fallbacks, but a site redesign can temporarily reduce extraction quality. Virtualized feeds may remove a post after it scrolls away; markers are therefore scoped to near-viewport content. Instagram and TikTok often expose less text on the web than in their native apps.

CSS Custom Highlights support exact quote ranges when available. The fallback highlights the containing element. Protected browser pages, the Chrome Web Store, native PDF viewer internals, canvas apps, scanned PDFs, closed shadow roots, paywalls, and inaccessible content remain unavailable.

## Model and relevance quality

The zero-download local engine uses lexical relevance and feature-hashing retrieval. It is private, deterministic, and useful, but less semantically capable than a transformer model. Optional cloud providers can change model names, prices, and rate limits. Intellect falls back locally and rejects ungrounded model output.

Conversation citations are displayed only when the quoted text can be matched exactly to an extracted passage. A model may still summarize or interpret incorrectly, and pages may omit content behind paywalls, collapsed controls, inaccessible frames, images, or video.

Plausible effects are clearly labeled as personalized interpretation, not fact or professional advice. Users must verify the highlighted source before acting.

## Release validation

Automated tests cover extraction, relevance, privacy, grounding, providers, encryption, merge semantics, and the sync server. The production Chrome bundle and sync server compile locally. Phone and native client behavior are outside the current release validation surface.
