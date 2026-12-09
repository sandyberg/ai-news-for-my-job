#!/bin/zsh
# For the cloud setup: install the Mac's audio-only job (scripts/mac-audio.sh, every 30 min and at login) and
# remove the old all-in-one 7am job, which the cloud scheduled task replaces. macOS only.
set -e
ROOT="${0:A:h:h}"
OLD=local.ai-news-for-my-job.daily LABEL=local.ai-news-for-my-job.audio
DEST="$HOME/Library/LaunchAgents/$LABEL.plist"
mkdir -p "$ROOT/data/logs" "$HOME/Library/LaunchAgents"
if launchctl print "gui/$(id -u)/$OLD" >/dev/null 2>&1; then
  launchctl bootout "gui/$(id -u)/$OLD" && rm -f "$HOME/Library/LaunchAgents/$OLD.plist" && echo "Removed the old 7am job ($OLD)."
fi
sed "s|__ROOT__|$ROOT|g" "$ROOT/scripts/audio.plist.template" > "$DEST"
plutil -lint "$DEST" >/dev/null
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$DEST"
echo "Installed $DEST: renders new audio briefings every 30 minutes and at login."
