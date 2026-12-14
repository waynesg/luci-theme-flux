#!/bin/sh
# luci-theme-flux — deploy MaoFan-styled LuCI login + flux-api auth gate.
# Runs ON the router (root). Credentials/session never stored by this script.
# Usage: sh deploy-login.sh
set -e

TS=$(date +%Y%m%d-%H%M%S)
MEDIA=/luci-static/carbon
TPL_DIR=/usr/share/ucode/luci/template/themes/carbon
STATIC_DIR=/www/luci-static/carbon
CGI=/www/cgi-bin/flux-api
DISPATCHER=/usr/share/ucode/luci/dispatcher.uc
STAGE=/tmp/flux-login-stage
BAK=/etc/flux-login-backup-$TS

log() { echo "[flux-login] $*"; }

mkdir -p "$STAGE"
# Everything we overwrite is first copied into a timestamped backup dir.
mkdir -p "$BAK"
[ -f "$CGI" ] && cp -a "$CGI" "$BAK/flux-api"
[ -f "$DISPATCHER" ] && cp -a "$DISPATCHER" "$BAK/dispatcher.uc"
[ -f "$TPL_DIR/sysauth.ut" ] && cp -a "$TPL_DIR/sysauth.ut" "$BAK/sysauth.ut"
[ -f "$STATIC_DIR/login.css" ] && cp -a "$STATIC_DIR/login.css" "$BAK/login.css"
log "backup -> $BAK"

# ---------------------------------------------------------------------------
# 1) Install the MaoFan-styled login page into the active (carbon) theme.
# ---------------------------------------------------------------------------
mkdir -p "$TPL_DIR" "$STATIC_DIR"
cp -f "$STAGE/sysauth.ut" "$TPL_DIR/sysauth.ut"
cp -f "$STAGE/login.css"  "$STATIC_DIR/login.css"
cp -f "$STAGE/cat-logo.svg" "$STATIC_DIR/cat-logo.svg"
log "login page installed (sysauth.ut, login.css, cat-logo.svg)"

# ---------------------------------------------------------------------------
# 2) Widen LuCI's session cookie path from /cgi-bin/luci to / so the browser
#    also sends it to /cgi-bin/flux-api. HttpOnly + SameSite=strict retained.
#    Idempotent: only patches the first occurrence if still unpatched.
# ---------------------------------------------------------------------------
if grep -qF 'path=${build_url()}' "$DISPATCHER" 2>/dev/null; then
  sed -i 's#path=${build_url()}#path=/#g' "$DISPATCHER"
  log "dispatcher.uc cookie path widened to /"
elif grep -qF 'path=/;' "$DISPATCHER" 2>/dev/null; then
  log "dispatcher.uc already patched (path=/ present)"
else
  log "WARNING: dispatcher.uc cookie pattern not recognized — manual check needed"
fi

# ---------------------------------------------------------------------------
# 3) Inject the auth gate at the top of the flux-api CGI (right after shebang).
#    Validates sysauth_http/sysauth_https cookie via ubus session get.
#    Idempotent via a marker comment.
# ---------------------------------------------------------------------------
if [ -f "$CGI" ] && ! grep -q "FLUX_AUTH_GATE_V1" "$CGI"; then
  # Splice the snippet in right after the shebang line (line 1).
  head -n 1 "$CGI" > "$CGI.new"
  cat "$STAGE/auth-gate.snippet" >> "$CGI.new"
  tail -n +2 "$CGI" >> "$CGI.new"
  mv -f "$CGI.new" "$CGI"
  chmod +x "$CGI"
  log "flux-api auth gate injected"
else
  log "flux-api auth gate already present or CGI missing (skipped)"
fi

# ---------------------------------------------------------------------------
# 4) Upload updated flux.js (contains 401 -> login redirect).
# ---------------------------------------------------------------------------
if [ -f "$STAGE/flux.js" ]; then
  cp -f "$STAGE/flux.js" /www/luci-static/flux/js/flux.js
  log "flux.js updated"
fi

# ---------------------------------------------------------------------------
# 5) Clear LuCI caches and restart web server.
# ---------------------------------------------------------------------------
rm -f /tmp/luci-indexcache* /tmp/luci-modulecache/* 2>/dev/null || true
/etc/init.d/uhttpd restart >/dev/null 2>&1 || true
log "caches cleared, uhttpd restarted"

log "DONE. Backup kept at $BAK"
