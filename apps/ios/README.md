# Intellect for iPhone

Intellect has two phone surfaces:

1. `apps/mobile-web` is the immediate installable PWA. It needs no App Store, works offline, and can receive Android share-target text. On iPhone, open it in Safari and choose **Share → Add to Home Screen**; paste shared text into it.
2. `apps/ios/IntellectMobile` is the native SwiftUI + Share Sheet + App Intents client. It accepts text, URLs, and screenshots from other apps; screenshots use Apple's on-device Vision text recognition before local analysis.

The native app does not monitor other apps or draw a persistent system-wide overlay. iOS does not give third-party apps that authority. A Safari Web Extension can highlight content inside Safari, but it must be packaged in a signed containing app.

## Native features

- Share Sheet analysis without leaving the source workflow.
- On-device OCR for user-selected screenshots.
- Separate evidence, personal connection, possible effect, urgency, and next step.
- Saved personal-intelligence feed.
- Editable local profile shared with the extension through an App Group.
- **Analyze with Intellect** and **Open saved intelligence** App Intents for Shortcuts, Siri, and Spotlight.
- No account, API key, remote model, or continuous screen access.

## Generate and build

The source project is described by `project.yml` so bundle IDs and target membership stay reviewable:

```sh
brew install xcodegen
cd apps/ios/IntellectMobile
./build.sh
```

Full Xcode is required because Apple's iOS SDK, Simulator, signing, Share Extensions, and App Intents are not included in Command Line Tools. The current development Mac has Command Line Tools only, so this repository can parse-check the Swift sources here but cannot produce or install an iPhone binary on this machine.

To sideload without the App Store, open the generated project in Xcode, select your free or paid Apple team, change the bundle/App Group identifiers if necessary, connect the iPhone, and Run. Free personal-team signing normally expires and must be refreshed; TestFlight or public distribution requires Apple Developer Program access.
