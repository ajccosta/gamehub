#!/usr/bin/env bash
#
# Puts a TURN relay (coturn) on a Linux VM, for players whose phones can't
# reach each other directly (mobile data). Made for the Oracle Cloud Ubuntu VM
# that runs The High Way's lobby server; it runs beside it as its own systemd
# service, "gamehub-relay", and leaves everything else on the VM alone.
#
#   relay/deploy-relay.sh                  deploy to RELAY.host from src/ice.js
#   relay/deploy-relay.sh --status         is it up? recent log
#   relay/deploy-relay.sh --dry-run        print what it would run
#   relay/deploy-relay.sh --key file       SSH key (default ~/.ssh/thehighway-oracle.key)
#   relay/deploy-relay.sh --user name      SSH user (default ubuntu)
#
# The address, port and credentials come from RELAY in src/ice.js, so the
# browser and the relay always agree. Run it again after changing them.
#
# Ports: RELAY.port (TCP and UDP) and UDP MIN_PORT-MAX_PORT for relayed data.
# The script opens them in the VM's iptables; the Oracle console's security
# list needs ingress rules for the same ports.

set -euo pipefail

HUB="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
KEY="$HOME/.ssh/thehighway-oracle.key"
USER_NAME="ubuntu"
MODE="deploy"
MIN_PORT=49160
MAX_PORT=49200   # one port per relayed player, so about 40 at once

while [ $# -gt 0 ]; do
  arg="$1"; shift
  case "$arg" in
    --key) KEY="${1:?--key needs a file}"; shift ;;
    --user) USER_NAME="${1:?--user needs a name}"; shift ;;
    --status) MODE="status" ;;
    --dry-run) MODE="dry-run" ;;
    -h|--help) awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

read -r HOST PORT TURN_USER TURN_PASS < <(node --input-type=module -e "
  const { RELAY: r } = await import('file://$HUB/src/ice.js');
  console.log(r.host, r.port, r.username, r.credential);")

SSH=(ssh -o StrictHostKeyChecking=accept-new -i "$KEY" "$USER_NAME@$HOST")

if [ "$MODE" = "status" ]; then
  exec "${SSH[@]}" "systemctl --no-pager status gamehub-relay | head -5; echo; journalctl -u gamehub-relay --no-pager -n 20"
fi

REMOTE=$(cat <<EOF
set -euo pipefail
if ! command -v turnserver >/dev/null 2>&1; then
  echo "Installing coturn..."
  sudo apt-get update -qq
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq coturn >/dev/null
fi
# The package's own service would take the same port with its default config.
sudo systemctl disable --now coturn >/dev/null 2>&1 || true

# Oracle VMs sit behind 1:1 NAT: tell coturn its public address.
PRIVATE=\$(hostname -I | awk '{print \$1}')
sudo tee /etc/gamehub-relay.conf >/dev/null <<CONF
listening-port=$PORT
external-ip=$HOST/\$PRIVATE
min-port=$MIN_PORT
max-port=$MAX_PORT
realm=gamehub
lt-cred-mech
user=$TURN_USER:$TURN_PASS
fingerprint
# Games send little data: cap each session, and the relay as a whole.
max-bps=256000
bps-capacity=20000000
total-quota=$((MAX_PORT - MIN_PORT))
stale-nonce=600
# Only relay to the public internet, never into the VM's own network.
no-multicast-peers
no-loopback-peers
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=100.64.0.0-100.127.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
denied-peer-ip=::1
denied-peer-ip=fc00::-fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff
denied-peer-ip=fe80::-febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff
no-tls
no-dtls
no-cli
log-file=stdout
simple-log
CONF
sudo chmod 640 /etc/gamehub-relay.conf
sudo chgrp turnserver /etc/gamehub-relay.conf

open_port() {
  if ! sudo iptables -C INPUT -p \$1 --dport \$2 -j ACCEPT 2>/dev/null; then
    sudo iptables -I INPUT 1 -p \$1 --dport \$2 -j ACCEPT
  fi
}
open_port tcp $PORT
open_port udp $PORT
open_port udp $MIN_PORT:$MAX_PORT
if command -v netfilter-persistent >/dev/null 2>&1; then sudo netfilter-persistent save >/dev/null 2>&1 || true; fi

sudo tee /etc/systemd/system/gamehub-relay.service >/dev/null <<UNIT
[Unit]
Description=Game Hub TURN relay
After=network-online.target

[Service]
User=turnserver
Group=turnserver
ExecStart=/usr/bin/turnserver -c /etc/gamehub-relay.conf
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable gamehub-relay >/dev/null 2>&1
sudo systemctl restart gamehub-relay
sleep 2
systemctl is-active gamehub-relay
EOF
)

if [ "$MODE" = "dry-run" ]; then
  echo "# would run on $USER_NAME@$HOST:"
  echo "$REMOTE"
  exit 0
fi

echo "Setting up the relay on $HOST..."
state="$("${SSH[@]}" "bash -s" <<<"$REMOTE" | tail -1)"
if [ "$state" != "active" ]; then
  echo "The relay didn't stay up. Its log:" >&2
  "${SSH[@]}" "journalctl -u gamehub-relay --no-pager -n 30" >&2 || true
  exit 1
fi
echo "Running on $HOST:$PORT."
if nc -z -G 5 "$HOST" "$PORT" 2>/dev/null; then
  echo "Reachable from here (TCP)."
else
  echo "Not reachable from here yet: add ingress rules to the VM's security list in the Oracle console:" >&2
  echo "  TCP and UDP $PORT, and UDP $MIN_PORT-$MAX_PORT, from 0.0.0.0/0." >&2
fi
