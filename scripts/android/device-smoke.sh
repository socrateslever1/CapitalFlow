#!/usr/bin/env bash
set -euo pipefail
apk="${1:?signed APK required}"
previous_apk="${2:-}"
package=com.socrateslever.capitalflow

package_field() {
  adb shell dumpsys package "$package" | sed -n "s/.*$1=//p" | head -1 | tr -d '\r'
}

launch_app() {
  adb shell am start -W -n "$package/.MainActivity" | tee /tmp/cf-start.log
  grep -q 'Status: ok' /tmp/cf-start.log
  sleep 12
  adb shell pidof "$package" | grep -Eq '[0-9]+'
}

if [ -n "$previous_apk" ] && [ -f "$previous_apk" ]; then
  # Upgrade obrigatório: instala o oficial anterior distribuído, abre o
  # app (cria dados/configuração locais) e instala o novo POR CIMA, sem
  # desinstalar. firstInstallTime igual + versionCode maior provam
  # aceitação e preservação dos dados pelo Android.
  adb install -r "$previous_apk"
  launch_app
  previous_code="$(package_field versionCode | awk '{print $1}')"
  first_install="$(package_field firstInstallTime)"
  echo "Previous official installed: versionCode=$previous_code firstInstallTime=$first_install"
  adb shell input keyevent KEYCODE_HOME
  adb install -r "$apk"
  new_code="$(package_field versionCode | awk '{print $1}')"
  new_first_install="$(package_field firstInstallTime)"
  echo "Upgraded in place: versionCode=$new_code firstInstallTime=$new_first_install"
  [ "$new_code" -gt "$previous_code" ]
  [ "$new_first_install" = "$first_install" ]
else
  adb install -r "$apk"
fi
adb shell pm path "$package" | grep -q 'package:'
adb logcat -c
launch_app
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
