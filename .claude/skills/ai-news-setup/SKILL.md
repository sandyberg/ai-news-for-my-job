---
name: ai-news-setup
description: Set up AI News for My Job for a new person or role - interview them about their job, write their profile and topics, pick and verify news sources, run a first refresh, calibrate scores with them, and publish their own private page. Use when someone wants their own AI news feed, a new profile, or to redo a profile (e.g. "set up AI news for a PM", "make me a feed", "/ai-news-setup").
---

# Set up a new AI News for My Job profile

One profile = one person (or one role being tried out). Everything for it lives in `profiles/<id>/`:
`profile.md` (who they are; drives relevance scoring; private, never published), `profile.json`
(topics, page title and text, artifact link, `daily`), `sources.json`. Scripts pick the profile with `PROFILE=<id>`.

Ground rules:
- Never invent facts about the person. If you don't know something, ask, or leave it out.
- No employer names, colleague names or anything they say is confidential in any file; "a mid-size B2B SaaS company" is enough.
- `profile.md` stays local: git ignores it (except the `sample-*` personas), and it is never published. Only `profile.json`'s title, topics, ask text and filter text are published.

## 1. Interview (one round, then one follow-up at most)

Ask these together (use AskUserQuestion where options fit, otherwise plain questions):
1. Role and level (e.g. senior PM, EM of 8, staff backend engineer, QA lead).
2. Domain: kind of company and product, and where AI touches their work today.
3. What decisions should this news help them make? (roadmap, tooling, hiring, career moves, what to learn)
4. More of: topics, kinds of evidence (studies, releases, essays), people or publications they already trust.
5. Less of: what they're tired of (hype, funding news, benchmark races, deep research...).
6. A short id (lowercase-with-dashes, e.g. `dana-pm`) and whether it should refresh daily on this Mac.

If a profile already exists for them, read it first and ask what to change instead.

## 2. Scaffold

```
node scripts/new-profile.mjs <id> --roles <closest of: pm, em, engineer, qa, designer> --title "AI News for <short role>"
```
It copies role-matching sources from `sources-catalog.json` (all verified) plus general AI news. It refuses to overwrite.

## 3. Write the profile

`profiles/<id>/profile.md`, in the same shape as `profiles/sample-pm/profile.md`:
who the reader is (2-4 sentences in their words), then **High value (score 4-5)** bullets, **Medium (2-3)**, **Low (0-1)**.
High-value bullets must be specific enough to separate a 5 from a 2. Remove the SAMPLE line.

`profiles/<id>/profile.json`:
- `topics`: 5-7, each `{id, label, desc}`. ids lowercase-with-dashes. `desc` is what Claude uses to file each item, so make them distinct; the last topic is the catch-all ("... and everything else").
- `ask.context` (who the ask box answers for), `ask.placeholder` (two example questions they'd really ask), `filterPlaceholder`.
- `role`, `title`. Leave `artifact` null for now.
- Optional `"articles": false` to skip in-page article text (use it if the page will be shared with many people: the extracted text is for personal reading).

## 4. Sources

Show them the picked source names and ask what to drop or add. For anything new:
- Prefer RSS/Atom feeds, GitHub releases (`https://github.com/<org>/<repo>/releases.atom`), arXiv queries, Hacker News searches. See `sources-catalog.json` for the shapes.
- Verify before adding: put candidates in a scratch sources file and run `node scripts/check-sources.mjs <file>`. Only add sources marked `ok`. Drop `FAIL`; drop `EMPTY` Hacker News queries unless they're clearly worth waiting for.
- Add verified new sources to `sources-catalog.json` with `roles`, so the next person benefits.
Aim for 12-25 sources with a mix of news, practitioners, releases and research. Then run
`node scripts/check-sources.mjs profiles/<id>/sources.json` and fix anything failing.

## 5. First run

```
export PROFILE=<id>
node scripts/collect.mjs && node scripts/enrich.mjs && node scripts/group.mjs && node scripts/articles.mjs && node scripts/export.mjs
```
The first run pulls the last 14 days, so it is the biggest (roughly 5-10 Claude calls).

## 6. Calibrate with them (this is the eval: don't skip it)

From `data/<id>/enriched/<date>.json`, show them:
- the 10 highest-scored items (title, score, so_what), and
- 5 random items scored 0-1.
Ask: which top items would you not read, and which low items would you? Then:
- If two or more are wrong, sharpen `profile.md` (usually the High/Low bullets), delete that day's enriched file, and re-run step 5 from `enrich`. At most two rounds.
- Save their verdicts in `profiles/<id>/golden.json` as `{ "items": [{ "id", "score": [min, max], "why" }] }` (same shape as `evals/golden.json`). These become their regression set.
Tell them the agreement you reached (e.g. "8 of 10 top items you'd read; 0 of 5 low items you'd want").

## 7. Their page

1. Publish `artifact/index.html` as a new artifact (publish_files, `as: "index.html"`, title = profile title, icon `news`).
2. Declare capabilities on it: `{"db": {}, "user": {}, "sample": {}}` (read/votes per viewer, and the ask box).
3. Write `artifact: {slug, url}` into `profiles/<id>/profile.json`, then `node scripts/export.mjs` (with PROFILE set).
4. `PROFILE=<id> scripts/publish.sh`. It publishes only changed files, in batches small enough to read in full before publishing.
5. Ask if they want a daily audio briefing (3-5 min, for walks or commutes). If yes, add `"audio": { "voice": "Samantha", "rate": 185 }` to `profile.json` and run `node scripts/audio.mjs` then `node scripts/export.mjs` before publishing.
6. If they want daily updates on this Mac, set `"daily": true`. The 7am job (`scripts/daily.sh`) refreshes every daily profile on this machine's Claude login, so say what that costs: a few Claude calls per profile per day. If the 7am job is not installed yet (`launchctl list | grep ai-news-for-my-job`), run `scripts/install-daily.sh`.

## 8. Hand-off

Give them: the page link, how many items and signal items it has, the calibration result, and how to share it.
Sharing happens from the artifact's page on claude.ai (this setup can't change who can see it). Each viewer's
"I've read this" and votes are private to them.
