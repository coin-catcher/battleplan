# Agent branches and pull requests

Battleplan owns **GitHub pull requests**. Cursor agents must **not** create or merge PRs.

## Branch roles (canonical)

| Role | Where stored | Used for |
|------|----------------|----------|
| **Source branch** | `task_graphs.json` → `git.source_branch` | Pending Changes compare; Release Changes **from**; agent sync-before-work; Task Approve **PR base** |
| **Target branch** | `task_graphs.json` → `git.target_branch` | Release Changes **into** |
| **Project working branch** | `task_graphs.json` → `git.project_working_branch` | Root project Cursor agent commits; post-release semver bump |
| **Task working branch** | `task-brief.json` / graph node `brief.git.working_branch` | Per-task agent commits; Task Approve **PR head** |

Runtime code must use `git-branch-policy` accessors (`sourceBranch`, `targetBranch`, `currentWorkingBranchProject`, `currentWorkingBranchTask`) — not ad-hoc `starting_ref` / `release_version_branch` reads.

## Cursor API / environment config

Every `POST /v1/agents` from Battleplan (`BrowserCursor.createAgent`) sets:

| Field | Value | Purpose |
|--------|--------|---------|
| `autoCreatePR` | `false` | Cursor must not open a PR when a run finishes |
| `workOnCurrentBranch` | `false` | First push goes to one auto `cursor/…` branch from Source branch (not the base branch directly) |
| `repos[].prUrl` | *(omitted)* | Agents are never scoped to an existing PR |
| `envVars.BATTLEPLAN_PR_POLICY` | `cursor_agents_must_not_create_or_merge_pull_requests` | Session env marker aligned with prompt rules |

Caller-supplied `autoCreatePr` / `prUrl` on `CreateAgentInput` are **ignored** so no code path can re-enable platform PRs.

Follow-up runs (`POST …/runs`) reuse the agent record; they do not pass `autoCreatePR`. Prompt text on every run repeats the no-PR policy, **Git policy** (from project/task DAR), and **global session policy**.

## Repository verification (before commit)

Every session includes **repository change verification** (`repositoryChangeVerificationPolicyLines` in `agent-branch.ts`):

- Run `npm run verify` (or `npm run build:electron`, `npm run test:local`, and `npm run test:coverage`) after changing application source or config.
- Do not commit or push until verification passes.
- Code tasks also embed the mandatory definition of done in `code-task-dod.ts` (tests, build, coverage > 80%).

See [AGENTS.md](../AGENTS.md) for Cloud Agent and contributor rules on this repository.

## One working branch per agent

1. **Execute** creates one Cursor agent with the settings above.
2. Cursor uses the configured **working branch** for that node (default generated on first save).
3. Every follow-up run receives **agent branch policy** text:
   - Stay on the same working branch (named when known).
   - Do not create additional branches.
   - Merge the latest **Source branch** into the working branch before new commits when behind.
   - Commit and push only to that branch.
   - Do not open or merge pull requests.

## How Battleplan picks the branch

Configured **working branch** in Task Brief JSON is authoritative. When empty, Battleplan may infer from Cursor `run.git.branches` (preferring branches ahead of Source).

**Approve and merge** (tasks): PR **head** = task working branch, **base** = project Source branch. Repository URL remains editable per task under Task Details → Git merge.

**Approve and merge** (project, after Release Changes): PR **head** = project working branch, **base** = Source branch (semver bump into integration branch).

The **project working branch** (`git.project_working_branch`) must **not** equal the Source branch. Post–Release version bump only merges Source **into** the working branch and pushes semver commits there; it does not merge into Source. Battleplan must not persist Source as the project working branch when a version-bump agent run reports `develop` (or any Source ref) in its reply or `run.git.branches`.

If the working branch has no commits ahead of the base, Approve fails with a clear error instead of GitHub HTTP 422. When misconfigured, Approve prefers a Cursor branch that is ahead of Source on GitHub (for example the branch named in the latest version-bump run).

## Release Changes

Merges **Source** into **Target** (e.g. `develop` → `main`) for pending release notes:

1. **Pre-sync:** If Source is **behind** Target, Battleplan calls GitHub **`POST …/merges`** to merge Target into Source on the remote (e.g. `main` into `develop`) before opening a release PR.
2. PR **head** = Source, **base** = Target.
3. **Release promotion:** Battleplan **opens the PR** even when Source was behind Target but still has commits to ship (`releasePromotion` readiness).
4. **Update branch** on the PR when needed, then **merge** when mergeable.
5. On merge conflict (pre-sync or PR merge), Battleplan messages the **project** Cursor agent to merge Target into Source. Retry **Release Changes** after the agent pushes.
6. Clears pending changes and optionally starts the post–Release Changes version-bump agent.

Rebuild the **desktop/Electron** app after upgrading Battleplan so pre-sync and `releasePromotion` logic is active.

**Approve and merge** uses **strict** preflight on agent **working** branches (see scenario table below).

## Approve and merge

Uses the project **GitHub PAT** from `project_config.json` / project settings:

1. Resolve head = `current_working_branch` for the node.
2. Base = `source_branch` for the project.
3. **Preflight** ([`merge-preflight.ts`](../src/app/core/merge-preflight.ts)): Measure working vs Source. If **behind**, Battleplan tries `POST /merges` to merge Source into working on GitHub, then re-measures. If still behind or the merge conflicts, it messages the Cursor agent (no PR is opened). Retry Approve after the agent pushes. If **ahead is 0** and **behind is 0**, Approve explains that there is nothing to merge (complete post–Release version bump first if needed).
4. `POST /repos/{owner}/{repo}/pulls` (skipped when an open PR already exists for that head/base).
5. **Update branch** on the PR when GitHub allows, then **`PUT …/merge`** when mergeable.
6. On merge conflict, the project or task agent receives the same merge-base recovery prompt as tasks; retry Approve after the push.
7. Record pending release notes from PR commits (tasks) or complete project REVIEW (root semver).

Agents should report which branch they pushed in the run summary; Battleplan does not use Cursor `prUrl` from runs for merge.

### Branch compare scenarios (Approve)

| ahead | behind | Behavior |
|-------|--------|----------|
| > 0 | 0 | Open PR working → Source and merge |
| > 0 | > 0 | Dispatch agent: merge Source into working; retry |
| 0 | > 0 | GitHub pre-sync + agent if needed; retry (never a dead-end manual-only message) |
| 0 | 0 | No PR; prompt to run version bump or confirm Source already has changes |