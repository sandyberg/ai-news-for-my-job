// Fetch each published item's page and extract readable text (Readability), for the in-page reader.
// Output is plain structured blocks, never HTML, so the page can render it safely with textContent.
// Only signal items (score 3+), capped at MAX_CHARS, one small file per item so each can be reviewed before publishing.
// Usage: node scripts/articles.mjs [date] -> artifact/data/articles/<itemId>.json; status in data/articles-status.json
// Resumable: items with a file (or a recorded failure) are skipped.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { parseHTML } from "linkedom";
import { Readability } from "@mozilla/readability";
import { DATA, OUT, CONFIG } from "./paths.mjs";
if (CONFIG.articles === false) { console.log("articles: off for this profile"); process.exit(0); }

const date = process.argv[2] || new Date().toLocaleDateString("en-CA");
const items = JSON.parse(readFileSync(DATA + `enriched/${date}.json`, "utf8")).filter((i) => i.score >= 3);
const dir = OUT + "articles/";
mkdirSync(dir, { recursive: true });
const statusPath = DATA + "articles-status.json";
const status = existsSync(statusPath) ? JSON.parse(readFileSync(statusPath, "utf8")) : {};
const MAX_CHARS = 12000, PAR = 6;
const UA = { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15", accept: "text/html,application/xhtml+xml" };

const clean = (s) => s.replace(/\s+/g, " ").trim();
function toBlocks(html) {
  const { document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  const blocks = [];
  let chars = 0;
  const walk = (el) => {
    for (const n of el.children) {
      if (chars > MAX_CHARS) return;
      const tag = n.tagName.toLowerCase();
      let t = null;
      if (/^h[1-6]$/.test(tag)) t = "h";
      else if (tag === "p") t = "p";
      else if (tag === "li" && !n.querySelector("p,ul,ol")) t = "li";
      else if (tag === "pre") t = "pre";
      else if (tag === "blockquote" && !n.querySelector("p")) t = "q";
      if (t) {
        const x = t === "pre" ? n.textContent.replace(/\s+$/, "").slice(0, 4000) : clean(n.textContent);
        if (x) { blocks.push({ t, x }); chars += x.length; }
      } else if (tag !== "figure" && tag !== "table" && tag !== "nav") walk(n);
      else if (tag === "table") { const x = clean(n.textContent); if (x) { blocks.push({ t: "p", x: x.slice(0, 1500) }); chars += x.length; } }
    }
  };
  walk(document.body);
  return { blocks, truncated: chars > MAX_CHARS };
}

async function extract(item) {
  // arXiv: read the full paper (HTML version) when it exists, else fall back to the abstract page
  if (/arxiv\.org\/abs\//.test(item.url)) {
    try { const a = await extractUrl(item.url.replace("/abs/", "/html/")); if (a.words > 500) return { ...a, fullPaper: true }; } catch {}
  }
  return extractUrl(item.url);
}
async function extractUrl(url) {
  const r = await fetch(url, { headers: UA, redirect: "follow", signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  if (!/html/.test(r.headers.get("content-type") || "")) throw new Error(`not HTML (${r.headers.get("content-type")})`);
  const { document } = parseHTML(await r.text());
  // Drop reader comments/discussions first: Readability can pick a long comment as "the article"
  // (it did on a Hugging Face post, capturing a private person's comment).
  for (const el of document.querySelectorAll('[id*="comment" i], [class*="comment" i], [id*="discussion" i], [class*="discussion" i], [class*="replies" i], [data-target*="Discussion"], [data-target*="Comment"]')) el.remove();
  const art = new Readability(document, { charThreshold: 200 }).parse();
  if (!art?.content) throw new Error("no readable content");
  let { blocks, truncated } = toBlocks(art.content);
  blocks = blocks.filter((b) => !/^(View PDF|HTML \(experimental\)|Report issue for preceding element)/.test(b.x));
  const words = blocks.reduce((n, b) => n + b.x.split(" ").length, 0);
  if (words < 40) throw new Error("too little text");
  return { ok: true, byline: art.byline ? clean(art.byline).slice(0, 120) : null, site: art.siteName || null, words, truncated, blocks };
}

const todo = items.filter((i) => !existsSync(dir + i.id + ".json") && !status[i.id]);
let next = 0, ok = 0, failed = 0;
await Promise.all(Array.from({ length: PAR }, async () => {
  while (next < todo.length) {
    const i = todo[next++];
    try { writeFileSync(dir + i.id + ".json", JSON.stringify({ id: i.id, ...(await extract(i)) })); status[i.id] = "ok"; ok++; }
    catch (e) { status[i.id] = String(e.message || e); failed++; }
  }
}));
writeFileSync(statusPath, JSON.stringify(status, null, 1));
console.log(`articles (score 3+): ${ok} extracted, ${failed} failed, ${items.length - todo.length} already done`);
