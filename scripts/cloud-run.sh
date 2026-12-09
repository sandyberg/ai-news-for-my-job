#!/bin/bash
# Entry point for the daily cloud scheduled task (Claude Code on the web). Two steps around the publish:
#   scripts/cloud-run.sh refresh   load state from the private data repo, run the pipeline for every daily profile,
#                                  and print the files each profile needs published (PUBLISH <profile> <slug> <file>...)
#   (the cloud session publishes those files with its Artifact tool, reading each one in full first)
#   scripts/cloud-run.sh save <profile> <file>...   record those files as published (repeat per profile)
#   scripts/cloud-run.sh unsave <profile> <file>... after removing files listed on a REMOVE line (days older than 7)
#   scripts/cloud-run.sh push      copy state back to the data repo, commit and push
# State lives in a private repo checked out beside this one (AI_NEWS_DATA_REPO, default ../ai-news-for-my-job-data):
# data/<id>/, out/<id>/ and profiles/<id>/profile.md, all gitignored here. Audio files are rendered on the Mac
# (scripts/mac-audio.sh): the cloud has no iCloud Drive, so it only writes the audio script.
set -uo pipefail
export TZ=America/Los_Angeles   # the pipeline names files by local date; cloud machines run in UTC
export AI_NEWS_RENDER=0          # write the audio script only; the Mac renders it (scripts/mac-audio.sh)
CODE="$(cd "$(dirname "$0")/.." && pwd)"
DATA_REPO="${AI_NEWS_DATA_REPO:-$CODE/../ai-news-for-my-job-data}"
cd "$CODE"
# Copy a directory's contents over another (tar: the cloud image has no rsync). Extra args are tar --exclude patterns.
overlay() { local from="$1" to="$2"; shift 2; mkdir -p "$to"; local ex=(); for e in "$@"; do ex+=(--exclude "$e"); done
  tar -C "$from" ${ex[@]+"${ex[@]}"} -cf - . | tar -C "$to" -xf -; }
daily_profiles() { node -e 'const fs=require("fs");for(const d of fs.readdirSync("profiles")){try{if(require("./profiles/"+d+"/profile.json").daily)console.log(d)}catch{}}'; }

case "${1:-}" in
refresh)
  [ -d "$DATA_REPO/.git" ] || { echo "FAILED no data repo at $DATA_REPO"; exit 1; }
  npm ci --omit=dev --silent --no-audit --no-fund || { echo "FAILED npm ci"; exit 1; }
  mkdir -p data out
  { [ ! -d "$DATA_REPO/data" ] || overlay "$DATA_REPO/data" data; } && { [ ! -d "$DATA_REPO/out" ] || overlay "$DATA_REPO/out" out; } \
    || { echo "FAILED loading state from $DATA_REPO"; exit 1; }
  for f in "$DATA_REPO"/profiles/*/profile.md; do [ -f "$f" ] && cp "$f" "profiles/$(basename "$(dirname "$f")")/"; done
  for P in $(daily_profiles); do
    export PROFILE=$P
    echo "--- profile $P"
    if ! npm run --silent refresh; then
      echo "refresh failed; retrying from enrich once"
      npm run --silent enrich && npm run --silent group && npm run --silent articles && npm run --silent audio && npm run --silent export \
        || { echo "FAILED refresh for $P"; continue; }
    fi
    slug=$(node -e 'process.stdout.write(require("./profiles/'"$P"'/profile.json").artifact?.url||"")')
    gone=$(node scripts/pending.mjs --removed | tr '\n' ' ')
    [ -n "${gone// }" ] && echo "REMOVE $P $slug $gone"
    files=$(node scripts/pending.mjs | tr '\n' ' ')
    if [ -z "${files// }" ]; then echo "NOTHING-TO-PUBLISH $P"; continue; fi
    node scripts/check-data.mjs $files >/dev/null || { echo "FAILED check-data for $P"; continue; }
    echo "PUBLISH $P $slug $files"
    n=$(node -e 'const f="./data/'"$P"'/enriched/"+new Date().toLocaleDateString("en-CA")+".json";let t=0,s=0;try{const d=require(f);t=d.length;s=d.filter(i=>i.score>=3).length}catch{}console.log(s+" new signal items ("+t+" new today)")')
    echo "SUMMARY $P $n"
  done
  ;;
save)
  P="$2"; shift 2
  PROFILE=$P node scripts/pending.mjs --mark "$@" && echo "marked $# file(s) published for $P"
  ;;
unsave)
  P="$2"; shift 2
  PROFILE=$P node scripts/pending.mjs --unmark "$@" && echo "forgot $# removed file(s) for $P"
  ;;
push)
  overlay data "$DATA_REPO/data" '*.m4a' '*.wav' '*.aiff' logs tune && rm -rf "$DATA_REPO/out" && overlay out "$DATA_REPO/out" \
    || { echo "FAILED copying state to $DATA_REPO"; exit 1; }
  cd "$DATA_REPO" && git add -A && { git diff --cached --quiet && echo "state unchanged"; } || {
    git -c user.name="AI News cloud task" -c user.email="noreply@anthropic.com" commit -qm "Daily run $(TZ=America/Los_Angeles date +%F)" && git push -q origin HEAD:main && echo "PUSHED state"; }
  ;;
*) echo "usage: scripts/cloud-run.sh refresh | save|unsave <profile> <file>... | push"; exit 2 ;;
esac
