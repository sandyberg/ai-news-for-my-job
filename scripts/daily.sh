#!/bin/zsh
# Daily AI news run (launchd, 7am): refresh data, publish to the artifact, notify.
# Log: data/logs/<date>.log
# Keep the Mac awake until the run finishes (it takes a few minutes). Without this, a Mac that wakes briefly at 7:00
# goes back to sleep seconds later and the run freezes until someone opens it.
[ -z "$AI_NEWS_AWAKE" ] && AI_NEWS_AWAKE=1 exec /usr/bin/caffeinate -i -s /bin/zsh "$0" "$@"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
unset ANTHROPIC_API_KEY
export CLAUDE_CODE_ARTIFACT=1   # enables the claude-artifacts tools used to publish
cd "${0:A:h}/.." || exit 1
mkdir -p data/logs
LOG="data/logs/$(date +%F).log"
exec >>"$LOG" 2>&1
echo "=== $(date) start"

notify() { osascript -e "display notification \"$1\" with title \"AI News for My Job\"" >/dev/null 2>&1 }

# Every profile with "daily": true in profiles/<id>/profile.json
PROFILES=($(node -e 'const fs=require("fs");for(const d of fs.readdirSync("profiles")){try{if(require("./profiles/"+d+"/profile.json").daily)console.log(d)}catch{}}'))
summary=()
for P in $PROFILES; do
  export PROFILE=$P
  echo "--- profile $P"
  if ! npm run --silent refresh; then
    echo "refresh failed; retrying enrich once"
    npm run --silent enrich && npm run --silent group && npm run --silent articles && npm run --silent audio && npm run --silent export || { summary+=("$P: refresh failed"); continue; }
  fi
  scripts/publish.sh > data/logs/publish-$P.out 2>&1
  cat data/logs/publish-$P.out
  if ! grep -q "^PUBLISHED all\|^PUBLISHED nothing" data/logs/publish-$P.out; then summary+=("$P: publish failed"); continue; fi
  summary+=("$(node -e 'const f="./data/'"$P"'/enriched/'"$(date +%F)"'.json";let n=0,t=0;try{const d=require(f);t=d.length;n=d.filter(i=>i.score>=3).length}catch{}process.stdout.write((process.argv[1]==="mitch"?"":process.argv[1]+": ")+(n?`${n} new signal item${n>1?"s":""} (${t} new today)`:"nothing new worth reading"))' $P)")
done
MSG="${(j:; :)summary}"
notify "$MSG"
echo "$MSG"
[[ "$MSG" == *failed* ]] && exit 1
echo "=== $(date) done"
