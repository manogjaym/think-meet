#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."

usage() {
    printf '사용법: %s [--lan | --lan-ip IP] [--bump] [--force-update | --no-force-update]\n' "$0"
}

use_lan=no
lan_ip=
bump_version=no
force_update=
while [ "$#" -gt 0 ]; do
    case "$1" in
        --help|-h) usage; exit 0 ;;
        --lan)
            [ "$use_lan" = no ] || { usage >&2; exit 2; }
            use_lan=yes
            ;;
        --lan-ip)
            [ "$use_lan" = no ] && [ "$#" -ge 2 ] && [ -n "$2" ] || { usage >&2; exit 2; }
            use_lan=yes
            lan_ip=$2
            shift
            ;;
        --bump) bump_version=yes ;;
        --force-update) force_update=true ;;
        --no-force-update) force_update=false ;;
        *) usage >&2; exit 2 ;;
    esac
    shift
done

command -v python3 >/dev/null 2>&1 || { printf 'Python 3가 필요합니다.\n' >&2; exit 1; }
command -v docker >/dev/null 2>&1 || { printf 'Docker와 Compose가 필요합니다.\n' >&2; exit 1; }
docker info >/dev/null 2>&1 || { printf 'Docker Desktop을 먼저 실행해 주세요.\n' >&2; exit 1; }

if [ "$use_lan" = yes ]; then
    lan_ip=$(PYTHONPATH=scripts python3 - "$lan_ip" <<'PY'
from ipaddress import IPv4Address
import sys
from local_stack import detect_lan_ip

try:
    print(IPv4Address(sys.argv[1] or detect_lan_ip()))
except (OSError, ValueError):
    sys.exit('LAN IPv4 주소를 확인할 수 없습니다. --lan-ip에 사용할 주소를 지정하세요.')
PY
    )
    LAN_IP="$lan_ip" python3 scripts/bootstrap.py
    THINK_MEET_LAN_AUTHORITY=$(PYTHONPATH=scripts python3 - "$lan_ip" <<'PY'
import os
import sys
from local_stack import read_env

port = os.environ.get('HTTPS_PORT', read_env().get('HTTPS_PORT')) or '31000'
print(sys.argv[1] if port == '443' else f'{sys.argv[1]}:{port}')
PY
    )
    export THINK_MEET_LAN_IP="$lan_ip" THINK_MEET_LAN_AUTHORITY
    export COMPOSE_FILE=compose.yaml:compose.lan.yaml
    public_origin="https://$THINK_MEET_LAN_AUTHORITY"
else
    python3 scripts/bootstrap.py
    public_origin=$(PYTHONPATH=scripts python3 -c 'from local_stack import read_env; print(read_env()["PUBLIC_ORIGIN"])')
fi

release_script="../../scripts/release-version.mjs"
if [ -f "$release_script" ] && command -v node >/dev/null 2>&1; then
    set -- --sync
    if [ "$bump_version" = yes ]; then set -- --bump "$@"; fi
    if [ "$force_update" = true ]; then set -- "$@" --force-update; fi
    if [ "$force_update" = false ]; then set -- "$@" --no-force-update; fi
    node "$release_script" "$@" >/dev/null
fi

docker compose up -d --build --wait --wait-timeout 180
docker compose exec -T api npm run seed
mkdir -p certs
docker compose cp web:/data/caddy/pki/authorities/local/root.crt certs/think-meet-root.crt

release_summary=
if [ -f "$release_script" ] && command -v node >/dev/null 2>&1; then
    release_json=$(node "$release_script" --record --print --log "$(pwd)/artifacts/releases.jsonl")
    release_summary=$(python3 - "$release_json" <<'PY'
import json, sys
d = json.loads(sys.argv[1])
force = '예' if d['forceUpdate'] else '아니오'
print(f"v{d['version']} (build {d['build']}, 강제 업데이트: {force})")
PY
    )
fi

printf '\nThink Meet: %s\n공개 CA: certs/think-meet-root.crt\n' "$public_origin"
if [ -n "$release_summary" ]; then
    printf '배포 버전: %s\n배포 이력: artifacts/releases.jsonl\n' "$release_summary"
fi
