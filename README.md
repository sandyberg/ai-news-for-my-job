# AI News for My Job

A daily AI news page tuned to one person's job. It collects from feeds, GitHub releases, arXiv and Hacker News,
has Claude score every item for relevance to *your* role and explain why it matters to you, groups related items
(a tool's five releases become one card), and publishes the result to a private [Claude artifact](https://claude.ai) page
where you can read articles in place, mark them read, vote Useful / Not for me, and ask questions about the news.

It started as a QA engineer's feed for AI testing and evals, and now works for any role: there are sample
profiles for a product manager, an engineering manager and a software engineer.

## How it works

```
sources.json ──collect──> raw items ──enrich (Claude)──> summary, "so what", topic, score 0-5
                                    ──group (Claude)───> same-thing items joined into one card
                                    ──articles─────────> readable text for items scoring 3+
                                    ──export───────────> small JSON files ──publish──> your private artifact page
```

- **One profile per person** in `profiles/<id>/`: `profile.md` (who you are and what matters to you; it drives the
  scoring, stays on your machine and is never published), `profile.json` (topics, page text, artifact link) and `sources.json`.
- **Claude calls run on your own Claude Code login** (headless `claude -p`, no tools). No API key needed.
- **The page** (`artifact/index.html`) is the same for every profile. It stores only your own read marks and votes,
  privately, in the artifact's database.

## Requirements

- [Claude Code](https://claude.com/claude-code), logged in, with access to Claude artifacts (used to publish the page).
- Node.js 20 or later.
- macOS for the optional 7am daily run (launchd). Everything else is plain Node and should run anywhere.

## Get started

```sh
git clone <this repo> && cd ai-news-for-my-job
npm install
claude
> /ai-news-setup
```

`/ai-news-setup` interviews you about your job, writes your profile and topics, picks and checks sources from
`sources-catalog.json` (53 verified sources tagged by role), runs a first collection, asks you to check the
top- and bottom-scored items, and publishes your page. To refresh by hand later:

```sh
PROFILE=<id> npm run refresh        # collect, score, group, extract articles, export
PROFILE=<id> scripts/publish.sh     # publish changed files to your page
scripts/install-daily.sh            # optional: run every profile with "daily": true at 7am
```

**Audio briefing (optional):** add `"audio": { "kokoroVoice": "af_heart" }` to your `profile.json` and each refresh
also writes a 3-5 minute spoken briefing of the day's top stories. On macOS an .m4a is saved to iCloud Drive › AI News
for My Job, which plays with the screen locked; the page also gets a Listen button that reads the script with your
device's own voice. For a natural-sounding file, run `scripts/setup-voice.sh` once: it installs
[Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), an open-weight voice model that runs locally (~350 MB, needs
`uv`). Without it, the macOS `say` voice is used. Other Kokoro voices: af_bella, am_michael, bm_george and more.

After a week or so of voting on the page, `/ai-news-tune` compares your votes with the scores, suggests profile
and source changes, keeps only the ones that measurably help, and turns your votes into eval labels.

## Evals

The prompts are tested with [promptfoo](https://promptfoo.dev) through the same Claude call the pipeline uses:

```sh
npm run eval            # scoring calibration, faithfulness, topics (12 labelled items) + grouping recall/precision
npm run eval:audio      # audio script: every claim grounded in its cited items, length, written for listening
PROFILE=mitch node evals/smoke.cjs /tmp/shots   # Playwright smoke test of the page (npx playwright install chromium first)
```

Test items live in `evals/fixtures/`, so the evals run the same on a fresh clone.

## Privacy and content

- `profile.md`, `data/` (collected text, your state) and `out/` (generated page data) are gitignored.
- The page shows the opening of each article (about 2,000 words, text only) for personal reading, always with a link
  to the original. It is published to an artifact that starts private to you; think before sharing it widely.
- Sharing a page is done from the artifact on claude.ai. Each viewer's read marks and votes are private to them.

## Layout

| Path | What |
|---|---|
| `profiles/<id>/` | one person's profile, topics and sources (`sample-pm`, `sample-em`, `sample-engineer` are examples) |
| `scripts/` | pipeline steps, `publish.sh`, `daily.sh`, `tune.mjs`, source checks |
| `prompts/` | the Claude prompts (enrich, group, digest) |
| `artifact/index.html` | the page |
| `evals/` | promptfoo configs, golden labels, fixtures, page smoke test |
| `.claude/skills/` | `/ai-news-setup`, `/ai-news-refresh`, `/ai-news-tune` |
