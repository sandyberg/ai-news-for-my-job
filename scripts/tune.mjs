// Learn from a person's Useful / Not for me votes (used by /ai-news-tune).
// Votes come from the artifact db (data/users/<uid>/<itemId> = {vote, read}); the skill saves them to
// data/<id>/tune/votes.json as [{ id, vote, read }]. Only vote 1 / -1 counts; "read" alone is not a verdict.
//
//   PROFILE=<id> node scripts/tune.mjs report    who disagrees with the scores, by source / topic
//   PROFILE=<id> node scripts/tune.mjs rescore   re-score voted items with the CURRENT profile.md; before -> after
//   PROFILE=<id> node scripts/tune.mjs labels    add voted items to the profile's golden labels (never overwrites)
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { ROOT, DATA, PDIR, PROFILE } from "./paths.mjs";
import { runPrompt } from "./llm.mjs";

const cmd = process.argv[2];
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const votesPath = DATA + "tune/votes.json";
if (!existsSync(votesPath)) { console.error(`no ${votesPath}: save the votes from the page first (see /ai-news-tune)`); process.exit(1); }
const items = new Map(readdirSync(DATA + "enriched").flatMap((f) => read(DATA + `enriched/${f}`)).map((i) => [i.id, i]));
const voted = read(votesPath).filter((v) => v.vote === 1 || v.vote === -1)
  .map((v) => ({ ...v, item: items.get(v.id) })).filter((v) => v.item);
if (!voted.length) { console.log("No Useful / Not for me votes yet that match collected items. Nothing to learn from."); process.exit(0); }

// Agreement: Useful should score 3+, Not for me should score 0-2.
const agrees = (vote, score) => (vote === 1 ? score >= 3 : score <= 2);
const pct = (a, b) => `${a}/${b} (${Math.round((100 * a) / b)}%)`;

if (cmd === "report") {
  const ok = voted.filter((v) => agrees(v.vote, v.item.score));
  const under = voted.filter((v) => v.vote === 1 && v.item.score <= 2);
  const over = voted.filter((v) => v.vote === -1 && v.item.score >= 3);
  console.log(`${voted.length} votes (${voted.filter((v) => v.vote === 1).length} Useful, ${voted.filter((v) => v.vote === -1).length} Not for me). Scores agree with ${pct(ok.length, voted.length)}.`);
  const show = (title, list) => {
    console.log(`\n${title}: ${list.length}`);
    for (const v of list) console.log(`  ${v.item.score} ${v.item.topic.padEnd(12)} ${v.item.sourceName} | ${v.item.title.slice(0, 90)}\n     so_what: ${v.item.so_what}`);
  };
  show("UNDER-scored (voted Useful, scored 0-2)", under);
  show("OVER-scored (voted Not for me, scored 3+)", over);
  for (const key of ["sourceName", "topic"]) {
    const t = {};
    for (const v of voted) { const k = v.item[key]; t[k] ??= { up: 0, down: 0 }; t[k][v.vote === 1 ? "up" : "down"]++; }
    console.log(`\nBy ${key === "sourceName" ? "source" : "topic"} (Useful / Not for me):`);
    Object.entries(t).sort((a, b) => b[1].down - a[1].down || b[1].up - a[1].up)
      .forEach(([k, c]) => console.log(`  ${String(c.up).padStart(3)} / ${String(c.down).padEnd(3)} ${k}`));
  }
} else if (cmd === "rescore") {
  // Same call as the pipeline's enrich step, on just the voted items, with whatever profile.md says now.
  const after = new Map();
  for (let i = 0; i < voted.length; i += 20) {
    const batch = voted.slice(i, i + 20).map((v) => v.item);
    const res = await runPrompt("enrich", JSON.stringify(batch.map(({ id, title, sourceName, published, text }) => ({ id, title, source: sourceName, published, text }))));
    for (const x of res.items) after.set(x.id, x);
  }
  let before = 0, now = 0;
  for (const v of voted) {
    const a = after.get(v.id); if (!a) continue;
    const b0 = agrees(v.vote, v.item.score), b1 = agrees(v.vote, a.score);
    before += b0; now += b1;
    if (v.item.score !== a.score) console.log(`  ${v.vote === 1 ? "Useful    " : "Not for me"} ${v.item.score} -> ${a.score} ${b1 ? "ok " : "BAD"} ${v.item.title.slice(0, 80)}`);
  }
  console.log(`\nAgreement with votes: before ${pct(before, voted.length)}, with current profile ${pct(now, voted.length)}.`);
  console.log("Scores move a little between runs anyway; treat a change of one or two items as noise.");
} else if (cmd === "labels") {
  // mitch's labels live with the evals; other profiles keep theirs in the profile folder.
  const path = PROFILE === "mitch" ? ROOT + "evals/golden.json" : PDIR + "golden.json";
  const g = existsSync(path) ? read(path) : { items: [] };
  const have = new Set(g.items.map((x) => x.id));
  const day = new Date().toLocaleDateString("en-CA");
  let added = 0;
  for (const v of voted) {
    if (have.has(v.id)) continue; // a vote never overwrites an existing label; raise conflicts with the person instead
    g.items.push({ id: v.id, score: v.vote === 1 ? [3, 5] : [0, 2], why: `voted ${v.vote === 1 ? "Useful" : "Not for me"} ${day}: ${v.item.title.slice(0, 60)}`, from: "vote" });
    added++;
  }
  const clash = voted.filter((v) => have.has(v.id)).filter((v) => { const l = g.items.find((x) => x.id === v.id); return !agrees(v.vote, l.score[0]) || !agrees(v.vote, l.score[1]); });
  writeFileSync(path, JSON.stringify(g, null, 2) + "\n");
  if (PROFILE === "mitch") {
    // The evals read test items from evals/fixtures (data/ is gitignored): save the newly labelled items there too.
    const fx = ROOT + "evals/fixtures/voted-items.json", saved = existsSync(fx) ? read(fx) : [];
    const ids = new Set(saved.map((x) => x.id));
    for (const v of voted) if (!ids.has(v.id)) { const { id, source, sourceName, title, url, published, text } = v.item; saved.push({ id, source, sourceName, title, url, published, text: (text || "").slice(0, 1500) }); }
    writeFileSync(fx, JSON.stringify(saved, null, 1) + "\n");
  }
  console.log(`${added} labels added to ${path.replace(ROOT, "")} (${g.items.length} total).`);
  for (const v of clash) console.log(`  CONFLICT: label for ${v.id} says ${v.item.title.slice(0, 60)} should score ${g.items.find((x) => x.id === v.id).score.join("-")}, but the vote says ${v.vote === 1 ? "Useful" : "Not for me"}. Ask which is right.`);
} else {
  console.error("usage: PROFILE=<id> node scripts/tune.mjs report|rescore|labels"); process.exit(2);
}
