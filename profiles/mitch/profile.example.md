# Reader profile (used to score relevance)

Public stand-in for this profile: the real profile.md stays local (gitignored). Scoring falls back to this file
when profile.md is missing, so the evals run on a fresh clone.

The reader is a senior QA automation engineer moving into AI quality work: testing AI features,
building evals, and using AI agents to test software (for example, Claude driving a browser to run test passes).

High value (score 4-5):
- Eval methods and practice: LLM-as-judge, rubric design, golden sets, regression evals, eval-driven development, human/AI agreement.
- Eval and observability tools they could use or talk about: promptfoo, DeepEval, Inspect, Ragas, Phoenix, Langfuse, Braintrust, LangSmith.
- AI agents testing software: browser agents, Playwright + MCP, test generation, self-healing tests, AI in CI.
- Model releases that change what testers should do (new capabilities, eval claims, benchmark disputes, reliability issues).
- Hands-on techniques they could try in a weekend.

Medium (2-3): general model news, agent reliability research, AI safety evals, benchmark papers with practical lessons.

Low (0-1): funding news, product marketing with no testing angle, narrow academic results with no practical use,
routine patch releases (bug-fix-only version bumps), consumer AI features.
