#!/bin/bash
# bridge/install.sh — 발송 브리지를 launchd에 등록합니다.
#
# 사용: bash bridge/install.sh
# 해제: bash bridge/install.sh --uninstall
set -euo pipefail

LABEL="com.mealplan.bridge"
PROJECT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PLIST_DEST="$HOME/Library/LaunchAgents/$LABEL.plist"
TEMPLATE="$PROJECT/bridge/$LABEL.plist.template"
DOMAIN="gui/$(id -u)"

if [[ "${1:-}" == "--uninstall" ]]; then
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  rm -f "$PLIST_DEST"
  echo "제거했습니다."
  exit 0
fi

# launchd는 로그인 셸의 PATH를 물려받지 않습니다. `node`를 이름으로 적으면 실행 시점에
# 찾지 못하고 조용히 실패하므로, 지금 절대 경로로 박아 넣습니다.
NODE_BIN="$(command -v node || true)"
if [[ -z "$NODE_BIN" ]]; then
  echo "오류: node를 찾을 수 없습니다. Node.js를 설치한 뒤 다시 실행하세요." >&2
  exit 1
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if (( NODE_MAJOR < 23 )); then
  echo "오류: 이 스크립트는 .ts 파일을 그대로 실행합니다. Node 23 이상이 필요합니다 (현재 v$NODE_MAJOR)." >&2
  exit 1
fi

if [[ ! -f "$PROJECT/bridge/.env" ]]; then
  echo "경고: bridge/.env가 없습니다. bridge/README.md를 보고 먼저 만드세요." >&2
fi

mkdir -p "$HOME/Library/LaunchAgents"
sed -e "s|__NODE__|$NODE_BIN|g" -e "s|__PROJECT__|$PROJECT|g" "$TEMPLATE" > "$PLIST_DEST"

# 이미 등록돼 있으면 먼저 내린다. bootstrap은 중복 등록을 오류로 처리한다.
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
launchctl bootstrap "$DOMAIN" "$PLIST_DEST"

echo "등록했습니다: $PLIST_DEST"
echo "  node:    $NODE_BIN"
echo "  프로젝트: $PROJECT"
echo
echo "5분마다 실행됩니다. 로그: $PROJECT/bridge/bridge.log"
echo "지금 바로 한 번 돌려보려면: launchctl kickstart -p $DOMAIN/$LABEL"
