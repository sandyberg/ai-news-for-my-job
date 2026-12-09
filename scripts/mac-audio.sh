#!/bin/zsh
# Mac side of the cloud setup: turn the cloud task's audio scripts into audio files in iCloud Drive.
# The cloud task writes out/<profile>/data/audio/<date>.json into the private data repo; this pulls it and renders
# any of the last 3 days that has a script but no audio yet (Kokoro voice, no Claude calls). Cheap to run often:
# launchd runs it every 30 minutes and at login (scripts/install-audio.sh), so it catches up whenever the Mac is awake.
[ -z "$AI_NEWS_AWAKE" ] && AI_NEWS_AWAKE=1 exec /usr/bin/caffeinate -i -s /bin/zsh "$0" "$@"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
cd "${0:A:h}/.." || exit 1
DATA_REPO="${AI_NEWS_DATA_REPO:-$HOME/ai-news-for-my-job-data}"
mkdir -p data/logs
exec >>"data/logs/audio-$(date +%F).log" 2>&1
git -C "$DATA_REPO" pull -q --ff-only || { echo "$(date +%T) pull failed"; exit 1; }
for P in $(node -e 'const fs=require("fs");for(const d of fs.readdirSync("profiles")){try{const c=require("./profiles/"+d+"/profile.json");if(c.daily&&c.audio)console.log(d)}catch{}}'); do
  mkdir -p "out/$P/data/audio" "data/$P/audio"
  rsync -a "$DATA_REPO/out/$P/data/audio/" "out/$P/data/audio/" 2>/dev/null || continue
  for d in $(date +%F) $(date -v-1d +%F) $(date -v-2d +%F); do
    [ -f "out/$P/data/audio/$d.json" ] && [ ! -f "data/$P/audio/$d.m4a" ] || continue
    echo "$(date +%T) $P $d: rendering"
    PROFILE=$P node scripts/audio.mjs --render-only "$d" && \
      osascript -e "display notification \"Today's audio briefing is in iCloud Drive\" with title \"AI News for My Job\"" >/dev/null 2>&1
  done
done
