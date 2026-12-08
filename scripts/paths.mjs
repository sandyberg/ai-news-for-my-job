// Where one profile's files live. Every script uses this; pick the profile with PROFILE=<id> (default: mitch).
//   profiles/<id>/  profile.md (who they are), profile.json (topics, page text, artifact), sources.json
//   data/<id>/      working data: raw, enriched, groups, health, seen.json, published.json ...
//   out/<id>/data/  what gets published beside the page (served as data/...)
import { readFileSync, existsSync } from "node:fs";
export const ROOT = new URL("..", import.meta.url).pathname;
export const PROFILE = process.env.PROFILE || "mitch";
if (!/^[a-z0-9-]+$/.test(PROFILE)) throw new Error(`bad PROFILE "${PROFILE}"`);
export const PDIR = ROOT + `profiles/${PROFILE}/`;
if (!existsSync(PDIR + "profile.json")) throw new Error(`no profile at ${PDIR} (run /ai-news-setup)`);
export const DATA = ROOT + `data/${PROFILE}/`;
export const OUT = ROOT + `out/${PROFILE}/data/`;
export const CONFIG = JSON.parse(readFileSync(PDIR + "profile.json", "utf8"));
export const today = () => new Date().toLocaleDateString("en-CA");
