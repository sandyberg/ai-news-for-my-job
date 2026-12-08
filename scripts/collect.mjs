// Fetch every source in sources.json, normalise to one item shape, drop old and already-seen items.
// Writes data/raw/<date>.json (new items) and data/health/<date>.json (per-source status).
// No dependencies: Node 20+ fetch and a small tolerant XML reader.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";

import { DATA, PDIR } from "./paths.mjs";
import { fromSource } from "./sources.mjs";
const idFor = (url) => createHash("sha1").update(url.replace(/[?#].*$/, "").replace(/\/$/, "")).digest("hex").slice(0, 16);
const cfg = JSON.parse(readFileSync(PDIR + "sources.json", "utf8"));
const today = new Date().toLocaleDateString("en-CA");
const cutoff = Date.now() - cfg.lookbackDays * 864e5;
const seenPath = DATA + "seen.json";
const seen = new Set(existsSync(seenPath) ? JSON.parse(readFileSync(seenPath, "utf8")) : []);

const health = [];
const out = [];
const batchSeen = new Set();
await Promise.all(cfg.sources.map(async (src) => {
  const t0 = Date.now();
  try {
    const items = await fromSource(src, cutoff);
    let kept = 0;
    for (const i of items) {
      if (!i.url || !i.title) continue;
      const ts = Date.parse(i.published);
      if (Number.isFinite(ts) && ts < cutoff) continue;
      const id = idFor(i.url);
      if (seen.has(id) || batchSeen.has(id)) continue;
      batchSeen.add(id);
      out.push({ id, source: src.id, sourceName: src.name, group: src.group, ...i,
        published: Number.isFinite(ts) ? new Date(ts).toISOString() : null });
      kept++;
    }
    health.push({ id: src.id, name: src.name, ok: true, fetched: items.length, kept, ms: Date.now() - t0 });
  } catch (e) {
    health.push({ id: src.id, name: src.name, ok: false, error: String(e.message || e), ms: Date.now() - t0 });
  }
}));

mkdirSync(DATA + "health", { recursive: true }); mkdirSync(DATA + "raw", { recursive: true });
// Append to today's file: a second run the same day must not erase the first run's items.
const rawPath = DATA + `raw/${today}.json`;
const prior = existsSync(rawPath) ? JSON.parse(readFileSync(rawPath, "utf8")) : [];
const priorIds = new Set(prior.map((i) => i.id));
writeFileSync(rawPath, JSON.stringify([...prior, ...out.filter((i) => !priorIds.has(i.id))], null, 2));
writeFileSync(DATA + `health/${today}.json`, JSON.stringify({ date: today, sources: health }, null, 2));
console.log(`${out.length} new items from ${health.filter((h) => h.ok).length}/${health.length} sources`);
for (const h of health.sort((a, b) => a.id.localeCompare(b.id))) console.log(h.ok ? `  ok   ${h.id}: ${h.kept}/${h.fetched}` : `  FAIL ${h.id}: ${h.error}`);
