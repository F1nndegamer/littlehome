#!/usr/bin/env bash
# LittleHome auto-deploy: pull main from GitHub, build on the Pi, restart the service.
# Run every 2 minutes by littlehome-deploy.timer. Does nothing when the commit is unchanged.
# If the service does not become healthy after a deploy, it rolls back to the previous commit.
set -euo pipefail

APP_DIR="${LITTLEHOME_APP_DIR:-$HOME/littlehome}"
BRANCH="${LITTLEHOME_DEPLOY_BRANCH:-main}"
HEALTH_URL="${LITTLEHOME_HEALTH_URL:-http://127.0.0.1:8787/api/health}"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/littlehome"
LOCK_FILE="$STATE_DIR/auto-deploy.lock"
UNITS=(littlehome.service littlehome-backup.service littlehome-backup.timer littlehome-deploy.service littlehome-deploy.timer)
export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"

log() { echo "[auto-deploy] $(date -u +%FT%TZ) $*"; }

umask 077
mkdir -p "$STATE_DIR" "$UNIT_DIR"

# Only one deploy at a time.
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  log "another deploy is running; skip"
  exit 0
fi

cd "$APP_DIR"
if [ ! -d .git ]; then
  log "not a git checkout: $APP_DIR"
  exit 1
fi

git fetch --quiet --prune origin "$BRANCH"
before="$(git rev-parse HEAD)"
target="$(git rev-parse "origin/$BRANCH")"
if [ "$before" = "$target" ]; then
  exit 0
fi

log "new commit ${target:0:7} (current ${before:0:7})"
git reset --hard --quiet "$target"

# Install unit files from the repo when they changed.
units_changed=0
for unit in "${UNITS[@]}"; do
  src="deploy/$unit"
  [ -f "$src" ] || continue
  if ! cmp -s "$src" "$UNIT_DIR/$unit"; then
    cp "$src" "$UNIT_DIR/$unit"
    units_changed=1
  fi
done
if [ "$units_changed" = 1 ]; then
  systemctl --user daemon-reload
fi

npm ci --no-audit --no-fund --loglevel=error
npm run build
systemctl --user restart littlehome.service

healthy=0
for _ in $(seq 1 20); do
  if curl -fsS -m 2 "$HEALTH_URL" >/dev/null 2>&1; then
    healthy=1
    break
  fi
  sleep 1
done
if [ "$healthy" = 1 ]; then
  log "deployed ${target:0:7}"
  exit 0
fi

log "health check failed for ${target:0:7}; roll back to ${before:0:7}"
git reset --hard --quiet "$before"
npm ci --no-audit --no-fund --loglevel=error
npm run build
systemctl --user restart littlehome.service
sleep 3
if curl -fsS -m 3 "$HEALTH_URL" >/dev/null 2>&1; then
  log "rollback healthy at ${before:0:7}"
else
  log "rollback still unhealthy; check: journalctl --user -u littlehome.service -n 100"
fi
exit 1
