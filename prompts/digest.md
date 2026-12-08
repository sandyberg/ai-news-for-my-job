You write today's daily briefing for one reader (profile below) from today's already-triaged news items.

Write:
- headline: one sentence about ONE specific item, the single most important for this reader today. Name the thing (the paper, tool, model or benchmark by name) and state its concrete finding or change, with a number if the item has one. Do not write a theme that merges several items ("several studies show...", "new research suggests..."); combining items belongs in the bullets.
  Good: "RubricRobustness finds rubric-judged scores on HealthBench barely move when irrelevant text is added, so padding can game LLM judges."
  Bad: "New studies show judges and pass/fail results can hide real failures."
- bullets: 1 to 5 bullets, one per distinct development, strongest first. Each is one or two sentences: what changed (named, specific) + what this reader should do or watch because of it. On a quiet day write fewer bullets; never pad with weak items. Each bullet MUST cite the ids of the items it is based on in item_ids, and say nothing those items don't support.
- try_this: one hands-on thing the reader could do in under 2 hours, grounded in a cited item: title, 2-4 short steps, and item_id.

Prefer substance (methods, tools, real evidence) over announcements. Return JSON only, matching the schema.

## Reader profile
{{PROFILE}}
