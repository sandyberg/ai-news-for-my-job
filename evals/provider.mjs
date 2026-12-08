// promptfoo custom provider: runs the pipeline's real prompts through the same code the pipeline uses.
// config.task: "enrich" | "digest" | "raw" (raw = grader for llm-rubric assertions)
import { runPrompt } from "../scripts/llm.mjs";
export default class AiNewsProvider {
  constructor(options = {}) { this.task = options.config?.task || "raw"; this.label = options.label; }
  id() { return `ai-news:${this.task}`; }
  async callApi(prompt) {
    try {
      const out = await runPrompt(this.task, prompt);
      return { output: typeof out === "string" ? out : JSON.stringify(out) };
    } catch (e) { return { error: String(e.message || e) }; }
  }
}
