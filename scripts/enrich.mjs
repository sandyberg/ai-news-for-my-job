// Triage raw items with Claude: summary, so-what, topic, relevance score, tags.
// Usage: node scripts/enrich.mjs [date]   (defaults to today) -> data/enriched/<date>.json
// Re-running resumes: items already enriched are skipped.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { DATA } from "./paths.mjs";
import { runPrompt } from "./llm.mjs";

const date = process.argv[2] || new Date().toLocaleDateString("en-CA");
const rawFile = DATA + `raw/${date}.json`;
const raw = existsSync(rawFile) ? JSON.parse(readFileSync(rawFile, "utf8")) : [];
mkdirSync(DATA + "enriched", { recursive: true });
const outPath = DATA + `enriched/${date}.json`;
const done = existsSync(outPath) ? JSON.parse(readFileSync(outPath, "utf8")) : [];
const doneIds = new Set(done.map((d) => d.id));
const todo = raw.filter((r) => !doneIds.has(r.id));
const BATCH = 20, PAR = 3;
if (!existsSync(outPath)) writeFileSync(outPath, "[]"); // a day with no new items still gets a file

const batches = [];
for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
console.log(`${todo.length} items to enrich in ${batches.length} batches`);

let next = 0, failed = 0;
async function worker() {
  while (next < batches.length) {
    const n = next++, batch = batches[n], t0 = Date.now();
    const input = JSON.stringify(batch.map(({ id, title, sourceName, published, text }) => ({ id, title, source: sourceName, published, text })));
    try {
      const res = await runPrompt("enrich", input);
      const byId = new Map(res.items.map((x) => [x.id, x]));
      let ok = 0;
      for (const b of batch) {
        const e = byId.get(b.id);
        if (e) { ok++; done.push({ ...b, topic: e.topic, summary: e.summary, so_what: e.so_what, score: e.score, tags: e.tags }); }
      }
      writeFileSync(outPath, JSON.stringify(done, null, 2)); // save as we go
      console.log(`  batch ${n + 1}/${batches.length}: ${ok}/${batch.length} ok, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    } catch (e) { failed++; console.log(`  batch ${n + 1} FAILED: ${e.message}`); }
  }
}
await Promise.all(Array.from({ length: PAR }, worker));
console.log(`done: ${done.length} enriched, ${failed} failed batches`);
if (failed) process.exitCode = 1;
