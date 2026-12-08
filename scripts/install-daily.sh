#!/bin/zsh
# Install (or reinstall) the 7am daily run as a launchd agent for this folder. macOS only.
# launchd, not cron: cron jobs can't read the login keychain, so `claude` would not be logged in.
# Run time: edit Hour/Minute in scripts/daily.plist.template, then run this again.
set -e
ROOT="${0:A:h:h}"
LABEL=local.ai-news-for-my-job.daily
DEST="$HOME/Library/LaunchAgents/$LABEL.plist"
mkdir -p "$ROOT/data/logs" "$HOME/Library/LaunchAgents"
sed "s|__ROOT__|$ROOT|g" "$ROOT/scripts/daily.plist.template" > "$DEST"
plutil -lint "$DEST" >/dev/null
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$DEST"
echo "Installed $DEST: runs $ROOT/scripts/daily.sh daily (profiles with \"daily\": true)."
echo "Run it now: launchctl kickstart gui/$(id -u)/$LABEL   Remove: launchctl bootout gui/$(id -u)/$LABEL && rm $DEST"
