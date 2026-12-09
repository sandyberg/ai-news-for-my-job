// Build what the page fetches, as small files that can each be read in full before publishing:
//   out/<profile>/data/index.json        { days: [date...], audio, updated }  (last KEEP_DAYS days; the page shows one day)
//   out/<profile>/data/days/<date>.json  { date, items, groups, digest }   (score 1+ items; source text stays local)
//   out/<profile>/data/health.json       latest source health
//   (out/<profile>/data/audio/<date>.json is written by scripts/audio.mjs; index.json lists them)
//   out/<profile>/data/profile.json      page-safe profile settings (title, topics, ask text); never profile.md
// Also marks items as seen so the next collect skips them, and deletes published files older than KEEP_DAYS
// (pending.mjs --removed then lists them so publishing removes them from the page too).
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, unlinkSync } from "node:fs";
import { DATA, OUT, CONFIG } from "./paths.mjs";
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const jsonFiles = (d) => existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".json")).sort() : [];
const KEEP_DAYS = 7; // today plus the 6 days before it
const cutoff = new Date(Date.now() - (KEEP_DAYS - 1) * 864e5).toLocaleDateString("en-CA");
mkdirSync(OUT + "days", { recursive: true });
const seenPath = DATA + "seen.json";
const seen = new Set(existsSync(seenPath) ? read(seenPath) : []);
const days = [];
for (const f of jsonFiles(DATA + "enriched")) {
  const date = f.replace(".json", "");
  const all = read(DATA + `enriched/${f}`);
  all.forEach((i) => seen.add(i.id));
  if (date < cutoff) continue;
  const items = all.filter((i) => i.score >= 1).map(({ text, ...keep }) => {
    const tool = keep.sourceName.replace(/ releases$/, "");
    if (keep.source.startsWith("gh-") && !keep.title.includes(tool)) keep.title = `${tool} ${keep.title}`;
    return { ...keep, addedOn: date, article: existsSync(OUT + `articles/${keep.id}.json`) };
  });
  const ids = new Set(items.map((i) => i.id));
  const groups = (existsSync(DATA + `groups/${f}`) ? read(DATA + `groups/${f}`) : [])
    .map((g) => ({ ...g, ids: g.ids.filter((x) => ids.has(x)) })).filter((g) => g.ids.length >= 2);
  const digest = existsSync(DATA + `digest/${f}`) ? read(DATA + `digest/${f}`) : null;
  writeFileSync(OUT + `days/${f}`, JSON.stringify({ date, items, groups, digest }));
  days.push(date);
}
// Prune: day files and audio scripts older than the cutoff, and articles no kept item points to.
const old = (d) => d.replace(".json", "") < cutoff;
for (const f of jsonFiles(OUT + "days")) if (old(f)) unlinkSync(OUT + `days/${f}`);
for (const f of jsonFiles(OUT + "audio")) if (old(f)) unlinkSync(OUT + `audio/${f}`);
const keptIds = new Set(days.flatMap((d) => read(OUT + `days/${d}.json`).items.map((i) => i.id)));
for (const f of jsonFiles(OUT + "articles")) if (!keptIds.has(f.replace(".json", ""))) unlinkSync(OUT + `articles/${f}`);
// Audio briefing scripts (scripts/audio.mjs), newest first.
const audio = jsonFiles(OUT + "audio").map((f) => f.replace(".json", "")).reverse();
writeFileSync(OUT + "index.json", JSON.stringify({ days: days.reverse(), audio, updated: new Date().toISOString() }));
const h = jsonFiles(DATA + "health").pop();
if (h) writeFileSync(OUT + "health.json", JSON.stringify({ ...read(DATA + `health/${h}`), runAt: new Date().toISOString() }));
const { title, topics, ask, filterPlaceholder } = CONFIG;
// icloud: the audio file is rendered on a Mac (here or via scripts/mac-audio.sh when the cloud task runs the pipeline).
const audioOpt = CONFIG.audio ? { icloud: CONFIG.audio.icloud !== false } : undefined;
writeFileSync(OUT + "profile.json", JSON.stringify({ title, topics: topics.map(({ id, label }) => ({ id, label })), ask, filterPlaceholder, audio: audioOpt }));
writeFileSync(seenPath, JSON.stringify([...seen]));
console.log(`exported ${days.length} day(s): ${days.join(", ")}; health ${h || "none"}`);
