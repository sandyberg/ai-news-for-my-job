// Fetch and normalise one source (RSS/Atom feed, GitHub releases, arXiv query, Hacker News search).
// Shared by collect.mjs and check-sources.mjs.
const UA = { "user-agent": "ai-news-for-my-job/0.1 (personal news reader)" };
const decode = (s = "") => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/<[^>]+>/g, " ")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, "&")
  .replace(/\s+/g, " ").trim();
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i")); return m ? m[1] : ""; };
const link = (xml) => {
  const alt = xml.match(/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/i) || xml.match(/<link[^>]*href="([^"]+)"[^>]*\/?>/i);
  return alt ? alt[1].replace(/&amp;/g, "&") : decode(tag(xml, "link"));
};

async function get(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

function parseFeed(xml, src) {
  const blocks = xml.match(/<entry[\s>][\s\S]*?<\/entry>|<item[\s>][\s\S]*?<\/item>/gi) || [];
  return blocks.slice(0, src.max).map((b) => ({
    title: decode(tag(b, "title")),
    url: link(b),
    published: decode(tag(b, "published") || tag(b, "updated") || tag(b, "pubDate") || tag(b, "dc:date")),
    text: decode(tag(b, "summary") || tag(b, "description") || tag(b, "content") || tag(b, "content:encoded")).slice(0, 1500),
  }));
}

export async function fromSource(src, cutoff) {
  if (src.kind === "atom") {
    const items = parseFeed(await get(src.url), src);
    // GitHub release titles are bare versions ("v1.65.2"): prefix the tool name
    const tool = src.name.replace(/ releases$/, "");
    return src.id.startsWith("gh-") ? items.map((i) => (i.title.includes(tool) ? i : { ...i, title: `${tool} ${i.title}` })) : items;
  }
  if (src.kind === "arxiv") {
    const u = `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(src.query)}&sortBy=submittedDate&sortOrder=descending&max_results=${src.max}`;
    return parseFeed(await get(u), src).map((i) => ({ ...i, url: i.url.replace(/v\d+$/, "") }));
  }
  if (src.kind === "hn") {
    const since = Math.floor(cutoff / 1000);
    const u = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(src.query)}&tags=story&numericFilters=created_at_i>${since},points>=${src.minPoints}&hitsPerPage=${src.max}`;
    const j = JSON.parse(await get(u));
    return j.hits.map((h) => ({
      title: h.title, url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
      published: h.created_at, text: `${h.points} points, ${h.num_comments} comments on Hacker News. Discussion: https://news.ycombinator.com/item?id=${h.objectID}`,
    }));
  }
  throw new Error(`unknown kind ${src.kind}`);
}

