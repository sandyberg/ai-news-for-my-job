---
name: ai-news-refresh
description: Refresh the AI News for My Job page - collect new items, triage and group them with Claude, extract article text, publish to the artifact, and optionally run the promptfoo evals. Use when asked to refresh, update or run the AI news page.
---

0. The daily 7am launchd job (`scripts/daily.sh`) normally does all this; use this skill for an on-demand run.
1. Run `npm run refresh` in the project root. If enrich reports failed batches, run `npm run enrich` again, then `npm run group && npm run articles && npm run export`.
2. Run `scripts/publish.sh`. It publishes only changed files, in batches small enough to be read in full. If `index.html` changed, publish it yourself with publish_files (patch mode).
3. If asked for evals (or it's the weekly run), `npm run eval` and report pass/fail per metric. Never edit golden.json labels to make a test pass.
4. Report: new items, signal items (score 3+), groups, failing sources, and the page link (`artifact.url` in `profiles/<id>/profile.json`). Use `PROFILE=<id>` throughout; default `mitch`.
