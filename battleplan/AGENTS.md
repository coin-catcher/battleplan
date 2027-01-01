# Battleplan agent instructions (managed repo)

Battleplan commits this file under `battleplan/` in linked code repositories. Cursor agents working through Battleplan must follow it in addition to the repository root `AGENTS.md`.

## Human grilling format (required)

Whenever you ask the human for clarification or a decision, each question must include:

1. A plain description of the decision and why it matters  
2. Every option  
3. Pros and cons of each option  
4. The recommended option with reasoning  
5. A concrete scenario showing what each option would do in practice  

Use the plain-line tokens documented in the Battleplan app (`GRILLING_Q`, `DESCRIPTION`, `OPTION`, `PROS`, `CONS`, `RECOMMENDED`, `RATIONALE`, `SCENARIO`). If no human input is needed, end with `NO_HUMAN_REVIEW_NEEDED` on its own line.

## Plain-line decision tokens (D3)

| Token | When |
|-------|------|
| `BATTLEPLAN_DECISION_CONFIRM_REQUEST` | Echo suspected new rule before recording |
| `BATTLEPLAN_DECISION` | Formal ledger row (shared `decision_ledger.json`; default graph scope — not task brief/config only) |
| `BATTLEPLAN_RULE_CONFLICT` | Policy clash with `REVIEW_BRANCH` and `CONFLICT` lines |

No markdown code fences around these tokens.