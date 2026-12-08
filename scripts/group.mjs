// Group a day's related items (same tool's releases, same story across sources) into cards.
// Usage: node scripts/group.mjs [date] -> data/groups/<date>.json  [{ id, ids, label, summary, so_what }]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { runPrompt } from "./llm.mjs";
import { DATA } from "./paths.mjs";
const date = process.argv[2] || new Date().toLocaleDateString("en-CA");
const items = JSON.parse(readFileSync(DATA + `enriched/${date}.json`, "utf8")).filter((i) => i.score >= 1);
mkdirSync(DATA + "groups", { recursive: true });
const outPath = DATA + `groups/${date}.json`;
if (items.length < 2) { writeFileSync(outPath, "[]"); console.log("groups: 0 (too few items)"); process.exit(0); }

// Skip when the day's items haven't changed since the last grouping (re-runs, quiet days).
const key = createHash("sha1").update(items.map((i) => i.id).sort().join(",")).digest("hex");
const keyPath = DATA + `groups/.${date}.key`;
if (existsSync(outPath) && existsSync(keyPath) && readFileSync(keyPath, "utf8") === key) { console.log("groups: unchanged input, skipped"); process.exit(0); }
const input = JSON.stringify(items.map(({ id, title, sourceName, published, summary }) => ({ id, title, source: sourceName, published, summary })));
const res = await runPrompt("group", input);
// Guardrails: known ids only, each id in one group, groups of 2+.
const known = new Set(items.map((i) => i.id)), used = new Set();
const groups = [];
for (const g of res.groups) {
  const ids = g.ids.filter((x) => known.has(x) && !used.has(x));
  if (ids.length < 2) continue;
  ids.forEach((x) => used.add(x));
  groups.push({ id: `g-${date}-${groups.length + 1}`, ids, label: g.label, summary: g.summary, so_what: g.so_what });
}
writeFileSync(outPath, JSON.stringify(groups, null, 2));
writeFileSync(keyPath, key);
console.log(`groups: ${groups.length}, covering ${used.size} of ${items.length} items`);
for (const g of groups) console.log(`  ${g.label}  (${g.ids.length})`);
