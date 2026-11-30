#!/bin/zsh
set -euo pipefail

SCRIPT_DIR="${0:A:h}"
cd "$SCRIPT_DIR"

if ! command -v xcodegen >/dev/null 2>&1; then
  echo "XcodeGen is required to create the checked source project: brew install xcodegen" >&2
  exit 1
fi
if ! xcode-select -p | grep -q "Xcode.app"; then
  echo "Full Xcode is required for the iOS SDK and simulator." >&2
  exit 1
fi

xcodegen generate
xcodebuild \
  -project IntellectMobile.xcodeproj \
  -scheme Intellect \
  -destination 'platform=iOS Simulator,name=iPhone 16' \
  -derivedDataPath .build \
  CODE_SIGNING_ALLOWED=NO \
  test
