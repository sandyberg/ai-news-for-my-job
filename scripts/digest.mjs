// Build the briefing (headline, 3-5 cited bullets, one "try this") from the top enriched items.
// Usage: node scripts/digest.mjs [date] -> data/digest/<date>.json
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { runPrompt } from "./llm.mjs";
import { DATA } from "./paths.mjs";
import { mkdirSync } from "node:fs";

const date = process.argv[2] || new Date().toLocaleDateString("en-CA");
mkdirSync(DATA + "digest", { recursive: true });
const items = JSON.parse(readFileSync(DATA + `enriched/${date}.json`, "utf8"));
// Daily: today's new items. Use score 3+; on a thin day drop to 2+; if nothing, publish a quiet-day briefing.
let top = items.filter((i) => i.score >= 3);
if (top.length < 3) top = items.filter((i) => i.score >= 2);
top = top.sort((a, b) => b.score - a.score).slice(0, 30);
if (!top.length) {
  const out = { id: date, date, generatedAt: new Date().toISOString(), itemCount: items.length, considered: 0, badCitations: 0,
    headline: `Quiet day: ${items.length} new items, none worth your time.`, bullets: [], try_this: null };
  writeFileSync(DATA + `digest/${date}.json`, JSON.stringify(out, null, 2));
  console.log(out.headline); process.exit(0);
}
// Skip when the chosen items haven't changed since the last briefing (re-runs, quiet days).
const key = createHash("sha1").update(top.map((i) => i.id).sort().join(",")).digest("hex");
const prevPath = DATA + `digest/${date}.json`;
if (existsSync(prevPath) && JSON.parse(readFileSync(prevPath, "utf8")).inputKey === key) { console.log("digest: unchanged input, skipped"); process.exit(0); }
const input = JSON.stringify(top.map(({ id, title, sourceName, topic, summary, so_what, score }) => ({ id, title, source: sourceName, topic, summary, so_what, score })));

const d = await runPrompt("digest", input);
const known = new Set(top.map((t) => t.id));
// Guardrail: drop citations to ids that weren't in the input (and report them; the evals check this too).
let bad = 0;
for (const b of d.bullets) { const before = b.item_ids.length; b.item_ids = b.item_ids.filter((x) => known.has(x)); bad += before - b.item_ids.length; }
if (!known.has(d.try_this.item_id)) bad++;
const out = { id: date, date, generatedAt: new Date().toISOString(), itemCount: items.length, considered: top.length, badCitations: bad, inputKey: key, ...d };
writeFileSync(DATA + `digest/${date}.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
