# Intellect for Mac

Intellect now includes a native, Granola-style macOS menu-bar companion. It is deliberately small and requires no Node.js, Terminal command, account, API key, model runtime, or continuous screen recording.

## Use it

1. Unzip `Intellect-0.4.0-macOS.zip` and drag `Intellect.app` to Applications.
2. Open the app. If macOS blocks the unsigned open-source build, Control-click it, choose **Open**, then confirm.
3. Add one sentence about what matters to you.
4. Copy text in any application and press `⌘⇧I`.
5. Optional: choose **Enable Selected Text…** once. After macOS grants Accessibility access, select text in any accessible app and press `⌘⇧I`; Intellect outlines the exact selection briefly and analyzes only that user-invoked selection.

The app analyzes clipboard text locally and shows up to three grounded personal connections. It may also return a quiet result when nothing appears relevant.

## Privacy

- No continuous screen recording.
- Clipboard analysis needs no Accessibility permission. Direct selection analysis is optional and needs one macOS grant.
- Accessibility is queried only after the user invokes selection analysis; there is no continuous monitoring.
- No account or network request.
- The profile is stored in the app's local `UserDefaults` container.
- Clipboard text is analyzed in memory and is not retained.

## Build from source

The checked-in build script uses the macOS Command Line Tools and Swift/AppKit:

```sh
chmod +x apps/desktop/IntellectMac/build.sh
apps/desktop/IntellectMac/build.sh
```

The first desktop release targets Intel macOS 12+, matching the development machine. A universal, notarized distribution can be produced from Xcode on Apple Silicon once an Apple Developer signing identity is available.
