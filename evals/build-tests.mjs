// Evals are for the "mitch" profile (golden labels are his). Other profiles: see /ai-news-setup step on calibration.
// Build promptfoo test files from golden.json + the raw items, and a digest test from the latest enriched run.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const root = new URL("..", import.meta.url).pathname;
const read = (p) => JSON.parse(readFileSync(root + p, "utf8"));
// Test items come from a saved fixture (one day of the mitch profile's enriched items), not data/ (which is
// local-only and gitignored), so evals run the same on any clone. Only the 12 golden items keep their source
// text (short feed excerpts and abstracts); the rest carry titles and Claude-written summaries only.
const FIXTURE = "evals/fixtures/items-2026-12-08.json";
const dayItems = read(FIXTURE);
// Items labelled later from votes (scripts/tune.mjs labels) are saved to voted-items.json.
const VOTED = root + "evals/fixtures/voted-items.json";
const raw = new Map([...dayItems, ...(existsSync(VOTED) ? read("evals/fixtures/voted-items.json") : [])].map((i) => [i.id, i]));
const golden = read("evals/golden.json").items;

const FAITHFUL = `You are grading a news-triage output. The INPUT item is:
{{items}}

Grade ONLY the "summary" and "so_what" fields of the output. PASS if every factual claim in them (numbers, names, versions, results, what the item is) is stated in or directly implied by the input title/text. so_what may give an opinion about relevance; that is not a factual claim. FAIL if any fact is invented or contradicted, or if the summary is hype rather than description.`;

const enrich = golden.map((g) => {
  const i = raw.get(g.id);
  if (!i) throw new Error(`golden id ${g.id} not in ${FIXTURE}`);
  const input = [{ id: i.id, title: i.title, source: i.sourceName, published: i.published, text: i.text }];
  const asserts = [
    { type: "is-json" },
    { type: "javascript", metric: "shape", value: `const o=JSON.parse(output).items; if(o.length!==1||o[0].id!==${JSON.stringify(i.id)}) return {pass:false,score:0,reason:"wrong or missing id"};
const w=s=>s.trim().split(/\\s+/).length; const x=o[0];
if(w(x.summary)>45) return {pass:false,score:0,reason:"summary "+w(x.summary)+" words"};
if(w(x.so_what)>35) return {pass:false,score:0,reason:"so_what "+w(x.so_what)+" words"};
return true;` },
    { type: "javascript", metric: "score-calibration", value: `const s=JSON.parse(output).items[0].score; return s>=${g.score[0]}&&s<=${g.score[1]} ? true : {pass:false,score:0,reason:"score "+s+" outside ${g.score[0]}-${g.score[1]} (${g.why})"};` },
    { type: "llm-rubric", metric: "faithfulness", value: FAITHFUL },
  ];
  if (g.topic) asserts.push({ type: "javascript", metric: "topic", value: `const t=JSON.parse(output).items[0].topic; return ${JSON.stringify(g.topic)}.includes(t) ? true : {pass:false,score:0,reason:"topic "+t};` });
  return { description: `${i.title.slice(0, 60)} [${g.why}]`, vars: { items: JSON.stringify(input) }, assert: asserts };
});
// promptfoo treats one-line JS as an expression; force function-body mode
const multiline = (tests) => tests.forEach((t) => t.assert.forEach((a) => { if (a.type === "javascript" && !a.value.includes("\n")) a.value = "\n" + a.value; }));
multiline(enrich);
writeFileSync(root + "evals/enrich-tests.json", JSON.stringify(enrich, null, 2));

const latest = "2026-12-08";
const items = dayItems;
const top = items.filter((i) => i.score >= 3).sort((a, b) => b.score - a.score).slice(0, 30);
const input = top.map(({ id, title, sourceName, topic, summary, so_what, score }) => ({ id, title, source: sourceName, topic, summary, so_what, score }));
const ids = JSON.stringify(top.map((t) => t.id));
const digest = [{
  description: `digest from ${latest} (${top.length} items)`,
  vars: { items: JSON.stringify(input) },
  assert: [
    { type: "is-json" },
    { type: "javascript", metric: "citations-valid", value: `const d=JSON.parse(output),ok=new Set(${ids});const bad=[...d.bullets.flatMap(b=>b.item_ids),d.try_this.item_id].filter(x=>!ok.has(x));return bad.length?{pass:false,score:0,reason:"invented ids: "+bad.join(",")}:true;` },
    { type: "javascript", metric: "shape", value: `const d=JSON.parse(output);return d.bullets.length>=1&&d.bullets.length<=5&&d.bullets.every(b=>b.item_ids.length>0)&&d.try_this.steps.length>=2&&d.try_this.steps.length<=4;` },
    { type: "llm-rubric", metric: "grounded", value: `You are grading a briefing built from these INPUT items:\n{{items}}\n\nPASS only if every bullet's claims are supported by the items it cites (by id) and the try_this steps are realistic for under 2 hours and grounded in its cited item. FAIL on any claim that isn't in the cited items, or any bullet that cites items that don't support it. Name the first failing bullet.` },
    { type: "llm-rubric", metric: "useful", value: `Reader: a QA automation engineer moving into AI quality work (evals, AI agents that test software). PASS if the headline names one specific item (a named paper, tool, model or benchmark) and its concrete change or finding (not a theme merging several items), and each bullet gives a specific so-what for this reader rather than restating news. FAIL if it reads like generic hype or marketing.` },
  ],
}];
multiline(digest);
writeFileSync(root + "evals/digest-tests.json", JSON.stringify(digest, null, 2));
console.log(`${enrich.length} enrich tests, ${digest.length} digest test`);

