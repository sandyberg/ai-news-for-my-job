// Try every source in a sources.json and report which work and how much recent content each has. Writes nothing.
// Usage: node scripts/check-sources.mjs <path/to/sources.json> [--json]
import { readFileSync } from "node:fs";
import { fromSource } from "./sources.mjs";
const file = process.argv[2];
if (!file) { console.error("usage: check-sources.mjs <sources.json> [--json]"); process.exit(2); }
const cfg = JSON.parse(readFileSync(file, "utf8"));
const cutoff = Date.now() - (cfg.lookbackDays || 14) * 864e5;
const res = await Promise.all(cfg.sources.map(async (src) => {
  try {
    const items = await fromSource(src, cutoff);
    const recent = items.filter((i) => { const t = Date.parse(i.published); return !Number.isFinite(t) || t >= cutoff; });
    return { id: src.id, ok: items.length > 0, fetched: items.length, recent: recent.length, sample: recent[0]?.title?.slice(0, 70) || items[0]?.title?.slice(0, 70) || "" , error: items.length ? null : "empty (no matching items right now)", empty: !items.length };
  } catch (e) { return { id: src.id, ok: false, error: String(e.message || e) }; }
}));
if (process.argv.includes("--json")) console.log(JSON.stringify(res, null, 1));
else for (const r of res) console.log(r.empty ? `EMPTY ${r.id.padEnd(24)} ${r.error}` : r.ok ? `ok    ${r.id.padEnd(24)} ${String(r.recent).padStart(3)} recent / ${String(r.fetched).padStart(3)}  ${r.sample}` : `FAIL  ${r.id.padEnd(24)} ${r.error}`);
const bad = res.filter((r) => !r.ok && !r.empty).length, empty = res.filter((r) => r.empty).length;
console.log(`${res.length - bad - empty}/${res.length} sources work, ${empty} empty, ${bad} failing`);
