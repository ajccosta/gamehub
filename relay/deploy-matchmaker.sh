#!/usr/bin/env bash
#
# Puts the hub's matchmaking server (relay/matchmaker-server.cjs, with the files in FILES below: a
# PeerJS server, the home screen's list of open rooms, pipes for players who
# can't link up any other way, players' notes, and friends) on the same Linux VM as the TURN relay.
# Players' browsers meet there to find each other's rooms before they link
# up directly. PeerJS's free server is blocked on some networks (eduroam), so
# the hub runs its own.
#
# It runs as its own systemd service, "gamehub-peer", on 127.0.0.1, and the
# VM's Caddy (which already serves The High Way's lobby over HTTPS) passes
# MATCHMAKER.path on to it. Everything else on the VM is left alone.
#
#   relay/deploy-matchmaker.sh             deploy to MATCHMAKER.host from src/ice.js
#   relay/deploy-matchmaker.sh --status    is it up? recent log
#   relay/deploy-matchmaker.sh --reports [days]  how players got through (src/link.js), last 7 days
#   relay/deploy-matchmaker.sh --feedback [days]  players' notes, last 180 days (all that are kept)
#   relay/deploy-matchmaker.sh --owner google:<id>  who may approve players' notes on the hub; none for nobody.
#                                          Your id is in what the hub's "Download my data" saves (signedInWith).
#                                          It's kept on the VM alone, in OWNER_FILE below, and restarts the server
#   relay/deploy-matchmaker.sh --dry-run   print what it would run
#   relay/deploy-matchmaker.sh --key file  SSH key (default ~/.ssh/thehighway-oracle.key)
#   relay/deploy-matchmaker.sh --user name SSH user (default ubuntu)
#
# Ports: TCP 443 (and 80, for Caddy's certificate) must be open in the Oracle
# console's security list.

set -euo pipefail

HUB="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
KEY="$HOME/.ssh/thehighway-oracle.key"
USER_NAME="ubuntu"
MODE="deploy"
LOCAL_PORT=9000
PEER_VERSION=1.0.2
DAYS=7
NOTE_DAYS=180
OWNER_FILE=/etc/gamehub-peer.env
# What the server is made of: a file here, and its name on the VM (known.json, made below, joins them).
FILES=(
  "relay/matchmaker-server.cjs server.cjs"
  "relay/network.cjs network.cjs"
  "relay/feedback.cjs feedback.cjs"
  "relay/shown.cjs shown.cjs"
  "relay/friends.cjs friends.cjs"
  "src/league.js league.mjs"
  "src/feedback-rules.js feedback-rules.mjs"
  "src/friends-rules.js friends-rules.mjs"
)

while [ $# -gt 0 ]; do
  arg="$1"; shift
  case "$arg" in
    --key) KEY="${1:?--key needs a file}"; shift ;;
    --user) USER_NAME="${1:?--user needs a name}"; shift ;;
    --status) MODE="status" ;;
    --reports) MODE="reports"; if [[ "${1:-}" =~ ^[0-9]+$ ]]; then DAYS="$1"; shift; fi ;;
    --feedback) MODE="feedback"; if [[ "${1:-}" =~ ^[0-9]+$ ]]; then NOTE_DAYS="$1"; shift; fi ;;
    --owner) MODE="owner"; OWNER="${1:?--owner needs google:<id>, or none}"; shift
      [[ "$OWNER" =~ ^(google:[0-9]{1,64}|none)$ ]] || { echo "--owner takes google:<id>, the digits from \"signedInWith\", or none" >&2; exit 2; } ;;
    --dry-run) MODE="dry-run" ;;
    -h|--help) awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

