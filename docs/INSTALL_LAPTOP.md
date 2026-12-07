# Install Intellect on a laptop

The current laptop build is the Chrome extension. It works on macOS, Windows, and Linux and does not require Xcode or an Intellect account. A user-owned API key is required for automatic awareness and model-written explanations.

For a guided path, open the [Chrome install page](https://anthonye4259.github.io/intellect/install.html).

## For a normal user

1. Open the [latest GitHub release](https://github.com/anthonye4259/intellect/releases/latest).
2. Download the `*-chrome.zip` asset.
3. Unzip it into a folder you will keep on the computer. Do not delete that folder after installing.
4. Open `chrome://extensions`.
5. Turn on **Developer mode**, choose **Load unpacked**, and select the unzipped extension folder.
6. Pin **Intellect** from your browser’s extensions menu if you want it beside the address bar.
7. Open Intellect, write one sentence about what matters to you, connect your API key under **Model & API key**, then choose **Save & enable awareness**.
8. Automatic awareness is on by default. Approve the browser’s one-time access request to let it work across ordinary web tabs; choose **Analyze only this tab** when you prefer manual use.
9. Use `⌘⇧I` / `Alt+Shift+I` to open or close the panel, and `⌘⇧A` / `Alt+Shift+A` to analyze the current tab without opening the popup. You can change these in the browser’s **Keyboard shortcuts** page.
10. For technical reading, select a passage and choose **Simplify with Intellect** from the selection chip or right-click menu. Intellect underlines that exact source passage and explains it in plain English with brief key-term definitions.

The extension performs local extraction, privacy filtering, source matching, memory, notes, tasks, and guarded action planning in the browser. A user-owned API key is required for automatic awareness, model-written summaries, jargon explanations, and chat. When automatic passive analysis is enabled in **Assist** or **Focus** mode, Intellect can quietly detect one high-confidence jargon-heavy passage per page and place a plain-English summary beside it.

## If you do not want to install an extension

Use the [no-extension bookmarklet](https://anthonye4259.github.io/intellect/bookmarklet.html) for one-click analysis of the page you are currently reading. It is useful for occasional research, but browser security means it cannot monitor every tab or draw automatic in-page highlights. Those features require the extension to be installed once.

## Connect a model for AI explanations

Local relevance and source matching work immediately. Connect an API-key-backed model before using automatic awareness, page chat, jargon explanations, or deeper summaries:

1. Open the Intellect popup and choose **Profile & settings**.
2. Open **Intelligence** and choose OpenAI, Anthropic, Google Gemini, or OpenRouter.
3. Paste that provider's API key into **API key**.
4. Leave **Remember this key** off for session-only use, or turn it on to keep the key in this Chrome profile.
5. Choose **Save settings**, then **Test connection**. The key you save here is reused automatically for page analysis, jargon explanations, and chat; you do not need to enter it again on each page.

Keys belong to the person using Intellect. They are never bundled with the extension, synced, exported, or written to the project. **Forget key** removes the provider key from the browser.

## For maintainers publishing a release

The tagged-release workflow builds and uploads the Chrome extension zip and checksum:

```sh
npm ci
npm run check
npm run package:chrome
```

Push a version tag such as `v0.9.2` to run `.github/workflows/release.yml`. GitHub Actions publishes the artifacts to the release page. Until the Chrome Web Store listing exists, GitHub Releases is the distribution channel for the extension.

## Updating

Download the new release zip, unzip it into a new folder, then open `chrome://extensions` and press **Reload** on Intellect or choose **Load unpacked** again. Chrome keeps extension-local memory separate from the downloaded folder, so profile, saved insights, notes, tasks, and settings remain in that Chrome profile.

## Removing Intellect

In `chrome://extensions`, choose **Remove** on Intellect. Before removing it, open **Settings → Memory** and use **Export JSON** if you want a portable copy. Removing the extension does not publish or send the exported file anywhere.
