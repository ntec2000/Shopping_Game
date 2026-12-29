#!/usr/bin/env bash
# 가상 휴대폰에서 업데이트를 끝까지 해 본다: 옛 버전 → 묻기 → 받기 → 안드로이드 설치 창 → 새 버전. 바뀐 파일과 남의 서명은 거절해야 한다
# 쓰는 법: update-test.sh <옛 APK> <새 버전 폴더(release.py가 만든 것)> <다른 열쇠로 서명한 새 버전 폴더>
set -u
P=com.kkakkabatalk.app; WEB=$(mktemp -d); mkdir "$WEB/app"; echo '<!doctype html><title>t</title>ok' > "$WEB/index.html"
python3 -m http.server 8000 --bind 127.0.0.1 -d "$WEB" > /dev/null 2>&1 & SRV=$!; trap 'kill $SRV' EXIT
timeout 300 adb wait-for-device || { echo '::error::update-test: 가상 휴대폰이 켜지지 않음'; exit 1; }; until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; do sleep 2; done
adb shell input keyevent 82
fail() { echo "::error::update-test: $1"; dump | tr '>' '\n' | grep -oE 'text="[^"]+"' | head -20 | tr '\n' ' ' | sed 's/^/::error::화면 /'; echo; adb logcat -d -s KkbUpdate AndroidRuntime | tail -15 | tr '\n' '|' | sed 's/^/::error::기록 /'; echo; exit 1; }
dump() { adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; adb shell cat /sdcard/u.xml 2> /dev/null; }
# 글자가 맞는 단추의 자리
spot() { dump | tr '>' '\n' | grep -iE "text=\"($1)\"" | grep -oE 'bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' | tail -1 | grep -oE '[0-9]+' | tr '\n' ' '; }
# 창이 뜨는 중에 누르면 안드로이드가 무시할 때가 있어, 같은 자리에 그대로 있으면 세 번까지 다시 누른다
tap() {
  local n=0 b
  for _ in $(seq 30); do
    b=$(spot "$1")
    [ -z "$b" ] && [ $n -gt 0 ] && return 0
    if [ -n "$b" ]; then [ $n -ge 3 ] && return 0; read -r x1 y1 x2 y2 <<< "$b"; adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2)); n=$((n + 1)); fi
    sleep 2
  done
  fail "단추 없음: $1"
}
said() { for _ in $(seq 30); do adb logcat -d -s KkbUpdate | grep -q "$1" && return 0; sleep 2; done; fail "기록 없음: $1"; }
code() { adb shell dumpsys package $P | grep -oE 'versionCode=[0-9]+' | head -1 | cut -d= -f2; }
fresh() { adb uninstall $P > /dev/null 2>&1; adb install "$OLD" > /dev/null || fail '옛 버전 설치'; adb reverse tcp:8000 tcp:8000 > /dev/null; adb logcat -c; adb shell am start -n $P/.MainActivity > /dev/null; }
OLD=$1; was=''
echo '1. 바뀐 파일은 거절'; cp "$2"/* "$WEB/app/"; for f in "$WEB"/app/*.apk; do printf 'x' | dd of="$f" bs=1 seek=5000 conv=notrunc 2> /dev/null; done
fresh; was=$(code); tap 업데이트; said 'refused: 받은 파일이 원본과'; [ "$(code)" = "$was" ] || fail '바뀐 파일이 설치됨'
echo '2. 다른 열쇠로 서명한 파일은 거절'; cp "$3"/* "$WEB/app/"; fresh; tap 업데이트; said 'refused: 까까바톡이 만든 파일이'; [ "$(code)" = "$was" ] || fail '다른 서명이 설치됨'
echo '3. 허용 전에는 설정으로 안내'; cp "$2"/* "$WEB/app/"; fresh; tap 업데이트; tap '설정 열기'; sleep 3; adb shell appops set $P REQUEST_INSTALL_PACKAGES allow; adb shell am start -n $P/.MainActivity > /dev/null
echo '4. 안드로이드 설치 창에서 확인하면 새 버전'; tap 'update|install|업데이트|설치'
want=$(python3 -c "import json;print(json.load(open('$2/version.json'))['versionCode'])"); for _ in $(seq 40); do [ "$(code)" = "$want" ] && break; sleep 2; done
[ "$(code)" = "$want" ] || fail "새 버전이 아님: $(code)"
echo '5. 최신이면 묻지 않는다'; adb shell am start -n $P/.MainActivity > /dev/null; sleep 8; dump | grep -q '새 버전이 나왔어요' && fail '최신인데 물음'
echo "통과: $was → $want"
