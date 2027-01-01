# Agent and contributor rules (battleplan)

Applies to Cursor Cloud Agents and anyone committing to this repository.

## Git

- Use one **working branch** per agent or task. **Extended sync (Battleplan cloud agents, ~10:14 PM ET):** merge/rebase the working branch from the project **Source branch** (`develop` by default) at run start, **again immediately before every** `battleplan-cli` **`score`**, **`rules`**, or **`applicable`** run, and **again immediately before any planning commit** (`decisions` / `battleplan` taxonomy). When Battleplan steers **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`**, sync from source **before** further work. Full spec: `docs/specs/auto-analyze-graph-orchestrate-GAPS-PLAN.md` ([#extended sync rule](docs/specs/auto-analyze-graph-orchestrate-GAPS-PLAN.md#8-extended-sync-rule-approved)).
- Do **not** create, update, or merge pull requests from the agent (`gh pr`, ManagePullRequest, etc.). Battleplan or humans open PRs.
- **Scoped exception (`develop` CI auto-fix only):** coding agents still do **not** merge or open PRs. When **`test-develop.yml`** fails, a fix agent may push **`cursor/ci-fix-*`**; if **`.github/workflows/test-branch.yml`** is green, **GitHub Actions** may auto-merge that branch into **`develop`**. Otherwise merge via Battleplan **Merge fix** or a human. See `docs/specs/auto-analyze-graph-orchestrate-GAPS-PLAN.md` (**D24**, ~10:07 PM ET).

## Verify before commit and push

After any change to application source, tests, or build config:

1. `npm run verify`  
   (runs `build:electron`, `test:local`, and `test:coverage`)

Do not commit or push if any step fails. Report pass/fail in your summary.

Code tasks launched from Battleplan also require the mandatory definition of done in `src/app/core/code-task-dod.ts` (unit tests for changes, coverage > 80%).

## Session policy in app

Battleplan prepends `globalAgentSessionPolicyLines()` and git branch policy to every Cursor run (`src/app/core/agent-branch.ts`). Keep that file accurate when changing agent behavior — including the **extended source-branch sync** rule above when wired in app code.

## Human grilling format (application-wide, not configurable)

When a Cursor agent asks the human for a clarification or decision, every question must include: what decision and why it matters, all options, pros/cons per option, recommended option with rationale, and a concrete scenario. Battleplan injects `BATTLEPLAN_GRILLING_FORMAT` into every agent run (`src/app/core/grilling-format-contract.ts`). Managed-repo copy: `battleplan/AGENTS.md`.

## Agent → Battleplan handoffs (plain-line tokens, D3 ~10:25 PM ET)

**No markdown code fences** for decision ingest in gap-closure work. Put each **token on its own line**, then **`KEY: value`** lines (one line per key). Spec: `docs/specs/auto-analyze-graph-orchestrate-GAPS-PLAN.md` (**D3**).

| Token | When |
|-------|------|
| **`BATTLEPLAN_DECISION_CONFIRM_REQUEST`** | Echo suspected new rule before recording; fields: `RULE:`, `RULE_TYPE:`, `SCOPE:`, optional `EFFECTIVE_FROM:` / `EFFECTIVE_UNTIL:` / `RATIONALE:` |
| **`BATTLEPLAN_DECISION`** | Formal ledger row after confirm or agent-finalized policy; required: `QUESTION:`, `CHOSEN_OPTION:`, `RULE_TYPE:`, `SCOPE:`; optional: `DECISION_ID:`, `DECIDED_BY:`, `RATIONALE:`, semver lines, `SUPERCEDES:` |
| **`BATTLEPLAN_RULE_CONFLICT`** | Policy clash — then `REVIEW_BRANCH:` and `CONFLICT: <id-a> vs <id-b> — <reason>` |

Legacy fenced **`decision`** / **`decision_conflict`** blocks are **not** parsed (hard cutover).