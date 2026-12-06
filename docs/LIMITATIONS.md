# Limitations and honest platform boundaries

The source release is functional but has not received an independent security, privacy, or accessibility audit.

## Phone overlays and native apps

iOS does not let a normal third-party app continuously inspect or draw above X, Instagram, iMessage, or other native apps. Intellect does not claim otherwise. On iPhone it uses a PWA, native Share Sheet, explicitly selected screenshots, App Intents, and eventually a packaged Safari Web Extension. A system-wide invisible monitoring layer would violate the platform security model and user expectations.

Android’s PWA Share Target is supported by installed Chromium-based browsers; iOS home-screen web apps do not expose the same reliable system share-target behavior. iPhone users can paste into the PWA immediately, while the native Share Extension requires a signed container app.

## Apple tooling and distribution

Full Xcode is required to compile, sign, simulate, or install the native iPhone targets because Command Line Tools do not contain the iOS SDK. Sideloading still requires Apple code signing; a free personal team may require periodic reinstalling. TestFlight, App Store distribution, stable entitlements, and notarization require publisher-owned Apple credentials.

The tagged Mac artifact is universal for Intel and Apple Silicon on macOS 12+. Tagged releases are signed and notarized by GitHub Actions when the repository's Apple signing secrets are configured; local builds are ad-hoc signed. Accessibility selection access is optional and must be granted once in System Preferences. Some apps do not expose selected text or bounds through Accessibility, in which case clipboard analysis remains the fallback.

## Browser permissions

Manual mode uses `activeTab`, which grants temporary access only after the user invokes the extension. Passive modes request optional origins at runtime and dynamically register content scripts on granted matches. “All except blocked” still means granting all HTTP(S) origins to Chrome; Intellect’s block list and exclusions then constrain analysis. Revoking all optional origins also disconnects provider and sync-server origins until they are granted again.

Browser Awareness covers ordinary HTTP(S) tabs, including inactive loaded tabs, after one explicit Chrome permission approval. Chrome may suspend or discard inactive tabs; those tabs are analyzed after Chrome reloads them. Protected `chrome://` pages, the Chrome Web Store, extension pages, inaccessible embedded frames, canvas pixels, and DRM video remain unreadable.

The optional local quiet recap uses Chrome's `alarms` and `notifications` permissions. It reports counts of explicitly saved insights and open local notes/tasks; it does not include page titles, quotes, URLs, or model-generated text in the notification. Recaps are off by default and can be set to daily or weekly in Intelligence settings. The optional daily reading digest uses the same permissions to create a local source-backed note from pages Intellect actually analyzed during the prior day. It includes action points and relevance-based “you may have missed” suggestions, not claims about pages or apps Intellect could not read. Email is a reviewed Gmail draft; the extension does not silently send mail.

## Sync credentials and hosting

The server cannot decrypt data, but a pairing link contains both bearer token and decryption secret. Anyone who obtains it can read and overwrite the encrypted vault. Chrome stores it in session storage by default; background sync after restart requires explicit browser-local persistence. The phone PWA necessarily stores its pairing credentials inside that web app’s local browser storage.

The bundled server is not a turnkey public SaaS. Cross-device use needs an HTTPS deployment with a persistent volume, backups, and proxy-level abuse controls. The local `127.0.0.1` server is reachable only from the same computer.

Native Mac and native iOS clients do not yet implement the shared encrypted protocol. Extension and phone PWA are the current interoperable sync clients.

## API keys

Chrome extensions cannot directly use the operating-system keychain. Cloud keys are session-only by default. “Remember this key” stores it in extension-local browser storage and is explicitly less secure than a system keychain. Keys are never synced. The Mac client stores explicitly supplied cloud keys in macOS Keychain; the native iPhone client still exposes only free deterministic local analysis.

The Mac app discusses text the user pastes, copies, explicitly selects, or sends from the Chrome companion. The optional bridge binds only to `127.0.0.1:42817`, accepts bounded extracted-text JSON, and has no route for executing actions or reading the Mac. Both apps must be running, and Chrome must grant the one-time local bridge permission. The browser extension remains responsible for continuous tab extraction and in-page overlays; the Mac app receives extracted text, not page pixels or protected browser content.

Page conversation requires a configured model. Gemini and OpenRouter offer user-owned free access, but their limits, availability, and data-use terms can change; Ollama avoids a cloud provider but requires a local download and adequate hardware. The extension never bundles a shared maintainer key.

## Agent actions

The keyless agent release is deliberately bounded. It can open the original source, open a web search, save a local note or task, or prepare a Gmail/Google Calendar draft after explicit review. It cannot submit the draft, choose recipients, buy anything, publish content, delete data, change account settings, or follow instructions embedded in a webpage. Direct provider connectors and OAuth account mutations are not implemented.

The action history is local to each browser/PWA installation and is not included in encrypted sync. Popup blockers, unavailable Google services, and mobile browser handoff behavior can prevent a destination from opening.

## Extraction and highlights

Social sites change their DOM frequently. Adapters use several known selectors and generic fallbacks, but a site redesign can temporarily reduce extraction quality. Virtualized feeds may remove a post after it scrolls away; markers are therefore scoped to near-viewport content. Instagram and TikTok often expose less text on the web than in their native apps.

CSS Custom Highlights support exact quote ranges when available. The fallback highlights the containing element. Protected browser pages, the Chrome Web Store, native PDF viewer internals, canvas apps, scanned PDFs, closed shadow roots, paywalls, and inaccessible content remain unavailable.

## Model and relevance quality

The zero-download local engine uses lexical relevance and feature-hashing retrieval. It is private, deterministic, and useful, but less semantically capable than a transformer model. Small Ollama models can be slow or return malformed JSON. Optional cloud providers can change model names, prices, free tiers, and rate limits. Intellect falls back locally and rejects ungrounded model output.

Conversation citations are displayed only when the quoted text can be matched exactly to an extracted passage. A model may still summarize or interpret incorrectly, and pages may omit content behind paywalls, collapsed controls, inaccessible frames, images, or video.

Plausible effects are clearly labeled as personalized interpretation, not fact or professional advice. Users must verify the highlighted source before acting.

## Release validation

Automated tests cover extraction, relevance, privacy, grounding, providers, encryption, merge semantics, and the sync server. The production browser and PWA bundles compile locally. Swift sources parse and the native Mac app compiles on the current machine. The iOS workflow must run on GitHub’s Xcode-equipped macOS runner after publication; device behavior, Share Sheet presentation, App Intent discovery, signing, and store review require Apple infrastructure.
