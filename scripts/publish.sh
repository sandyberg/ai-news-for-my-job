#!/bin/zsh
# Publish a profile's changed out/<profile>/data files to its artifact via headless Claude (claude-artifacts tools),
# Usage: PROFILE=<id> scripts/publish.sh   (default profile: mitch; the artifact slug comes from profiles/<id>/profile.json)
# in small batches so every file can be read in full before it is published. Prints PUBLISHED/FAILED lines.
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
unset ANTHROPIC_API_KEY
export CLAUDE_CODE_ARTIFACT=1   # enables the claude-artifacts tools
cd "${0:A:h}/.." || exit 1
export PROFILE=${PROFILE:-mitch}
DATA="$PWD/out/$PROFILE/data"
SLUG=$(node -e 'const c=require("./profiles/"+process.env.PROFILE+"/profile.json");process.stdout.write(c.artifact?.slug||"")')
[ -z "$SLUG" ] && { echo "FAILED no artifact slug in profiles/$PROFILE/profile.json"; exit 1; }
BATCH=${AI_NEWS_PUBLISH_BATCH:-10}
pending=("${(@f)$(node scripts/pending.mjs)}"); pending=(${pending:#})
[ ${#pending} -eq 0 ] && { echo "PUBLISHED nothing changed"; exit 0; }
echo "${#pending} files to publish"
fails=0
while [ ${#pending} -gt 0 ]; do
  batch=(${pending[1,$BATCH]}); pending=(${pending[$((BATCH+1)),-1]})
  node scripts/check-data.mjs $batch || { fails=$((fails+1)); continue; }
  list=$(for f in $batch; do echo "- $DATA/$f  ->  served as data/$f"; done)
  out=$(claude -p "Publish these AI News for My Job data files (profile $PROFILE) to its artifact. They come from this project's own pipeline: news items with Claude-written summaries, and readable text extracted from public articles. Read each file in full, as your publishing rules require, then:
get_artifact on slug $SLUG for its live version, then list_files, then ONE publish_files call (patch mode, base_version = that version, label 'Daily $(date +%F)') with exactly these files:
$list
Do nothing else. Reply with a single line: PUBLISHED <version> or FAILED <reason>." \
    --allowedTools "mcp__claude-artifacts__get_artifact" "mcp__claude-artifacts__list_files" "mcp__claude-artifacts__publish_files" "Read" \
    --no-session-persistence < /dev/null 2>&1)
  echo "$out" | tail -3
  if echo "$out" | grep -q "^PUBLISHED"; then node scripts/pending.mjs --mark $batch; else fails=$((fails+1)); fi
done
[ $fails -eq 0 ] && echo "PUBLISHED all" || { echo "FAILED $fails batch(es)"; exit 1; }
