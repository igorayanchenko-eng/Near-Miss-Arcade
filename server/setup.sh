#!/bin/bash
# Near Miss Arcade: makes the server keep the website up to date by itself. Run once as root. Safe to run again.
#   - every 3 minutes it looks at the GitHub repo, and puts a new version online only once it has arrived complete
#   - it installs the program for racing and accounts, and connects it to the website
#   - the accounts are kept in /var/lib/private/near-miss-race, away from the website. Running this again never touches them
# Everything is inside main(), so if this file itself arrives cut off, nothing runs.
set -euo pipefail

REPO=${REPO:-https://github.com/igorayanchenko-eng/Near-Miss-Arcade.git}
CADDYFILE=${CADDYFILE:-/etc/caddy/Caddyfile}

stop() { echo; echo "PROBLEM: $*"; echo "Copy this whole window into the chat."; exit 1; }

caddy_ok() { caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null 2>&1; }

# add one line under the line that starts the website's block. If Caddy doesn't accept it, put the file back
add_to_caddy() {
  cp "$CADDYFILE" "$CADDYFILE.before-$1"
  sed -i "0,/^[^#]*nearmissarcade\.com.*{[[:space:]]*\$/s//&\n    ${2//\//\\/}/" "$CADDYFILE"
  if ! grep -qF "$2" "$CADDYFILE" || ! caddy_ok; then
    cp "$CADDYFILE.before-$1" "$CADDYFILE"
    return 1
  fi
}

main() {
  umask 022
  [ "$(id -u)" = 0 ] || stop "this has to run on the server as root."
  [ -f "$CADDYFILE" ] || stop "Caddy isn't set up on this server, so nothing was changed."
  grep -q '^[^#]*/var/www/site' "$CADDYFILE" || stop "the website isn't served from /var/www/site, so nothing was changed."

  echo "1 of 4: installing what is needed (can take a minute)..."
  export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
  if ! command -v git >/dev/null || ! python3 -c "import websockets" 2>/dev/null; then
    apt-get update -qq
    apt-get install -y -qq git python3-websockets >/dev/null
  fi
  GIT_TERMINAL_PROMPT=0 timeout 60 git ls-remote --exit-code "$REPO" refs/heads/main >/dev/null \
    || stop "the server can't read the GitHub repo. Is it public? Nothing was changed."

  echo "2 of 4: installing the update program..."
  mkdir -p /opt/near-miss-race /opt/near-miss-site
  chmod 755 /opt/near-miss-race /opt/near-miss-site
  echo "$REPO" > /opt/near-miss-site/repo-address
  cat > /opt/near-miss-site/update.new <<'UPDATE_END'
#!/bin/bash
# Near Miss Arcade: puts the newest version from GitHub online. Runs every 3 minutes (near-miss-update.timer).
# See what it did with: journalctl -u near-miss-update
# It never runs anything from the repo as root. race.py runs as a locked-down user of its own.
set -euo pipefail
umask 022
HOME_DIR=/opt/near-miss-site; REPO_DIR=$HOME_DIR/repo; RELEASES=/var/www/near-miss-releases; LIVE=/var/www/site
RACE=/opt/near-miss-race/race.py
ADDRESS=$(cat $HOME_DIR/repo-address)
export GIT_TERMINAL_PROMPT=0 GIT_HTTP_LOW_SPEED_LIMIT=1000 GIT_HTTP_LOW_SPEED_TIME=30

[ -d $REPO_DIR ] || git init -q --bare $REPO_DIR
cd $REPO_DIR
new=$(git ls-remote --exit-code "$ADDRESS" refs/heads/main | cut -f1)
[[ $new =~ ^[0-9a-f]{40}$ ]]

# 1. the website
if [ "$(readlink $LIVE || true)" != "$RELEASES/$new" ]; then
  echo "New version ${new:0:8}, downloading"
  # git checks every file it receives, so a download that stops halfway ends here and the old site stays online
  git fetch -q --depth 1 "$ADDRESS" "$new"
  mkdir -p $RELEASES
  rm -rf $RELEASES/incoming; mkdir $RELEASES/incoming
  git archive "$new" site | tar -x --no-same-owner --strip-components=1 -C $RELEASES/incoming
  # never put a site online that is obviously broken
  for page in index.html downhill/index.html down-the-line/index.html; do
    tail -c 200 $RELEASES/incoming/$page | grep -qi '</html>' || { echo "$page is missing or cut off, so the old site stays online"; exit 1; }
  done
  [ -s $RELEASES/incoming/shared/three.min.js ] || { echo "The 3D library is missing, so the old site stays online"; exit 1; }
  [ -z "$(find $RELEASES/incoming ! -type f ! -type d)" ] || { echo "The site holds something that isn't a plain file, so the old site stays online"; exit 1; }
  rm -rf "${RELEASES:?}/$new"
  mv $RELEASES/incoming $RELEASES/$new
  before=$(readlink $LIVE || true)
  # the site is a link to one version. Switching the link happens in one step, so visitors never see half a site
  ln -sfn $RELEASES/$new $RELEASES/link
  if [ -d $LIVE ] && [ ! -L $LIVE ]; then
    [ ! -e $LIVE.before-github ] || mv $LIVE.before-github "$LIVE.before-github.$(date +%s)"
    mv $LIVE $LIVE.before-github            # the site that was uploaded by hand, kept just in case
  fi
  mv -T $RELEASES/link $LIVE
  echo "Version ${new:0:8} is online"
  # keep only this version and the one before
  for old in $RELEASES/*; do
    [ "$old" = "$RELEASES/$new" ] || [ "$old" = "$before" ] || rm -rf "$old"
  done
  git gc -q --prune=now || true
fi

# 2. the racing program, only when it changed. If the new one doesn't work, the old one comes back
git cat-file -e "$new:server/race.py" 2>/dev/null || git fetch -q --depth 1 "$ADDRESS" "$new"
git show "$new:server/race.py" > $RACE.new
# a program that crashed a few times in a row is otherwise refused by systemd, also when it is fixed
restart_race() { systemctl reset-failed near-miss-race 2>/dev/null || true; systemctl restart near-miss-race || true; }
answers() {
  for i in $(seq 20); do
    sleep 1
    python3 -I -c 'import socket; socket.create_connection(("127.0.0.1", 8765), 2)' 2>/dev/null \
      && sleep 2 && systemctl is-active --quiet near-miss-race && return
  done
  return 1
}
if ! cmp -s $RACE.new $RACE && ! cmp -s $RACE.new $RACE.bad; then
  echo "The racing program changed, restarting it"
  [ ! -f $RACE ] || cp $RACE $RACE.old
  mv $RACE.new $RACE
  restart_race
  if answers; then
    rm -f $RACE.bad
    echo "Racing is on"
  else
    mv $RACE $RACE.bad                      # remembered, so it isn't tried again every 3 minutes
    if [ -f $RACE.old ]; then cp $RACE.old $RACE; restart_race; fi
    echo "The new racing program didn't start, so the old one is back"
    exit 1
  fi
fi
rm -f $RACE.new
systemctl is-active --quiet near-miss-race || restart_race
UPDATE_END
  chmod 755 /opt/near-miss-site/update.new
  mv /opt/near-miss-site/update.new /opt/near-miss-site/update

  cat > /etc/systemd/system/near-miss-race.service <<'UNIT'
[Unit]
Description=Near Miss Arcade two-player racing
After=network.target
StartLimitIntervalSec=0

[Service]
ExecStart=/usr/bin/python3 -I /opt/near-miss-race/race.py
Restart=always
RestartSec=2
DynamicUser=yes
# the accounts are kept here (/var/lib/private/near-miss-race). Updates never touch it
StateDirectory=near-miss-race
StateDirectoryMode=0700
UMask=0077
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateDevices=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
MemoryMax=250M
CPUQuota=80%
LimitNOFILE=8192

[Install]
WantedBy=multi-user.target
UNIT
  cat > /etc/systemd/system/near-miss-update.service <<'UNIT'
[Unit]
Description=Near Miss Arcade: get the newest website from GitHub
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=0

[Service]
Type=oneshot
ExecStart=/opt/near-miss-site/update
TimeoutStartSec=600
UNIT
  cat > /etc/systemd/system/near-miss-update.timer <<'UNIT'
[Unit]
Description=Near Miss Arcade: look for a new website every 3 minutes

[Timer]
OnCalendar=*:0/3
RandomizedDelaySec=20

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --quiet near-miss-race near-miss-update.timer

  echo "3 of 4: getting the website from GitHub..."
  rm -f /opt/near-miss-race/race.py.bad
  if ! systemctl start near-miss-update; then
    journalctl -u near-miss-update -n 20 --no-pager || true
    stop "the first update didn't work."
  fi
  systemctl restart near-miss-race          # also when it was running already, so it gets the settings above

  echo "4 of 4: checking the website's settings..."
  grep -q "reverse_proxy /race " "$CADDYFILE" || add_to_caddy racing "reverse_proxy /race 127.0.0.1:8765" \
    || stop "I couldn't add racing to $CADDYFILE, so I put it back as it was. The website works and updates itself, but racing is off."
  # send files squeezed, so the games open faster on phones. If anything is wrong with it, the old settings stay
  grep -q "^[[:space:]]*encode " "$CADDYFILE" || add_to_caddy encode "encode zstd gzip" || true
  systemctl reload caddy
  systemctl start near-miss-update.timer

  sleep 2
  systemctl is-active --quiet caddy || stop "Caddy isn't running."
  systemctl is-active --quiet near-miss-race || stop "the racing program isn't running."
  [ -s /var/lib/private/near-miss-race/accounts.db ] || stop "the website and racing work, but accounts didn't start."
  systemctl is-active --quiet near-miss-update.timer || stop "the timer for updates isn't running."
  echo
  echo "ALL DONE. The website now updates itself from GitHub, and racing and accounts are on."
}

main
