// Daily audio briefing (opt-in per profile: "audio": { "voice": "Samantha", "rate": 185 } in profile.json).
// 1. Claude writes a 3-5 minute spoken script from the day's top cards (prompts/audio.md), citing item ids.
// 2. out/<id>/data/audio/<date>.json: the script, published with the page (the page speaks it with the phone's voice).
// 3. Kokoro (local open-weight voice model, scripts/setup-voice.sh) or, if not set up, macOS `say` renders it to
//    data/<id>/audio/<date>.m4a and copies it to iCloud Drive/AI News for My Job/
//    for listening with the screen locked. The audio file is never published (it can't be read before publishing).
// Usage: node scripts/audio.mjs [date] [--render-only]
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { DATA, OUT, CONFIG, PROFILE } from "./paths.mjs";
import { runPrompt } from "./llm.mjs";

if (!CONFIG.audio) { console.log("audio: off for this profile"); process.exit(0); }
// --render-only: skip the script step and only turn an existing out/<id>/data/audio/<date>.json into audio.
// Used on the Mac when the cloud task wrote the script (scripts/mac-audio.sh). No Claude calls.
const renderOnly = process.argv.includes("--render-only");
const date = process.argv.slice(2).find((a) => !a.startsWith("--")) || new Date().toLocaleDateString("en-CA");
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const outPath = OUT + `audio/${date}.json`;
let script;
if (renderOnly) {
  if (!existsSync(outPath)) { console.log(`audio: no script for ${date} yet`); process.exit(0); }
  script = read(outPath);
} else {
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
const keyPath = DATA + `audio/${date}.key`;
mkdirSync(DATA + "audio", { recursive: true }); mkdirSync(OUT + "audio", { recursive: true });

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
}
mkdirSync(DATA + "audio", { recursive: true });

// Render with macOS speech. Skipped elsewhere: the page can still speak the script.
const text = [script.intro, ...script.segments.map((s) => s.text), script.outro].join("\n\n");
// The cloud task only writes the script; the Mac renders it (scripts/mac-audio.sh).
if (process.env.AI_NEWS_RENDER === "0") { console.log("audio: script only (rendering happens on the Mac)"); process.exit(0); }
writeFileSync(DATA + `audio/${date}.txt`, text);
const m4a = DATA + `audio/${date}.m4a`;
const ROOT = new URL("..", import.meta.url).pathname;
const kokoro = ROOT + ".tts/bin/python", kokoroModel = ROOT + ".tts/models/kokoro-v1.0.onnx";
try {
  const wav = DATA + `audio/${date}.wav`;
  let used;
  if (CONFIG.audio.engine !== "say" && existsSync(kokoro) && existsSync(kokoroModel)) {
    const voice = CONFIG.audio.kokoroVoice || "af_heart";
    execFileSync(kokoro, [ROOT + "scripts/tts_kokoro.py", DATA + `audio/${date}.txt`, wav, voice, String(CONFIG.audio.speed || 1.0)], { stdio: ["ignore", "ignore", "pipe"] });
    used = `Kokoro ${voice}`;
  } else {
    // A profile that chose a Kokoro voice never silently falls back to the robotic macOS voice.
    if (CONFIG.audio.kokoroVoice && CONFIG.audio.engine !== "say") { console.log("audio: Kokoro voice not set up here (scripts/setup-voice.sh); no audio file made"); process.exit(0); }
    const voices = execFileSync("say", ["-v", "?"], { encoding: "utf8" });
    const want = CONFIG.audio.voice || process.env.AI_NEWS_VOICE || "Samantha";
    const voice = voices.split("\n").some((l) => l.startsWith(want + " ")) ? want : "Samantha";
    if (voice !== want) console.log(`audio: voice "${want}" not installed, using Samantha`);
    execFileSync("say", ["-v", voice, "-r", String(CONFIG.audio.rate || 185), "-o", wav, "--data-format=LEI16@24000", "-f", DATA + `audio/${date}.txt`]);
    used = `macOS ${voice}`;
  }
  execFileSync("afconvert", ["-f", "m4af", "-d", "aac", wav, m4a]);
  unlinkSync(wav);
  console.log(`audio: ${m4a.replace(DATA, `data/${PROFILE}/`)} (${used})`);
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
