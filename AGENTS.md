# Agent and contributor rules (battleplan)

Applies to Cursor Cloud Agents and anyone committing to this repository.

## Git

- Use one **working branch** per agent or task; sync with **develop** (or the project Source branch) before new work when behind.
- Do **not** create, update, or merge pull requests from the agent (`gh pr`, ManagePullRequest, etc.). Battleplan or humans open PRs.

## Verify before commit and push

After any change to application source, tests, or build config:

1. `npm run verify`  
   (runs `build:electron`, `test:local`, and `test:coverage`)

Do not commit or push if any step fails. Report pass/fail in your summary.

Code tasks launched from Battleplan also require the mandatory definition of done in `src/app/core/code-task-dod.ts` (unit tests for changes, coverage > 80%).

## Session policy in app

Battleplan prepends `globalAgentSessionPolicyLines()` and git branch policy to every Cursor run (`src/app/core/agent-branch.ts`). Keep that file accurate when changing agent behavior.