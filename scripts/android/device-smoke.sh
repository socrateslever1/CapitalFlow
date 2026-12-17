#!/usr/bin/env bash
set -euo pipefail
apk="${1:?signed APK required}"
package=com.socrateslever.capitalflow
adb install -r "$apk"
adb shell pm path "$package" | grep -q 'package:'
adb logcat -c
adb shell am start -W -n "$package/.MainActivity" | tee /tmp/cf-start.log
grep -q 'Status: ok' /tmp/cf-start.log
sleep 12
adb shell pidof "$package" | grep -Eq '[0-9]+'
adb shell input keyevent KEYCODE_HOME
sleep 2
adb shell am start -W -n "$package/.MainActivity" | tee /tmp/cf-resume.log
grep -q 'Status: ok' /tmp/cf-resume.log
sleep 5
adb shell pidof "$package" | grep -Eq '[0-9]+'
adb shell dumpsys activity activities > /tmp/cf-activities.log
grep -Fq "$package/.MainActivity" /tmp/cf-activities.log
adb logcat -d -s AndroidRuntime:E > /tmp/cf-runtime.log
if grep -Fq "Process: $package," /tmp/cf-runtime.log; then
  cat /tmp/cf-runtime.log
  exit 1
fi
adb logcat -d -s chromium:E Capacitor/Console:E > /tmp/cf-webview.log
if grep -Eq 'https://localhost/.*(Uncaught (SyntaxError|ReferenceError|RangeError|URIError)|ChunkLoadError|ERR_FILE_NOT_FOUND)|(Uncaught (SyntaxError|ReferenceError|RangeError|URIError)|ChunkLoadError|ERR_FILE_NOT_FOUND).*https://localhost/' /tmp/cf-webview.log; then
  cat /tmp/cf-webview.log
  exit 1
fi
echo 'Signed APK installed, launched, resumed and WebView checked on Android emulator.'
