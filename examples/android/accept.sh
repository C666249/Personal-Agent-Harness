#!/usr/bin/env bash
set -euo pipefail
device="${1:?provide the serial of an isolated Android 16 AVD}"
apk="${2:?provide the path to fixture.apk}"
[[ "$device" == emulator-* ]] || { echo 'Test requires a disposable emulator'; exit 1; }
d() { adb -s "$device" "$@"; }
package=dev.pah.fixture
test "$(d shell getprop ro.build.version.sdk | tr -d '\r')" = 36
d install "$apk"
mkdir -p results
for stage in choose dispatch recover readback; do
  d shell am force-stop "$package"
  d logcat -c
  d shell am start -W -n "$package/.Fixture" --es stage "$stage"
  tapped=0
  for n in {1..60}; do
    d logcat -d -s 'PAHFixture:I' 'AndroidRuntime:E' 'chromium:E' > "results/$stage.txt"
    if grep -qE 'FAIL |FATAL EXCEPTION' "results/$stage.txt"; then break; fi
    if grep -q "PASS $stage:" "results/$stage.txt"; then break; fi
    if [[ "$stage" == dispatch && "$tapped" == 0 ]] && grep -q 'READY dispatch' "results/$stage.txt"; then
      d exec-out screencap -p > results/selection.png
      d shell input tap 360 800
      tapped=1
    fi
    sleep 1
  done
  cat "results/$stage.txt"
  grep -q "PASS $stage:" "results/$stage.txt"
  if [[ "$stage" == dispatch ]]; then test "$tapped" = 1; fi
done
