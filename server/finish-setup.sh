#!/bin/bash
# One-time repair (6 Dec 2026): the first server's setup stopped before its last part because a ": " in one runcmd line
# made cloud-init skip the whole runcmd list. This does the same steps as runcmd in cloud-init.yaml; safe to run twice.
# On the server's recovery console, as root (typed without spaces because the iPad console's space key didn't work):
#   {curl,-fsSL,876lab.github.io/futures-radar/server/finish-setup.sh}|bash
set -e
[ "$(id -u)" = 0 ] || { echo "Run this as root."; exit 1; }
for f in /usr/local/bin/radar-tick /etc/systemd/system/radar.service /etc/systemd/system/radar.timer; do
  [ -f "$f" ] || { echo "Missing $f: the first part of the setup didn't run either. Recreate the server instead."; exit 1; }
done
id radar >/dev/null 2>&1 || useradd -m -s /bin/bash -c "Futures Radar jobs" radar
ufw default deny incoming
ufw default allow outgoing
ufw --force enable
systemctl disable --now ssh.socket ssh.service || true
sudo -u radar mkdir -p -m 700 /home/radar/.ssh
[ -f /home/radar/.ssh/radar_deploy ] || sudo -u radar ssh-keygen -q -t ed25519 -N "" -C "futures-radar server" -f /home/radar/.ssh/radar_deploy
grep -qs github.com /home/radar/.ssh/known_hosts || sudo -u radar sh -c 'ssh-keyscan -t ed25519 github.com >> /home/radar/.ssh/known_hosts 2>/dev/null'
key="$(cat /home/radar/.ssh/radar_deploy.pub)"
grep -qsF "$key" /etc/motd || printf '\nFutures Radar - copy this deploy key into GitHub (repo Settings > Deploy keys > Add, tick "Allow write access")\n\n%s\n\n' "$key" >> /etc/motd
systemctl daemon-reload
systemctl enable --now radar.timer
echo
echo "Setup finished. Firewall on, remote login off, jobs timer on. The deploy key for GitHub:"
echo
echo "$key"
echo
