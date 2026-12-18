---
trigger: always_on
description: Enforce mandatory engineering traceability and documentation updates before any push or task handoff.
---

# Mandatory Traceability & Handoff Rule

Every agent working on this repository MUST leave the codebase and documentation ready for another engineer or AI agent on another machine to resume with zero lost context.

## Required Actions Before Any `git push` or Feature Completion

1. **Append to [`docs/AGENT_LOG.md`](../../docs/AGENT_LOG.md)** (newest entry at the top):
   - Date (UTC), Scope / Feature, Key files changed, DB migrations or Edge Functions deployed (if any), Verification checks run, and Next pending step.
2. **Update [`docs/SPRINT_STATUS_AND_HANDOFF.md`](../../docs/SPRINT_STATUS_AND_HANDOFF.md)** whenever a sprint milestone, task, or pending specification changes status (mark completed items with their commit SHA and keep the next sprint blueprint accurate).
3. **Update [`docs/ARCHITECTURE_AND_CONVENTIONS.md`](../../docs/ARCHITECTURE_AND_CONVENTIONS.md)** whenever you add or change:
   - a Postgres table, column, trigger, RLS policy, or Storage bucket;
   - an Edge Function or environment variable;
   - an architectural pattern or newly discovered gotcha.
4. **Update [`docs/PRODUCT_STRATEGY_AND_LEGAL.md`](../../docs/PRODUCT_STRATEGY_AND_LEGAL.md)** if pricing, target ICP, or legal compliance rules change.

Do not mark a multi-file feature or sprint task complete until these documentation updates are committed alongside the code.
