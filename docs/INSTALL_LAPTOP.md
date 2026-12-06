# Install Intellect on a laptop

The simplest laptop build is the Chrome extension. It works on macOS, Windows, and Linux and does not require Xcode, an API key, or an Intellect account. Edge and Firefox packages are also published from the same verified source.

For a guided path, open the [Chrome install page](https://anthonye4259.github.io/intellect/install.html).

## For a normal user

1. Open the [latest GitHub release](https://github.com/anthonye4259/intellect/releases/latest).
2. Download the browser asset for your browser: `-chrome.zip`, `-edge.zip`, or `-firefox.zip`.
3. Unzip it into a folder you will keep on the computer. Do not delete that folder after installing.
4. Open your browser’s extension manager: `chrome://extensions`, `edge://extensions`, or `about:debugging#/runtime/this-firefox`.
5. Turn on **Developer mode** (Chrome/Edge), choose **Load unpacked**, and select the unzipped extension folder. In Firefox, choose **This Firefox → Load Temporary Add-on…** and select the unzipped `manifest.json`.
6. Pin **Intellect** from your browser’s extensions menu if you want it beside the address bar.
7. Open Intellect, write one sentence about what matters to you, and choose **Save & enable awareness**.
8. Automatic awareness is on by default. Approve the browser’s one-time access request to let it work across ordinary web tabs; choose **Analyze only this tab** when you prefer manual use.
9. Use `⌘⇧I` / `Alt+Shift+I` to open or close the panel, and `⌘⇧A` / `Alt+Shift+A` to analyze the current tab without opening the popup. You can change these in the browser’s **Keyboard shortcuts** page.
10. For technical reading, select a passage and choose **Simplify with Intellect** from the selection chip or right-click menu. Intellect underlines that exact source passage and explains it in plain English with brief key-term definitions.

The extension works immediately with private local relevance, highlights, summaries, memory, notes, tasks, and guarded action plans. A model is optional. When automatic passive analysis is enabled in **Assist** or **Focus** mode and you connect a model, Intellect can quietly detect one high-confidence jargon-heavy passage per page and place a plain-English summary beside it. No model means no automatic rewrite or cloud call.

## If you do not want to install an extension

Use the [no-extension bookmarklet](https://anthonye4259.github.io/intellect/bookmarklet.html) for one-click analysis of the page you are currently reading. It is useful for occasional research, but browser security means it cannot monitor every tab or draw automatic in-page highlights. Those features require the extension to be installed once.

## Optional conversation model

The local path does not need an API key. Add a model only when you want page chat or deeper explanations:

1. Open the Intellect popup and choose **Profile & settings**.
2. Open **Intelligence** and choose **Gemini Free**, **OpenRouter Free**, **Ollama Private**, OpenAI, or Anthropic.
3. For a cloud provider, paste that provider's key into **API key**. Gemini and OpenRouter include links to create a free key.
4. Leave **Remember this key** off for session-only use, or turn it on to keep the key in this Chrome profile.
5. Choose **Save settings**, then **Test connection**. The key you save here is reused automatically for page analysis, jargon explanations, and chat; you do not need to enter it again on each page.

Keys belong to the person using Intellect. They are never bundled with the extension, synced, exported, or written to the project. **Forget key** removes a cloud key from the browser. Ollama needs no key, but it does need Ollama and the model shown in the Intelligence screen running locally.

## Optional macOS companion

The Mac companion is not required for the Chrome extension. It adds a native menu-bar desk and clipboard/selection analysis.

1. Download the `.dmg` asset from the same GitHub release.
2. Open it and drag **Intellect** to **Applications**.
3. The latest tagged release is signed and notarized. Local builds may require Control-click → **Open** the first time.
4. Add a short profile, then press `⌘⇧I` after copying text.
5. In the Chrome popup, choose **Connect Mac desk** to hand the current tab to the Mac app over the local computer only.

Tagged Mac releases are signed and notarized in GitHub Actions. macOS may ask for Accessibility permission only if you explicitly enable selected-text capture.

## For maintainers publishing a release

The tagged-release workflow builds and uploads the Chrome extension zip, phone PWA zip, universal Mac zip/DMG, and checksums:

```sh
npm ci
npm run check
npm run package:chrome
INTELLECT_ARCHS='x86_64 arm64' apps/desktop/IntellectMac/build.sh
```

Push a version tag such as `v0.9.2` to run `.github/workflows/release.yml`. GitHub Actions publishes the artifacts to the release page. Until the Chrome Web Store listing exists, GitHub Releases is the distribution channel for the extension.

## Updating

Download the new release zip, unzip it into a new folder, then open `chrome://extensions` and press **Reload** on Intellect or choose **Load unpacked** again. Chrome keeps extension-local memory separate from the downloaded folder, so profile, saved insights, notes, tasks, and settings remain in that Chrome profile.

## Removing Intellect

In `chrome://extensions`, choose **Remove** on Intellect. Before removing it, open **Settings → Memory** and use **Export JSON** if you want a portable copy. Removing the extension does not publish or send the exported file anywhere.
