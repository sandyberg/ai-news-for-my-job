// Scaffold profiles/<id>/ for a new person: sources.json picked from sources-catalog.json by role,
// plus profile.json / profile.md skeletons for /ai-news-setup to fill in. Refuses to overwrite.
// Usage: node scripts/new-profile.mjs <id> --roles pm,em [--title "AI News for ..."]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
const root = new URL("..", import.meta.url).pathname;
const [id] = process.argv.slice(2);
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
if (!id || !/^[a-z0-9-]+$/.test(id)) { console.error("usage: new-profile.mjs <id: lowercase-with-dashes> --roles pm,em"); process.exit(2); }
const dir = root + `profiles/${id}/`;
if (existsSync(dir)) { console.error(`profiles/${id} already exists; edit it instead`); process.exit(1); }
const roles = (arg("--roles") || "").split(",").filter(Boolean);
const cat = JSON.parse(readFileSync(root + "sources-catalog.json", "utf8")).sources;
const picked = cat.filter((s) => s.roles.includes("all") || s.roles.some((r) => roles.includes(r))).map(({ roles, ...s }) => s);
mkdirSync(dir, { recursive: true });
writeFileSync(dir + "sources.json", JSON.stringify({ lookbackDays: 14, sources: picked }, null, 2));
writeFileSync(dir + "profile.json", JSON.stringify({
  id, title: arg("--title") || "AI News for My Job", role: "",
  topics: [], ask: { context: "", placeholder: "" }, filterPlaceholder: "Filter items…", artifact: null, daily: false,
}, null, 2));
writeFileSync(dir + "profile.md", "# Reader profile (used to score relevance)\n\nTODO: written by /ai-news-setup\n");
console.log(`profiles/${id}: ${picked.length} sources for roles [${roles.join(", ")}] (+ general AI news). Next: fill profile.md and profile.json.`);
