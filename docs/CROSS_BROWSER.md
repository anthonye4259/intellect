# Cross-browser laptop builds

The current release is intentionally Chrome-only. The same source may support other browsers later, but Edge and Firefox packages are not built, published, or supported today.

## Install locally

- Chrome: download `intellectbrowser-extension-<version>-chrome.zip`, unzip it, then use `chrome://extensions` → **Developer mode** → **Load unpacked**. Intellect has no telemetry or shared inference key; website content is processed locally unless the user explicitly connects a model provider.

## Maintainer packaging

```sh
npm ci
npm run check
npm run package:chrome
```

The generated Chrome archive lives under `apps/browser-extension/.output/`. The release workflow publishes that archive and its checksum.
