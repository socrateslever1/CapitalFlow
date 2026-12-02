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
adb shell am start -W -n "$package/.MainActivity" >/tmp/cf-resume.log
sleep 5
adb shell pidof "$package" | grep -Eq '[0-9]+'
adb logcat -d -s AndroidRuntime:E > /tmp/cf-runtime.log
if grep -Fq "Process: $package," /tmp/cf-runtime.log; then
  cat /tmp/cf-runtime.log
  exit 1
fi
echo 'Signed APK installed, launched and resumed on Android emulator.'
