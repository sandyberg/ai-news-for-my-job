// Daily audio briefing (opt-in per profile: "audio": { "voice": "Samantha", "rate": 185 } in profile.json).
// 1. Claude writes a 3-5 minute spoken script from the day's top cards (prompts/audio.md), citing item ids.
// 2. out/<id>/data/audio/<date>.json: the script, published with the page (the page speaks it with the phone's voice).
// 3. macOS `say` renders it to data/<id>/audio/<date>.m4a and copies it to iCloud Drive/AI News for My Job/
//    for listening with the screen locked. The audio file is never published (it can't be read before publishing).
// Usage: node scripts/audio.mjs [date]
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { DATA, OUT, CONFIG, PROFILE } from "./paths.mjs";
import { runPrompt } from "./llm.mjs";

if (!CONFIG.audio) { console.log("audio: off for this profile"); process.exit(0); }
const date = process.argv[2] || new Date().toLocaleDateString("en-CA");
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const itemsPath = DATA + `enriched/${date}.json`;
if (!existsSync(itemsPath)) { console.log(`audio: no items for ${date}`); process.exit(0); }
const items = read(itemsPath).filter((i) => i.score >= 1);
const groups = existsSync(DATA + `groups/${date}.json`) ? read(DATA + `groups/${date}.json`) : [];

// Cards as the page shows them: a group of related items, or one item. Top 8 with score 3+.
const byId = new Map(items.map((i) => [i.id, i])), inGroup = new Set(), cards = [];
for (const g of groups) {
  const m = g.ids.map((x) => byId.get(x)).filter(Boolean);
  if (m.length < 2) continue;
  m.forEach((i) => inGroup.add(i.id));
  cards.push({ title: g.label, summary: g.summary, why: g.so_what, score: Math.max(...m.map((i) => i.score)), item_ids: m.map((i) => i.id) });
}
for (const i of items) if (!inGroup.has(i.id)) cards.push({ title: i.title, summary: i.summary, why: i.so_what, score: i.score, item_ids: [i.id] });
const top = cards.filter((c) => c.score >= 3).sort((a, b) => b.score - a.score).slice(0, 8);
if (!top.length) { console.log("audio: no signal items today, no briefing"); process.exit(0); }

const spokenDate = new Date(date + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
const input = JSON.stringify({ date: spokenDate, cards: top });
const key = createHash("sha1").update(input + readFileSync(new URL("../prompts/audio.md", import.meta.url))).digest("hex");
const keyPath = DATA + `audio/${date}.key`, outPath = OUT + `audio/${date}.json`;
mkdirSync(DATA + "audio", { recursive: true }); mkdirSync(OUT + "audio", { recursive: true });

let script;
if (existsSync(keyPath) && readFileSync(keyPath, "utf8") === key && existsSync(outPath)) {
  script = read(outPath); console.log("audio: script unchanged, reusing");
} else {
  const res = await runPrompt("audio", input);
  const valid = new Set(top.flatMap((c) => c.item_ids));
  const segments = res.segments.map((s) => ({ text: s.text.trim(), item_ids: s.item_ids.filter((x) => valid.has(x)) })).filter((s) => s.item_ids.length && s.text);
  const words = [res.intro, ...segments.map((s) => s.text), res.outro].join(" ").split(/\s+/).filter(Boolean).length;
  script = { date, title: `AI news briefing, ${spokenDate}`, intro: res.intro.trim(), segments, outro: res.outro.trim(), words, minutes: Math.max(1, Math.round(words / 170)) };
  writeFileSync(outPath, JSON.stringify(script));
  writeFileSync(keyPath, key);
  console.log(`audio: script ${segments.length} segments, ${words} words (~${script.minutes} min)`);
}

// Render with macOS speech. Skipped elsewhere: the page can still speak the script.
const text = [script.intro, ...script.segments.map((s) => s.text), script.outro].join("\n\n");
writeFileSync(DATA + `audio/${date}.txt`, text);
const m4a = DATA + `audio/${date}.m4a`;
try {
  const voices = execFileSync("say", ["-v", "?"], { encoding: "utf8" });
  const want = CONFIG.audio.voice || process.env.AI_NEWS_VOICE || "Samantha";
  const voice = voices.split("\n").some((l) => l.startsWith(want + " ")) ? want : "Samantha";
  if (voice !== want) console.log(`audio: voice "${want}" not installed, using Samantha`);
  const aiff = DATA + `audio/${date}.aiff`;
  execFileSync("say", ["-v", voice, "-r", String(CONFIG.audio.rate || 185), "-o", aiff, "-f", DATA + `audio/${date}.txt`]);
  execFileSync("afconvert", ["-f", "m4af", "-d", "aac", aiff, m4a]);
  unlinkSync(aiff);
  console.log(`audio: ${m4a.replace(DATA, `data/${PROFILE}/`)} (${voice})`);
} catch (e) { console.log(`audio: no local audio file (${e.code === "ENOENT" ? "needs macOS say/afconvert" : e.message.split("\n")[0]})`); process.exit(0); }

// Keep the last 7 locally and in iCloud Drive.
const keep = (dir, re) => readdirSync(dir).filter((f) => re.test(f)).sort().slice(0, -7).forEach((f) => unlinkSync(dir + f));
keep(DATA + "audio/", /^\d{4}-\d{2}-\d{2}\.(m4a|txt)$/);
const icloud = homedir() + "/Library/Mobile Documents/com~apple~CloudDocs/";
if (existsSync(icloud) && CONFIG.audio.icloud !== false) {
  const dir = icloud + "AI News for My Job/";
  mkdirSync(dir, { recursive: true });
  const prefix = PROFILE === "mitch" ? "" : `${PROFILE} `;
  copyFileSync(m4a, dir + `${prefix}${date} AI news.m4a`);
  keep(dir, new RegExp(`^${prefix}\\d{4}-\\d{2}-\\d{2} AI news\\.m4a$`));
  console.log(`audio: copied to iCloud Drive/AI News for My Job/${prefix}${date} AI news.m4a`);
}