# The sign-in client id comes from src/accounts.js: the server checks Google's tokens are meant for it.
read -r HOST SITE PATH_ GOOGLE_ID < <(node --input-type=module -e "
  const { RELAY, MATCHMAKER: m } = await import('file://$HUB/src/ice.js');
  const { SIGN_INS: s } = await import('file://$HUB/src/accounts.js');
  console.log(RELAY.host, m.host, m.path, s.google.clientId || '-');")
[ "$GOOGLE_ID" = "-" ] && GOOGLE_ID=""

SSH=(ssh -o StrictHostKeyChecking=accept-new -i "$KEY" "$USER_NAME@$HOST")

if [ "$MODE" = "status" ]; then
  exec "${SSH[@]}" "systemctl --no-pager status gamehub-peer | head -5; echo; journalctl -u gamehub-peer --no-pager -n 20"
fi

# Each report is a line "report {json}" in the service's journal.
if [ "$MODE" = "reports" ]; then
  "${SSH[@]}" "journalctl -u gamehub-peer -o cat --no-pager --since '-$DAYS days' | sed -n 's/^report //p'" | node -e '
    const rows = require("fs").readFileSync(0, "utf8").split("\n").filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const tally = (title, key) => {
      const m = new Map();
      for (const r of rows) { const k = key(r); if (k) m.set(k, (m.get(k) || 0) + 1); }
      console.log(title);
      for (const [k, n] of [...m].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(5)}  ${k}`);
    };
    console.log(`${rows.length} joins in the last '"$DAYS"' days\n`);
    const device = r => `${r.mobile ? "phone" : "computer"}${r.net ? " on " + r.net : ""}`;
    tally("By device: how they got through", r => `${device(r).padEnd(22)} ${r.ok ? r.via + (r.mine ? " (" + r.mine + ")" : "") : r.gone ? "host gone" : "FAILED"}`);
    tally("\nFailures: what WebRTC found (ours | the host'"'"'s)", r => !r.ok && !r.gone && `${device(r).padEnd(22)} ${r.ice || "-"}: ${(r.local || []).join(" ")} | ${(r.remote || []).join(" ")}`);'
  exit 0
fi

# Players' notes are a file only root and the service can read, not a link someone put in its place
# (nofollow). show-feedback.mjs makes them safe to print.
if [ "$MODE" = "feedback" ]; then
  NOTES=/var/lib/private/gamehub-peer/feedback.jsonl
  "${SSH[@]}" "if sudo test -e $NOTES; then sudo dd if=$NOTES iflag=nofollow bs=64K status=none; fi" | node "$HUB/relay/show-feedback.mjs" "$NOTE_DAYS"
  exit 0
fi

# Only root can read or change who the owner is; systemd hands it to the service. The file is replaced whole.
if [ "$MODE" = "owner" ]; then
  LINE=""; [ "$OWNER" = "none" ] || LINE="OWNER=$OWNER"
  "${SSH[@]}" "set -e; printf '%s\n' '$LINE' | sudo install -m 600 -o root -g root /dev/stdin $OWNER_FILE.new; sudo mv $OWNER_FILE.new $OWNER_FILE
    sudo systemctl restart gamehub-peer; sleep 2; systemctl is-active gamehub-peer"
  exit 0
fi

MOVES=""
for f in "${FILES[@]}" "- known.json"; do
  MOVES+="sudo mv /tmp/gamehub-${f#* } /opt/gamehub-peer/${f#* }"$'\n'
done

REMOTE=$(cat <<EOF
set -euo pipefail
if ! command -v node >/dev/null 2>&1; then
  echo "Installing Node.js..."
  sudo apt-get update -qq
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq nodejs npm >/dev/null
fi
sudo mkdir -p /opt/gamehub-peer
cd /opt/gamehub-peer
if [ "\$(node -p "require('./node_modules/peer/package.json').version" 2>/dev/null)" != "$PEER_VERSION" ]; then
  echo "Installing peer@$PEER_VERSION..."
  sudo npm install --silent --no-audit --no-fund peer@$PEER_VERSION >/dev/null
fi
# express comes with peer.
$MOVES

sudo tee /etc/systemd/system/gamehub-peer.service >/dev/null <<UNIT
[Unit]
Description=Game Hub matchmaking (PeerJS) server
After=network-online.target

[Service]
DynamicUser=yes
WorkingDirectory=/opt/gamehub-peer
ExecStart=/usr/bin/env node /opt/gamehub-peer/server.cjs
# Players, ratings and tournaments are kept in /var/lib/gamehub-peer, and players' notes and friends beside them.
StateDirectory=gamehub-peer
Environment=NODE_ENV=production PORT=$LOCAL_PORT BASE=$PATH_ DATA=/var/lib/gamehub-peer/data.json GOOGLE_CLIENT_ID=$GOOGLE_ID
# OWNER, who may approve players' notes (--owner). Without the file, nobody.
EnvironmentFile=-$OWNER_FILE
Restart=always
RestartSec=3
TimeoutStopSec=5

[Install]
WantedBy=multi-user.target
UNIT
# It listens on every address, but the VM's iptables only let in what's allowed: Caddy reaches it on loopback.
sudo systemctl daemon-reload
sudo systemctl enable gamehub-peer >/dev/null 2>&1
sudo systemctl restart gamehub-peer

# Route the path to it in Caddy's site block for $SITE, once.
CF=/etc/caddy/Caddyfile
if ! grep -q "handle $PATH_/\*" \$CF; then
  sudo cp \$CF /tmp/Caddyfile.before-gamehub
  sudo awk -v site="$SITE {" -v route="  handle $PATH_/* {\n    reverse_proxy 127.0.0.1:$LOCAL_PORT\n  }" '
    \$0 == site { print; print route; next } { print }' /tmp/Caddyfile.before-gamehub | sudo tee \$CF >/dev/null
  if ! sudo caddy validate --config \$CF --adapter caddyfile >/dev/null 2>&1; then
    sudo cp /tmp/Caddyfile.before-gamehub \$CF
    echo "Caddy rejected the new route; left its config as it was." >&2
    exit 1
  fi
  sudo systemctl reload caddy
fi
sleep 2
curl -fsS http://127.0.0.1:$LOCAL_PORT$PATH_/ >/dev/null && curl -fsS http://127.0.0.1:$LOCAL_PORT$PATH_/lobbies >/dev/null && systemctl is-active gamehub-peer
EOF
)

if [ "$MODE" = "dry-run" ]; then
  echo "# would run on $USER_NAME@$HOST:"
  echo "$REMOTE"
  exit 0
fi

echo "Setting up the matchmaking server on $HOST..."
# The games and languages a note may name, worked out here: the server doesn't get the games.
KNOWN="$(node "$HUB/relay/known.mjs")"
for f in "${FILES[@]}"; do "${SSH[@]}" "cat > /tmp/gamehub-${f#* }" < "$HUB/${f%% *}"; done
"${SSH[@]}" "cat > /tmp/gamehub-known.json" <<<"$KNOWN"
state="$("${SSH[@]}" "bash -s" <<<"$REMOTE" | tail -1)"
if [ "$state" != "active" ]; then
  echo "The matchmaking server didn't stay up. Its log:" >&2
  "${SSH[@]}" "journalctl -u gamehub-peer --no-pager -n 30" >&2 || true
  exit 1
fi
echo "Running behind https://$SITE$PATH_/."
if curl -fsS -m 8 "https://$SITE$PATH_/" >/dev/null 2>&1; then
  echo "Reachable from here."
else
  echo "Not reachable from here yet: add ingress rules to the VM's security list in the Oracle console:" >&2
  echo "  TCP 80 and 443, from 0.0.0.0/0." >&2
fi
