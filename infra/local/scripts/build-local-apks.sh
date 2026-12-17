#!/usr/bin/env bash
# 로컬 서버 주소와 현재 Caddy 공개 CA를 포함해 일반(playStore)·북패드(bookpad) 릴리스 APK를 빌드·서명합니다.
set -euo pipefail

LOCAL_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
ROOT_DIR=$(CDPATH= cd -- "$LOCAL_DIR/../.." && pwd)
MOBILE_DIR="$ROOT_DIR/mobile"
REL_DIR="$MOBILE_DIR/composeApp/src/release"

PUBLIC_ORIGIN="${THINK_MEET_SERVER_ORIGIN:-}"
if [ -z "$PUBLIC_ORIGIN" ]; then
    PUBLIC_ORIGIN=$(PYTHONPATH="$LOCAL_DIR/scripts" python3 -c 'from local_stack import read_env; print(read_env()["PUBLIC_ORIGIN"])')
fi

CA_FILE="$LOCAL_DIR/certs/think-meet-root.crt"
if [ ! -f "$CA_FILE" ]; then
    printf '로컬 공개 CA가 없습니다: %s (먼저 infra/local/scripts/start.sh를 실행하세요)\n' "$CA_FILE" >&2
    exit 1
fi

SDK_DIR="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
APKSIGNER=$(ls "$SDK_DIR"/build-tools/*/apksigner 2>/dev/null | sort -V | tail -n 1 || true)
if [ -z "$APKSIGNER" ] || [ ! -x "$APKSIGNER" ]; then
    printf 'apksigner를 찾지 못했습니다. ANDROID_HOME을 확인하세요.\n' >&2
    exit 1
fi

KEYSTORE="${THINK_MEET_APK_KEYSTORE:-$HOME/.android/debug.keystore}"
KS_PASS="${THINK_MEET_APK_KS_PASS:-pass:android}"
KEY_PASS="${THINK_MEET_APK_KEY_PASS:-pass:android}"
KEY_ALIAS="${THINK_MEET_APK_KEY_ALIAS:-androiddebugkey}"

cleanup() { rm -rf "$REL_DIR"; }
trap cleanup EXIT

mkdir -p "$REL_DIR/res/raw" "$REL_DIR/res/xml"
cp "$CA_FILE" "$REL_DIR/res/raw/think_meet_server_root.crt"
cp "$MOBILE_DIR/composeApp/src/debug/res/xml/network_security_config.xml" "$REL_DIR/res/xml/network_security_config.xml"

cd "$MOBILE_DIR"
THINK_MEET_SERVER_ORIGIN="$PUBLIC_ORIGIN" ./gradlew :composeApp:assemblePlayStoreRelease :composeApp:assembleBookpadRelease --console=plain

cleanup
trap - EXIT

OUT_DIR="$LOCAL_DIR/artifacts/downloads"
mkdir -p "$OUT_DIR"

"$APKSIGNER" sign \
  --ks "$KEYSTORE" \
  --ks-pass "$KS_PASS" \
  --key-pass "$KEY_PASS" \
  --ks-key-alias "$KEY_ALIAS" \
  --v4-signing-enabled false \
  --out "$OUT_DIR/think-meet.apk" \
  "$MOBILE_DIR/composeApp/build/outputs/apk/playStore/release/composeApp-playStore-release-unsigned.apk"

"$APKSIGNER" sign \
  --ks "$KEYSTORE" \
  --ks-pass "$KS_PASS" \
  --key-pass "$KEY_PASS" \
  --ks-key-alias "$KEY_ALIAS" \
  --v4-signing-enabled false \
  --out "$OUT_DIR/think-meet-bookpad.apk" \
  "$MOBILE_DIR/composeApp/build/outputs/apk/bookpad/release/composeApp-bookpad-release-unsigned.apk"

"$APKSIGNER" verify --print-certs "$OUT_DIR/think-meet.apk" >/dev/null
"$APKSIGNER" verify --print-certs "$OUT_DIR/think-meet-bookpad.apk" >/dev/null

VERSION=$(node "$ROOT_DIR/scripts/release-version.mjs" --print)
printf '\nAPK 배포 완료 (%s)\n- %s/downloads/think-meet.apk\n- %s/downloads/think-meet-bookpad.apk\n' "$VERSION" "$PUBLIC_ORIGIN" "$PUBLIC_ORIGIN"
