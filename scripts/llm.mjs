// One place that calls Claude, used by the pipeline AND by the promptfoo evals, so evals test the real thing.
// Runs headless Claude Code on the user's own login (no API key): no tools, no MCP, no project settings.
import { spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { PDIR, CONFIG } from "./paths.mjs";

const root = new URL("..", import.meta.url).pathname;
const TOPIC_IDS = CONFIG.topics.map((t) => t.id);
export const MODEL = process.env.AI_NEWS_MODEL || "sonnet";

export const SCHEMAS = {
  enrich: {
    type: "object", required: ["items"],
    properties: { items: { type: "array", items: {
      type: "object", required: ["id", "topic", "summary", "so_what", "score", "tags"],
      properties: {
        id: { type: "string" },
        topic: { enum: TOPIC_IDS },
        summary: { type: "string" }, so_what: { type: "string" },
        score: { type: "integer", minimum: 0, maximum: 5 },
        tags: { type: "array", items: { type: "string" }, maxItems: 4 },
      } } } },
  },
  group: {
    type: "object", required: ["groups"],
    properties: { groups: { type: "array", items: {
      type: "object", required: ["ids", "label", "summary", "so_what"],
      properties: { ids: { type: "array", items: { type: "string" }, minItems: 2 }, label: { type: "string" },
        summary: { type: "string" }, so_what: { type: "string" } } } } },
  },
  digest: {
    type: "object", required: ["headline", "bullets", "try_this"],
    properties: {
      headline: { type: "string" },
      bullets: { type: "array", minItems: 1, maxItems: 5, items: {
        type: "object", required: ["text", "item_ids"],
        properties: { text: { type: "string" }, item_ids: { type: "array", items: { type: "string" }, minItems: 1 } } } },
      try_this: { type: "object", required: ["title", "steps", "item_id"],
        properties: { title: { type: "string" }, steps: { type: "array", items: { type: "string" } }, item_id: { type: "string" } } },
    },
  },
};

SCHEMAS.audio = {
  type: "object", required: ["intro", "segments", "outro"],
  properties: {
    intro: { type: "string" }, outro: { type: "string" },
    segments: { type: "array", minItems: 1, maxItems: 7, items: {
      type: "object", required: ["text", "item_ids"],
      properties: { text: { type: "string" }, item_ids: { type: "array", items: { type: "string" }, minItems: 1 } } } },
  },
};

export function systemPrompt(name) {
  // profile.md is personal and gitignored; a fresh clone falls back to the profile's public profile.example.md.
  const file = existsSync(PDIR + "profile.md") ? "profile.md" : "profile.example.md";
  const profile = readFileSync(PDIR + file, "utf8");
  const topics = CONFIG.topics.map((t) => `  - ${t.id}: ${t.desc}`).join("\n");
  return readFileSync(root + `prompts/${name}.md`, "utf8").replace("{{PROFILE}}", profile).replace("{{TOPICS}}", topics);
}

export function runPrompt(name, userInput) {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY; // always the user's own /login
  // name "raw" = plain prompt, no system prompt or schema (used as the promptfoo grader)
  const shaped = name === "raw" ? [] : ["--system-prompt", systemPrompt(name), "--json-schema", JSON.stringify(SCHEMAS[name])];
  const args = ["-p", "--model", MODEL, "--output-format", "json", ...shaped,
    "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence"];
  return new Promise((resolve, reject) => {
    const p = spawn("claude", args, { env });
    let out = "", err = "";
    const timer = setTimeout(() => { p.kill(); reject(new Error("claude timed out")); }, 600000);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => {
      clearTimeout(timer);
      try {
        if (code !== 0) { let why = err || out; try { why = JSON.parse(out).result || why; } catch {} throw new Error(`claude exited ${code}: ${String(why).slice(0, 500)}`); }
        const res = JSON.parse(out);
        if (res.is_error) throw new Error(`claude error: ${String(res.result).slice(0, 500)}`);
        if (name === "raw") return resolve(String(res.result));
        if (res.structured_output) return resolve(res.structured_output);
        resolve(JSON.parse(String(res.result).replace(/^```(?:json)?\s*|\s*```$/g, "")));
      } catch (e) { reject(e); }
    });
    p.stdin.end(userInput);
  });
}