// ---- group: must join known same-thing items, must not merge by broad topic.
{
  const date = "2026-12-08"; // fixed day with hand-checked expected groups
  const items = dayItems.filter((i) => i.score >= 1);
  const input = items.map(({ id, title, sourceName, published, summary }) => ({ id, title, source: sourceName, published, summary }));
  const src = Object.fromEntries(items.map((i) => [i.id, i.source]));
  const bySource = (s) => items.filter((i) => i.source === s).map((i) => i.id);
  const must = {
    "phoenix releases": bySource("gh-phoenix"),
    "claude code releases": bySource("gh-claude-code"),
    "langfuse releases": bySource("gh-langfuse"),
    "openai+anthropic crypto statement": ["9ed20d42d186332f", "819f28e69b8a52d5"].filter((x) => src[x]),
  };
  const asserts = [{ type: "is-json" }];
  for (const [name, ids] of Object.entries(must)) {
    asserts.push({ type: "javascript", metric: "recall", value: `
const g=JSON.parse(output).groups,ids=${JSON.stringify(ids)};
const hit=g.find(x=>x.ids.includes(ids[0]));
const miss=ids.filter(i=>!hit||!hit.ids.includes(i));
return miss.length?{pass:false,score:0,reason:"${name}: "+miss.length+" of "+ids.length+" not grouped together"}:true;` });
  }
  asserts.push({ type: "javascript", metric: "precision", value: `
const g=JSON.parse(output).groups,src=${JSON.stringify(src)};
for(const x of g){const s=[...new Set(x.ids.map(i=>src[i]))];
  if(s.filter(v=>/^gh-/.test(v)).length>1)return {pass:false,score:0,reason:"mixes releases of different tools: "+x.label};
  if(s.every(v=>/^arxiv/.test(v)))return {pass:false,score:0,reason:"groups separate papers by topic: "+x.label};}
return true;` });
  const t = [{ description: `groups for ${date} (${items.length} items)`, vars: { items: JSON.stringify(input) }, assert: asserts }];
  t.forEach((x) => x.assert.forEach((a) => { if (a.type === "javascript" && !a.value.startsWith("\n")) a.value = "\n" + a.value; }));
  writeFileSync(root + "evals/group-tests.json", JSON.stringify(t, null, 2));
}

// ---- audio: the spoken briefing script, built from the fixture day's top items (one card per item here).
{
  const cards = dayItems.filter((i) => i.score >= 3).sort((a, b) => b.score - a.score).slice(0, 8)
    .map((i) => ({ title: i.title, summary: i.summary, score: i.score, item_ids: [i.id] }));
  const ids = JSON.stringify(cards.flatMap((c) => c.item_ids));
  const t = [{
    description: `audio script from 2026-12-08 (${cards.length} cards)`,
    vars: { items: JSON.stringify({ date: "Tuesday, December 8", cards }) },
    assert: [
      { type: "is-json" },
      { type: "javascript", metric: "citations-valid", value: `
const d=JSON.parse(output),ok=new Set(${ids});
const bad=d.segments.flatMap(s=>s.item_ids).filter(x=>!ok.has(x));
return bad.length?{pass:false,score:0,reason:"invented ids: "+bad.join(",")}:true;` },
      { type: "javascript", metric: "length", value: `
const d=JSON.parse(output),all=[d.intro,...d.segments.map(s=>s.text),d.outro].join(" ");
const w=all.split(/\\s+/).filter(Boolean).length;
if(w<250||w>800)return {pass:false,score:0,reason:w+" words (want 350-750)"};
if(/https?:|\\*\\*|^\\s*[-#]|[0-9a-f]{16}/m.test(all))return {pass:false,score:0,reason:"URL, markdown or id in spoken text"};
return true;` },
      { type: "llm-rubric", metric: "grounded", value: `You are grading a spoken news briefing built from these INPUT cards:\n{{items}}\n\nEach segment cites item_ids. PASS only if every factual claim in each segment (names, numbers, what happened) is stated in or directly implied by the cited card's title or summary. Advice to the listener ("you could try...") is not a factual claim, and neither are statements about the listener themselves (their role, projects, goals): those come from their private profile, not the cards. FAIL on any invented or contradicted fact; quote the first one.` },
      { type: "llm-rubric", metric: "for-the-ear", value: `PASS if this briefing reads naturally aloud: plain spoken sentences, no lists or symbols, no long version strings, no hype words, and each segment says why the story matters to the listener. FAIL if it reads like a written report or marketing copy.` },
    ],
  }];
  t.forEach((x) => x.assert.forEach((a) => { if (a.type === "javascript" && !a.value.startsWith("\n")) a.value = "\n" + a.value; }));
  writeFileSync(root + "evals/audio-tests.json", JSON.stringify(t, null, 2));
}
