// Validate files before publishing: shapes, ids, and that article blocks are plain text only.
// Usage: node scripts/check-data.mjs <file under artifact/data> ...
import { readFileSync } from "node:fs";
import { OUT } from "./paths.mjs";
const root = OUT;
const fail = (m) => { console.error("check-data FAILED:", m); process.exit(1); };
const HEX = /^[0-9a-f]{16}$/;
for (const f of process.argv.slice(2)) {
  let j; try { j = JSON.parse(readFileSync(root + f, "utf8")); } catch (e) { fail(`${f}: ${e.message}`); }
  if (f === "index.json") { if (!Array.isArray(j.days) || ![...j.days, ...(j.audio || [])].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))) fail(f); }
  else if (f === "health.json") { if (!Array.isArray(j.sources)) fail(f); }
  else if (f === "profile.json") { if (!j.title || !Array.isArray(j.topics) || !j.topics.every((t) => /^[a-z0-9-]+$/.test(t.id) && t.label)) fail(f); }
  else if (f.startsWith("days/")) {
    if (!j.items.every((i) => HEX.test(i.id) && i.title && /^https:\/\//.test(i.url))) fail(`${f} items`);
    const ids = new Set(j.items.map((i) => i.id));
    if (!j.groups.every((g) => g.ids.length >= 2 && g.ids.every((x) => ids.has(x)))) fail(`${f} groups`);
  } else if (f.startsWith("articles/")) {
    if (!HEX.test(j.id) || !j.ok || !j.blocks.every((b) => ["h", "p", "li", "pre", "q"].includes(b.t) && typeof b.x === "string")) fail(f);
  } else if (f.startsWith("audio/")) {
    const str = (x) => typeof x === "string" && x.length > 0;
    if (!/^audio\/\d{4}-\d{2}-\d{2}\.json$/.test(f) || !str(j.title) || !str(j.intro) || !str(j.outro) ||
      !j.segments.every((s) => str(s.text) && s.item_ids.length && s.item_ids.every((x) => HEX.test(x)))) fail(f);
  } else fail(`unexpected file ${f}`);
}
console.log(`check-data ok: ${process.argv.length - 2} files`);
