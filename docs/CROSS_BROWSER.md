# Cross-browser laptop builds

Intellect uses one WebExtension source for Chrome, Edge, and Firefox. The tagged GitHub release workflow builds all three packages after the same tests and manifest checks.

## Install locally

- Chrome: download `intellectbrowser-extension-<version>-chrome.zip`, unzip it, then use `chrome://extensions` → **Developer mode** → **Load unpacked**.
- Edge: download `intellectbrowser-extension-<version>-edge.zip`, unzip it, then use `edge://extensions` → **Developer mode** → **Load unpacked**.
- Firefox: download `intellectbrowser-extension-<version>-firefox.zip`, unzip it, then open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** and select the unzipped `manifest.json`.

Firefox receives an explicit extension ID and data-use declaration. Intellect has no telemetry or shared inference key; website content is processed locally unless the user explicitly connects a model provider.

## Maintainer packaging

```sh
npm ci
npm run check
npm run package:chrome
npm run package:edge
npm run package:firefox
```

The generated browser archives live under `apps/browser-extension/.output/`. The release workflow publishes all three alongside the phone PWA and Mac artifacts.
