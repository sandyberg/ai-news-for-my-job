// List artifact/data files that differ from what was last published (data/published.json: path -> sha1).
// Usage: node scripts/pending.mjs            -> prints pending paths, core files first
//        node scripts/pending.mjs --mark a b -> record those paths as published
//        node scripts/pending.mjs --removed  -> published paths whose file is gone (export pruned it): remove from the page
//        node scripts/pending.mjs --unmark a b -> forget those paths after removing them
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { DATA, OUT } from "./paths.mjs";
const data = OUT, man = DATA + "published.json";
const published = existsSync(man) ? JSON.parse(readFileSync(man, "utf8")) : {};
const sha = (p) => createHash("sha1").update(readFileSync(data + p)).digest("hex");
if (process.argv[2] === "--removed") {
  console.log(Object.keys(published).filter((p) => !existsSync(data + p)).join("\n"));
} else if (process.argv[2] === "--unmark") {
  for (const p of process.argv.slice(3)) delete published[p];
  writeFileSync(man, JSON.stringify(published, null, 1));
} else if (process.argv[2] === "--mark") {
  for (const p of process.argv.slice(3)) published[p] = sha(p);
  writeFileSync(man, JSON.stringify(published, null, 1));
} else {
  const files = ["index.json", "health.json", "profile.json", ...readdirSync(data + "days").map((f) => "days/" + f), ...readdirSync(data + "articles").map((f) => "articles/" + f),
    ...(existsSync(data + "audio") ? readdirSync(data + "audio").map((f) => "audio/" + f) : [])];
  console.log(files.filter((p) => published[p] !== sha(p)).join("\n"));
}
