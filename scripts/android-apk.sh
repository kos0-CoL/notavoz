#!/usr/bin/env bash
# Installs Java 21 and the Android SDK in the project, then builds the debug APK.
# Run: bash scripts/android-apk.sh   (or: npm run android:apk)
# Needs: curl, tar, python3. Does not need root.
# Files are kept in .toolchain/. Delete .toolchain/ to start again.

set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD

TC_DIR=${NOTAVOZ_TOOLCHAIN_DIR:-"$ROOT/.toolchain"}
JDK_DIR="$TC_DIR/jdk"
SDK_DIR="$TC_DIR/android-sdk"
GRADLE_HOME="$TC_DIR/gradle-home"

# Versions that match android/variables.gradle (compileSdk 37).
PLATFORM="android-37.2"
BUILD_TOOLS="37.0.0"
CMDLINE_TOOLS_BUILD="13114758"

say() { printf '\n== %s\n' "$*"; }
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

need() {
  for tool in "$@"; do
    command -v "$tool" >/dev/null 2>&1 || fail "Missing tool: $tool"
  done
}

unzip_to() { # unzip_to <zip> <target dir>
  mkdir -p "$2"
  if command -v unzip >/dev/null 2>&1; then
    unzip -q -o "$1" -d "$2"
  else
    python3 -m zipfile -e "$1" "$2"
  fi
}

jdk_ok() { # jdk_ok <dir>
  [ -x "$1/bin/java" ] || return 1
  "$1/bin/java" -version 2>&1 | head -1 | grep -q '"21\.' || return 1
  "$1/bin/javac" -version >/dev/null 2>&1
}

need curl tar python3

# ------------------------------- Java 21 --------------------------------------
if [ -n "${JAVA_HOME:-}" ] && jdk_ok "$JAVA_HOME"; then
  say "Java found in JAVA_HOME: $JAVA_HOME"
  jdk_home="$JAVA_HOME"
elif jdk_ok "$JDK_DIR"; then
  say "Java found in $JDK_DIR"
  jdk_home="$JDK_DIR"
else
  say "Installing Java 21 (Temurin) in $JDK_DIR"
  tmp=$(mktemp -d)
  curl -fL --retry 2 -o "$tmp/jdk.tar.gz" \
    "https://api.adoptium.net/v3/binary/latest/21/ga/linux/x64/jdk/hotspot/normal/eclipse"
  tar xzf "$tmp/jdk.tar.gz" -C "$tmp"
  inner=$(find "$tmp" -maxdepth 1 -mindepth 1 -type d -name 'jdk*' | head -1)
  [ -n "$inner" ] || fail "JDK archive has no jdk folder"
  rm -rf "$JDK_DIR"
  mkdir -p "$JDK_DIR"
  cp -a "$inner/." "$JDK_DIR/"
  rm -rf "$tmp"
  jdk_home="$JDK_DIR"
fi

export JAVA_HOME="$jdk_home"
export PATH="$JAVA_HOME/bin:$PATH"
jdk_ok "$JAVA_HOME" || fail "Java 21 is not usable at $JAVA_HOME"

# ----------------------------- Android SDK ------------------------------------
sdk_manager="$SDK_DIR/cmdline-tools/latest/bin/sdkmanager"

sdk_ready() {
  [ -x "$sdk_manager" ] &&
    [ -d "$SDK_DIR/platforms/$PLATFORM" ] &&
    [ -d "$SDK_DIR/build-tools/$BUILD_TOOLS" ]
}

if [ -n "${ANDROID_HOME:-}" ] && [ -x "$ANDROID_HOME/platform-tools/adb" ] && \
   [ -d "$ANDROID_HOME/platforms/$PLATFORM" ]; then
  say "Android SDK found in ANDROID_HOME: $ANDROID_HOME"
  SDK_DIR="$ANDROID_HOME"
  sdk_manager="$SDK_DIR/cmdline-tools/latest/bin/sdkmanager"
elif sdk_ready; then
  say "Android SDK found in $SDK_DIR"
else
  if [ ! -x "$sdk_manager" ]; then
    say "Installing Android command-line tools in $SDK_DIR"
    tmp=$(mktemp -d)
    curl -fL --retry 2 -o "$tmp/cmdline.zip" \
      "https://dl.google.com/android/repository/commandlinetools-linux-${CMDLINE_TOOLS_BUILD}_latest.zip"
    unzip_to "$tmp/cmdline.zip" "$tmp/out"
    rm -rf "$SDK_DIR/cmdline-tools"
    mkdir -p "$SDK_DIR/cmdline-tools"
    mv "$tmp/out/cmdline-tools" "$SDK_DIR/cmdline-tools/latest"
    rm -rf "$tmp"
  fi

  say "Installing Android SDK platform $PLATFORM in $SDK_DIR"
  log="$TC_DIR/sdkmanager.log"
  yes | "$sdk_manager" --sdk_root="$SDK_DIR" --licenses >"$log" 2>&1 || true
  grep -q "All SDK package licenses accepted" "$log" ||
    fail "Could not accept SDK licenses. See $log"
  if ! "$sdk_manager" --sdk_root="$SDK_DIR" \
      platform-tools "platforms;$PLATFORM" "build-tools;$BUILD_TOOLS" >"$log" 2>&1; then
    fail "Could not install SDK packages. See $log"
  fi
  if grep -qE "ERROR|Failed to find" "$log"; then
    fail "SDK package install reported an error. See $log"
  fi
fi

[ -d "$SDK_DIR/platforms/$PLATFORM" ] || fail "Missing Android platform $PLATFORM in $SDK_DIR"
[ -d "$SDK_DIR/build-tools/$BUILD_TOOLS" ] || fail "Missing Android build-tools $BUILD_TOOLS in $SDK_DIR"

export ANDROID_HOME="$SDK_DIR"
export ANDROID_SDK_ROOT="$SDK_DIR"
printf 'sdk.dir=%s\n' "$ANDROID_HOME" > android/local.properties

# ------------------------------- Build ----------------------------------------
if [ ! -d node_modules/@capacitor/android ]; then
  say "Installing npm dependencies"
  npm ci
fi

say "Copying the web app into the Android project"
npx cap sync android

say "Building the debug APK (this takes a few minutes the first time)"
export GRADLE_USER_HOME="$GRADLE_HOME"
(cd android && ./gradlew assembleDebug --no-daemon --console=plain)

apk="android/app/build/outputs/apk/debug/app-debug.apk"
[ -f "$apk" ] || fail "No APK at $apk"
cp "$apk" "$ROOT/NotaVoz-debug.apk"

say "Ready: $ROOT/NotaVoz-debug.apk ($(du -h "$ROOT/NotaVoz-debug.apk" | cut -f1))"
