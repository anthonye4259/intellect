#!/bin/zsh
set -euo pipefail

SCRIPT_DIR="${0:A:h}"
PROJECT_DIR="${SCRIPT_DIR:h:h:h}"
OUTPUT_DIR="$SCRIPT_DIR/.output"
APP_DIR="$OUTPUT_DIR/Intellect.app"
VERSION="${INTELLECT_VERSION:-0.9.1}"
ZIP_PATH="$OUTPUT_DIR/Intellect-${VERSION}-macOS.zip"
DMG_PATH="$OUTPUT_DIR/Intellect-${VERSION}-macOS.dmg"
DMG_ROOT="$OUTPUT_DIR/dmg-root"
BUILD_DIR="$OUTPUT_DIR/build"

rm -rf "$APP_DIR"
rm -rf "$BUILD_DIR"
mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources" "$BUILD_DIR"

typeset -a ARCHS
if [[ -n "${INTELLECT_ARCHS:-}" ]]; then
  ARCHS=(${=INTELLECT_ARCHS})
else
  ARCHS=("$(uname -m)")
fi

for ARCH in "${ARCHS[@]}"; do
  /usr/bin/swiftc \
    -Onone \
    -target "${ARCH}-apple-macosx12.0" \
    -framework AppKit \
    -framework ApplicationServices \
    -framework Carbon \
    -framework Security \
    "$SCRIPT_DIR"/Sources/*.swift \
    -o "$BUILD_DIR/Intellect-${ARCH}"
done

if (( ${#ARCHS[@]} > 1 )); then
  /usr/bin/lipo -create "$BUILD_DIR"/Intellect-* -output "$APP_DIR/Contents/MacOS/Intellect"
else
  cp "$BUILD_DIR/Intellect-${ARCHS[1]}" "$APP_DIR/Contents/MacOS/Intellect"
fi
rm -rf "$BUILD_DIR"

cp "$SCRIPT_DIR/Info.plist" "$APP_DIR/Contents/Info.plist"
cp "$PROJECT_DIR/LICENSE" "$APP_DIR/Contents/Resources/LICENSE.txt"

# Local builds stay ad-hoc signed. CI can provide a Developer ID identity via
# INTELLECT_CODESIGN_IDENTITY to produce a hardened-runtime distribution build.
CODESIGN_IDENTITY="${INTELLECT_CODESIGN_IDENTITY:--}"
if [[ "$CODESIGN_IDENTITY" == "-" ]]; then
  /usr/bin/codesign --force --deep --sign - "$APP_DIR"
else
  /usr/bin/codesign \
    --force \
    --deep \
    --options runtime \
    --timestamp \
    --sign "$CODESIGN_IDENTITY" \
    "$APP_DIR"
fi
/usr/bin/codesign --verify --deep --strict "$APP_DIR"
rm -f "$ZIP_PATH"
/usr/bin/ditto -c -k --sequesterRsrc --keepParent "$APP_DIR" "$ZIP_PATH"

rm -rf "$DMG_ROOT"
mkdir -p "$DMG_ROOT"
cp -R "$APP_DIR" "$DMG_ROOT/Intellect.app"
ln -s /Applications "$DMG_ROOT/Applications"
rm -f "$DMG_PATH"
/usr/bin/hdiutil create -quiet -volname "Intellect" -srcfolder "$DMG_ROOT" -ov -format UDZO "$DMG_PATH"
rm -rf "$DMG_ROOT"

echo "$APP_DIR"
echo "$ZIP_PATH"
echo "$DMG_PATH"
