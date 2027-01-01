# Auto gap audit during task-graph orchestration

**Status:** Spec / plan for review (Chris). No application code in this document.  
**Repo:** coin-catcher/battleplan (`develop` base)  
**Branch:** `cursor/auto-analyze-graph-orchestrate-61b3` (spec only)

## Problem

Task graphs are created early (brainstorm / research / Generate Tasks) with limited knowledge of the target codebase. The manual **Task graph gap audit (GAP analysis)** flow lets a human re-analyze the graph to find missing tasks, weak briefs, and undecided forks. When that audit is not run, downstream **Execute** / orchestration tasks lack decisions and keep stopping for human clarification—so orchestration delivers little automation.

**Goal:** While a task graph runs under **orchestration** (`Project.graph_orchestration.status === 'running'`), Battleplan automatically runs the same gap-audit analysis (hosted on the discovery / brainstorm root) on a configurable cadence (default: **after every task completion**). The run incorporates outputs from tasks that have finished. Outcomes:

1. **Brief amendments** (finer details on the nine pstack brief fields; same task identity) → **auto-approved** when blast radius is **Low** or **Medium**, logged with revertible diff; **High** blast-radius changes to goal/scope/acceptance (and escalated verify/context) go to the human approval screen.
2. **Structural changes** (new tasks, new edges, title/kind changes, splitting, dependency rewires) → **approval UI** with per-item accept/reject and rationale.
3. **Decision propagation** — human/agent decisions recorded in a **git-synced decision ledger** and injected into downstream task prompts so the same questions are not re-asked (see § Decision ledger / decision propagation).

---

## Current state (grounded in code)

### Manual gap audit (“analyze graph”)

| Concern | Location |
|--------|-----------|
| Frontier probe + retro GAP scan prompt bodies | `src/app/core/brainstorm-frontier-probe.ts` (`BRAINSTORM_FRONTIER_PROBE_MARKDOWN`, `BRAINSTORM_TASK_GRAPH_RETRO_GAP_SCAN_MARKDOWN`, `buildScopedTaskGraphGapAuditMarkdown`) |
| Eligibility (brainstorm / discovery root) | `src/app/core/task-generate-eligibility.ts` (`canShowTaskGraphGapAudit`) |
| Partition lists (search vs amend `graph_id`) | `src/app/core/task-graphs-document.ts` (`summarizeTaskGraphPartitions`, `isGapAuditPartitionSelectable`) |
| UI (Analysis tab) | `src/app/components/project-analysis-tab/` — audit history (virtualized), amendments + revert, structural proposals, **Run analysis now** per graph, tasks in ANALYZE |
| Engine | `LocalEngine.runOnDemandGraphAnalysis`, automatic path via `beginTaskAnalyzeGapAudit` / `runOrchestrationGapAudit({ analyzePhase: true })` |
| Docs walkthrough | `docs/TASK_WORKFLOW_LIFECYCLES.md` § “Scoped graph re-audit” |

**Run flow today**

1. User selects a gap-audit **host** task (brainstorm root or eligible discovery root).
2. **Automatic:** on entering **ANALYZE**, `beginTaskAnalyzeGapAudit` → tiered whole-graph `runOrchestrationGapAudit({ analyzePhase: true })`. **On-demand:** project **Analysis** tab → **Run analysis now** (`runOnDemandGraphAnalysis`).
3. Agent replies with GAP register, optional `TASK_BRIEF_PATCH:` blocks (human-oriented), and/or fenced **`graph-delta`** JSON / full `task_graphs.json`.
4. `applyGapAuditFromLastAssistant()` parses **only** `tryParseGraphDeltaFromAssistant` / `tryParseTaskGraphsFromAssistant` (`src/app/core/graph-json-extract.ts`) and applies via `api.applyGraphDeltaProposal` or `applyTaskGraphsDocument`—**no parser for `TASK_BRIEF_PATCH`**.

**Default partition selection:** search = all selectable partitions; amend = partitions with `done_count < task_count` (`refreshGraphGapAuditSelection` in store).

### Graph-delta application

| Concern | Location |
|--------|-----------|
| Op model | `src/app/core/graph-delta.ts` (`add_node`, `add_edge`, `patch_node`, `graduate_fog`, `resolve_decision`; source includes `runtime_proposal`) |
| Apply to project + tasks + edges | `src/app/core/graph-delta-apply.ts` (`applyGraphDeltaToProject`) |
| Engine persistence | `src/app/data/local-engine.ts` (`applyGraphDeltaProposal` → save project/tasks + `buildTaskGraphsDocument`) |
| Op counting in UI | `src/app/core/graph-delta-stats.ts` |

**Important:** `applyGraphDeltaProposal` validates and applies **all ops in one proposal**. There is no split between “auto” vs “needs approval”. `patch_node` replaces entire `brief` when provided (`patch.brief ?? current.brief`).

### Task / graph data model

| Data | Storage | Notes |
|------|---------|--------|
| Secrets, chat, orchestration run | `project_config.json` (local) | `Project.graph_orchestration` |
| Edges, coords, node briefs (git) | `task_graphs.json` | `Project.task_graph_edges`, per-node brief in graph document |
| Per-task runtime | `tasks/{task_id}/task_config.json` | `ProjectTask`: status, brief, `graph_id`, edges legacy fields, agents, manifests |
| Completed collateral | `repo_path` / `output_manifest` | Fed to agents via `buildInputDocumentsSection` (`input-documents.ts`) |

Edges: `tree`, `ordering`, `fork`, `join`, `cycle` (`docs/GRAPH_OF_AGENTS.md`, `task-graph.ts`). Orchestration dispatch respects plan edges and cross-graph approval (`orchestration-dispatch-diagnostics.ts`).

### Orchestration mode

| Concern | Location |
|--------|-----------|
| Run state | `src/app/core/graph-orchestration.ts` (`GraphOrchestrationRunState`, transitions, scope, dispatch rules) |
| Start / stop / pause / advance | `src/app/data/local-engine.ts` (`startGraphOrchestration`, `advanceGraphOrchestration`, `recordOrchestrationCompletions`, `autoDispatchReadyTasks`) |
| UI | Mindmap play on parent (`playTaskGraph` → `startGraphOrchestration(rootTaskId)`), toolbar stop/pause, blockers modal (`app.component.html`) |
| Completion hook | `updateTask` when `status === 'DONE'` → `void autoDispatchReadyTasks(projectId)` (async, non-blocking) |
| Serial dispatch | `orchestrationDispatchBatch` returns **one** task per advance (`compareOrchestrationDispatchOrder`) |
| In-flight gate | No new dispatch while any scoped task is `DOING` or `REVIEW` (unless paused by orchestration) |
| Auto-merge / auto-build | `tryOrchestrationAutoApproveFromReview`, `orchestrationShouldAutoExecutePlanBuild` (PR/review path—not gap audit) |
| Trace | `src/app/core/graph-orchestration-trace.ts` (in-memory per session) |

`recordOrchestrationCompletions` records `complete` transitions when `active_task_ids` tasks become `DONE`, then `advanceGraphOrchestration` dispatches the next executable task.

### Existing approval patterns

- **Cross-graph prerequisites:** orchestration blockers modal → `approveOrchestrationCrossGraphPrerequisite` → `approved_external_prereq_ids` on run state.
- **Graph-delta (global policy):** `docs/GRAPH_OF_AGENTS.md` — “Runtime graph mutations: Proposals — human accepts or rejects.” Generate Tasks / manual apply applies entire proposal.
- **Cross-graph brief edits (notify agent):** `ProjectTask.cross_graph_edit_rationale` injected on orchestration re-execute (`reExecuteOrchestrationTask`).

### AGENTS.md / verify

Any implementation must run `npm run verify` before push. Code tasks need DoD in `src/app/core/code-task-dod.ts`. Agents do **not** open PRs; Battleplan/humans do.

---

## Proposed design

### Feature flag and settings

Add orchestration-scoped settings (persisted on `GraphOrchestrationRunState` and/or project defaults):

| Setting | Default | Description |
|---------|---------|-------------|
| `auto_gap_audit_enabled` | `true` when orchestration starts (overridable) | Master toggle for this run |
| `auto_gap_audit_cadence_completions` | `1` | Run audit after every N task completions recorded in this run |
| `auto_gap_audit_max_amendments_per_run` | `25` | Cap auto-applied `patch_node` brief ops per audit response |
| `auto_gap_audit_max_runs_per_orchestration` | `200` | Fuse: stop scheduling audits for this run |
| `auto_gap_audit_notify` | `notice` | Surface auto-amend summary in UI notice + optional project event log |

Project-level defaults (optional follow-on) in `project_config.json` so the next orchestration inherits Chris’s preferred cadence.

### Gap audit host resolution

The audit agent turn runs on the **discovery / brainstorm host**, not on the task that just completed.

**Algorithm `resolveGapAuditHostTask(project, tasks, run)`:**

1. If `run.root_task_id` is set and `canShowTaskGraphGapAudit(thatTask)` → use it.
2. Else first task with `node_kind === 'brainstorm'` in the project.
3. Else first task matching `canShowTaskGraphGapAudit` that has discovery session or children partitions (`summarizeTaskGraphPartitions` non-empty).
4. If none → **disable auto audit** for this run; log `event` in orchestration trace (`fn: autoGapAudit`, `detail: no_host`).

This matches Chris’s intent (“from the root … brainstorm/research task”) while supporting mindmap play on a subtree (`root_task_id` without brainstorm kind).

### Scoped partitions under orchestration

Reuse `summarizeTaskGraphPartitions(project, tasks, { brainstormRootTaskId: host.task_id })`.

**Search graph ids:** all selectable partitions that **intersect orchestration scope** (`orchestrationScopeForRun`), where intersection = any task in partition with `task_id ∈ scope`.

**Amend graph ids:** same intersection, and `done_count < task_count` (as manual default), optionally also include partitions with recent completions in scope (configurable).

If intersection is empty, fall back to `__full_graph__` when legacy ungrouped graph (`task-graphs-document.ts`).

### Trigger and cadence

**Trigger point:** Inside `autoDispatchReadyTasks` (or immediately after `recordOrchestrationCompletions` succeeds with `completed.length > 0`), **before** `advanceGraphOrchestration`, when:

- `run.status === 'running'`
- `auto_gap_audit_enabled`
- `completions_since_last_audit >= cadence` (increment counter on each completion batch)
- No audit already `in_flight`
- No pending **structural** proposal awaiting human action (see below)
- Host task resolvable
- Host task does not have a pending agent reply (`pendingReply` equivalent at engine layer)

**Serialize audits:** Only one gap-audit agent run at a time per project. If a completion occurs while audit is in flight, set `audit_deferred = true` and coalesce to one follow-up after the in-flight audit finishes (max one deferred).

**After audit completes (success path):** classify ops → apply auto amendments → store structural queue → then call `advanceGraphOrchestration` (unless paused for approval).

### Analysis input (beyond today’s prompt)

Extend the automated prompt (wrapper around `buildScopedTaskGraphGapAuditMarkdown`) with an **orchestration context appendix**:

1. **Completed since graph creation / last audit:** list scoped tasks with `status === 'DONE'` (or `DONE` + `ABANDONED` summary): `task_id`, `title`, `graph_id`, link to `output_manifest` paths, short excerpt from `brief.report` if present.
2. **Just finished:** the triggering `from_task_id`(s) from the latest `complete` transition(s).
3. **In flight / review:** task ids in `run.active_task_ids` (do not amend briefs in ways that contradict active work without tagging).
4. **Orchestration scope:** explicit id list or `root_task_id` + `descendants_only`.
5. **Machine output contract** (required for automation):

```markdown
### Required machine outputs (orchestration mode)

Emit exactly two fenced JSON blocks:

1. `auto-amendments` — graph-delta proposal with ONLY `patch_node` ops where each patch sets `brief` (and optionally `prompt` only if identical to prior execute intent). No `title`, `node_kind`, or `loop_mode` changes.

2. `structural-proposal` — graph-delta proposal with any `add_node`, `add_edge`, `graduate_fog`, `resolve_decision`, title/kind changes, or `task_graphs.json` wholesale edits. If none, use `{ "proposal_id": "...", "source": "runtime_proposal", "created_at": "...", "ops": [] }`.
```

Steer the model away from `TASK_BRIEF_PATCH` for orchestration runs (optional: later add parser).

**Git sync:** Call `syncTaskGraphsToGitMirror` before sending (same as manual). On failure, continue audit with local mirror and log warning (do not block orchestration indefinitely).

### Task brief fields (canonical schema)

Battleplan’s pstack brief is defined in `src/app/core/task-brief.ts` as **`TASK_BRIEF_FIELDS`** — exactly **nine** string fields on `TaskBrief`. (`TaskBrief.git.working_branch` is separate metadata on the same object, not one of the nine release fields.)

| Field | One-line description |
|-------|----------------------|
| **goal** | What success looks like for this task — the outcome the agent should optimize for. |
| **scope** | Boundaries of the work: what is in, what is explicitly out, and how it relates to sibling tasks. |
| **context** | Background the agent needs: specs, WPs, homonyms, repo paths, and pointers to upstream decisions. |
| **acceptance** | Testable completion criteria — owned deliverables, behaviors, and evidence the task must satisfy. |
| **verify** | How to prove acceptance: commands, file paths, APIs, or review steps (including DoD for code tasks). |
| **timebox** | Expected effort or deadline guidance for planning and grilling (not a hard scheduler). |
| **forbidden** | Hard negatives: things the agent must not do (e.g. merge policy, scope creep, closing before a GAP is resolved). |
| **report** | What to write back when finishing: summary shape, links, and ledger-style completion notes. |
| **standing** | Persistent rules that apply across turns for this task (standing orders alongside DAR/chat). |

**Not brief fields (never auto-amended via brief patch):** `ProjectTask` dependencies, `sibling_dependencies`, `task_graph_edges`, `graph_id`, `status`, agent ids (`code_agent_id`, `research_agent_id`), `connector_kind`, `node_kind`, `loop_mode`, `title`, `prompt` / DAR / `initial_prompt`. Changes to those use the **structural** path (`add_edge`, `patch_node` non-brief keys, etc.).

### Classifier: amendment vs structural

Implement `classifyGraphDeltaOps(ops, tasksById, options)` in new module e.g. `src/app/core/graph-delta-classify.ts`:

| Op | Classification | Notes |
|----|----------------|-------|
| `patch_node` with **only** `brief` | **Candidate auto-amendment** | Split per-field; run blast-radius rubric for sensitive fields (below) |
| `patch_node` with `title`, `node_kind`, `loop_mode`, or `prompt` | **Structural** | Prompt/title change = execute intent / identity change |
| `patch_node` with `brief.git` / `working_branch` | **Structural** | Branch policy affects git sync and merges |
| `add_node`, `add_edge`, `graduate_fog`, `resolve_decision` | **Structural** | Includes **all dependency / edge** changes |
| Full `task_graphs.json` in reply | **Structural** | Never auto-apply under orchestration |

### Auto-approval policy by brief field

**Default:** fields not listed as sensitive below are **auto-approved** when present in a `patch_node.brief` (subject to global guardrails: amend partition, max ops, `BLOCKED`/`ABANDONED`).

| Field | Sensitivity | Treatment |
|-------|-------------|-----------|
| **goal** | **High sensitivity** | Blast-radius rubric (Low / Medium / High). Low & Medium → auto + logged diff + revert; High → structural approval item (same modal as `add_node` / `add_edge`). |
| **scope** | **High sensitivity** | Same rubric as **goal**. |
| **acceptance** | **High sensitivity (deliverables / interfaces)** | Same rubric as **goal** — acceptance edits change what downstream tasks assume is “done” and what artifacts exist. |
| **verify** | **Moderate** | Auto-approve **clarifications** (typos, reorder, same commands/paths). If diff introduces **new** path/command/API tokens not in the before text, or removes a verify step → run the **same rubric** as goal (treat as deliverable/interface change). |
| **context** | **Moderate** | Auto-approve when diff only clarifies existing pointers. If diff adds **new** repo roots (`frontend/`, `faas/`, new `graph_id` / partition references) or new external surfaces → rubric on **goal** tier (often Medium). |
| **forbidden** | **Moderate** | Auto-approve additive guardrails. If diff **removes** a prohibition or adds “do not merge / do not ship” that contradicts an in-flight `DOING` task → rubric; default **Medium** minimum. |
| **timebox** | **Low** | Auto-approve; log diff. |
| **report** | **Low** | Auto-approve; log diff (completion collateral only). |
| **standing** | **Low–moderate** | Auto-approve unless diff changes merge/release policy language → then rubric as **acceptance**-class. |

**Per-patch tier:** When a single `patch_node` changes multiple brief fields, compute tier **per sensitive field** and take the **maximum** (highest) tier for the whole op. Non-sensitive fields in the same op still apply on auto path when the op is not downgraded.

**Per-task status (non-rubric overrides):**

| Task status | Policy |
|-------------|--------|
| `TODO` | Apply when tier is Low or Medium; set `cross_graph_edit_rationale` (GAP ids). |
| `DOING` / `REVIEW` | Apply when tier is Low or Medium to stored brief; rationale on **next** steer / re-execute; **do not** abort current Cursor run. |
| `DONE` | Rubric only (no separate “non-goal” bypass); status feeds **deterministic score** (below). |
| `BLOCKED` / `ABANDONED` | **No auto apply** — entire op → structural bundle. |

### Blast-radius rubric (goal, scope, acceptance — and verify/context when escalated)

**Purpose:** Replace string-similarity guards with a **blast radius** estimate: how much of the running graph would be invalidated if the amendment were wrong.

**Outputs:** `low` | `medium` | `high` per sensitive field change (then max per op).

| Tier | Orchestration behavior |
|------|-------------------------|
| **Low** | Auto-apply; append amendment log with field diff; user notice. |
| **Medium** | Auto-apply + log + notice **highlighting Medium** (dependents count, status). |
| **High** | Do **not** apply; attach op (or field-level sub-item) to **structural approval** queue with rubric explanation for the human. |

**Combination rule:** Compute a **deterministic tier** and an **LLM-judged tier**. If they disagree, take the **higher** tier (more conservative).

#### Deterministic signals (computable in `src/app/core/brief-blast-radius.ts`)

Use project `task_graph_edges` (+ legacy `dependencies` / `sibling_dependencies` for reachability) and orchestration scope.

| Signal | Computation | Tier bump (points) |
|--------|-------------|-------------------|
| **Dependent count** | Unique tasks with an incoming prerequisite from patched task: `outgoingEdges(patch.task_id)` → `to_task_id`, plus tasks listing `patch.task_id` in `dependencies` / `sibling_dependencies`. Count only tasks in orchestration scope unless `include_cross_scope_dependents` setting is on. | 0 if 0; +10 if 1–2; +25 if 3–5; +40 if ≥6 |
| **Dependent depth** | BFS from patched task along prerequisite edges **to** dependents (max hops to reachable non-`DONE` tasks). | +5 × depth, cap +30 |
| **Cross-partition dependents** | Any dependent with `graph_id !== patched.graph_id` (or child-root subtree mismatch). | +20 |
| **Task status** | `BLOCKED`/`ABANDONED` → force **high** (stop). `DONE` → +25. `DOING`/`REVIEW` → +20. `TODO` → +0. |
| **Deliverable delta** | On changed field text, compare bullet/list lines (`-`, `*`, numbered lists). **Clarify:** same bullet count, each line &lt;40% token edit. **Edit:** same count, larger edits. **Add/remove:** bullet count changes or explicit “new deliverable” / “out of scope” phrases. | clarify +0; edit +15; add/remove +35 |
| **Interface / artifact delta** | New tokens matching path-like (`src/…`, `battleplan/…`), `` `npm …` ``, API/route/schema keywords in diff. | +10 per new path/command (cap +30) |
| **Textual delta (goal∥scope∥field)** | Token-level Levenshtein ratio `change / max(len(before), len(after))` on the sensitive field being scored. | +0 if &lt;10%; +15 if 10–25%; +25 if 25–40%; +40 if &gt;40% |

**Deterministic score → tier:** `sum(points)` → **low** 0–24, **medium** 25–59, **high** ≥60 (constants tunable in tests).

**Deliverable clarify vs expand:** If bullet count unchanged and no new path/command tokens, treat as clarify even when wording changes (often **low** for leaf tasks).

#### LLM-judged tier

After deterministic scoring, call a **small, local classifier** (same host audit agent in structured JSON follow-up, or a dedicated cheap completion) with:

- Before/after snippets for changed sensitive fields  
- Dependent count / depth / titles (no secrets)  
- Patched task status  

Model returns `{ "blast_radius": "low"|"medium"|"high", "rationale": "..." }`.

**Mapping:** low → low, medium → medium, high → high.

**Disagreement:** `final_tier = max(deterministic_tier, llm_tier)` using order low &lt; medium &lt; high.

**Failure:** If LLM unavailable, use deterministic tier only; if deterministic forced high, never downgrade.

#### Worked examples

**Example 1 — Low:** Task `T-leaf` (`TODO`, 0 dependents). **goal** fix: “Implement login API” → “Implement login API per OpenAPI spec section 2”. **scope** adds one sentence clarifying “no mobile client”. Deterministic: 0 dependents, clarify deliverables, ~8% text → score ~8 → **low**. LLM: **low**. **Auto-apply.**

**Example 2 — Medium:** Task `T-mid` (`TODO`, 2 dependents in same `graph_id`, depth 1). **acceptance** adds explicit evidence path for an existing bullet (new `` `src/app/auth.service.spec.ts` `` in verify-style wording inside acceptance). Deterministic: +10 dependents +10 path +15 edit → ~35 → **medium**. LLM: low. **Max → medium. Auto-apply** with notice “2 downstream tasks”.

**Example 3 — High:** Task `T-done` (`DONE`, 5 dependents, depth 2, one dependent in another partition). **goal** replaced: from “Spike Hermes connector” to “Ship production Hermes connector with SLA dashboards”. Deterministic: +40 dependents +10 depth +25 DONE +20 cross-partition +40 text → **high**. LLM: high. **Structural approval** — human must accept before brief stored.

**Example 4 — Medium (signals disagree):** Task `T-run` (`DOING`, 1 dependent). **scope** expands to include `faas/` when before was `frontend/` only. Deterministic: +10 dependent +20 DOING +20 cross-surface paths → **medium**. LLM: **high** (“new backend surface while task in flight”). **Max → high** → approval required.

### Global guardrails (all auto paths)

- Cap ops per response (`max_amendments_per_run`).
- Drop patches for `task_id` not in amend partition list.
- No task deletes (not in graph-delta today).
- Split a single agent op into **auto bundle** + **structural bundle** when only some fields hit **high**.

**Brief merge vs replace:** **Field-wise merge** for auto path: only overwrite brief fields present in patch; omitted fields unchanged. (`applyBriefPatch` in orchestration auto path only.)

**Amendment log entry** (extend): `blast_radius_tier`, `deterministic_score`, `llm_tier`, `dependents_summary`, per-field diffs.

### Auto-applied amendments: audit, notify, revert

**Persist on run state** (`GraphOrchestrationRunState` extension):

```ts
interface OrchestrationGapAuditState {
  completions_since_last_audit: number;
  audits_started: number;
  in_flight?: { audit_id: string; host_task_id: string; started_at: string; trigger_task_ids: string[] };
  deferred_after_in_flight?: boolean;
  pending_structural?: PendingStructuralProposal; // see UI section
  amendment_log: GapAuditAmendmentLogEntry[]; // bounded, e.g. last 100
}
```

Each `GapAuditAmendmentLogEntry`:

- `audit_id`, `at`, `trigger_task_ids`, `proposal_id`
- `patches`: `{ task_id, title, fields_changed[], before: TaskBrief, after: TaskBrief, blast_radius_tier, deterministic_score?, llm_tier?, dependents_summary?, rationale? }`
- `reverted_at?` / `revert_of?`

**Apply path:** new `applyOrchestrationAutoAmendments(projectId, proposal, context)` in `local-engine.ts`:

1. Classify + split ops; run **brief blast-radius** per sensitive field; route **high** ops to `pending_structural`.
2. For each Low/Medium patch: `updateTask` brief + `cross_graph_edit_rationale`.
3. `flushTaskGraphsDocument` / git sync (async).
4. Append amendment log; `orchTrace` event with counts.
5. **Notify human:** project notice + optional badge on orchestration toolbar (“3 briefs auto-updated”) linking to amendment log modal.

**Revert:** UI action per log entry (or batch revert for one audit): restore `before` brief via `updateTask`, append revert entry. Does not rewind structural approvals.

### Structural changes: approval screen

**Data:** `PendingStructuralProposal` on run state:

- `proposal_id`, `audit_id`, `created_at`, `summary_markdown` (agent’s GAP / rationale text excerpt)
- `proposal: GraphDeltaProposal` (structural ops only)
- `items`: denormalized rows for UI — each op with display title, affected task ids, implied edges diagram text
- `status: 'pending' | 'partially_applied' | 'rejected' | 'expired'`

**UX (new modal or slide-over):** “Orchestration graph changes — approval required”

- Shown automatically when structural ops non-empty; badge on orchestration toolbar until resolved.
- List ops with checkboxes (default on); show **new edges** as `from → to (kind)` for `add_edge`; show new task titles and suggested parents.
- For **high** blast-radius `patch_node` brief ops: show field-level diff summary, dependent count/depth, and deterministic + LLM rationale (same row as structural ops).
- Actions: **Approve selected**, **Reject all**, **Defer** (keeps blocking dispatch—see behavior).
- On approve: `applyGraphDeltaProposal` with filtered ops; record transition `kind: recover` or new `kind: gap_audit_apply_structural` with detail; clear pending; resume advance.
- Per-item reject: remove op from bundle; if bundle empty, clear pending.

Reuse styling from `orchestration-blockers-modal` (`app.component.html`).

**Data flow**

```
recordCompletions → scheduleAutoGapAudit → sendTaskMessage(host)
  → watch host chat → parse auto-amendments + structural-proposal
  → apply auto → set pending structural → notify
  → human approves → applyGraphDeltaProposal → advanceGraphOrchestration
```

### Orchestration behavior while audit / approval pending

| Phase | Dispatch | In-flight agents |
|-------|----------|------------------|
| Gap audit **in flight** (host agent running) | **Pause** `advanceGraphOrchestration` (do not dispatch next task). Current scoped in-flight task may still finish. | Continue until DONE; completions queue deferred audit |
| **Structural approval pending** | **Pause** dispatch (recommended default) | Continue in-flight; new dispatch blocked until approval or reject |
| Auto-amendments only | **Resume** immediately after apply | Unaffected |

Rationale: new nodes/edges while the scheduler runs causes race conditions (dispatch order vs new prerequisites). Chris can opt into “dispatch TODO unaffected by pending structural” in a later iteration—default is safer pause.

**Interaction with `orchestrationExecutableTasks`:** Optional hard gate `orchestrationGapAuditBlocksDispatch(run)` checked in `advanceGraphOrchestration`.

### Failure handling, cost, rate limits

| Failure | Behavior |
|---------|----------|
| Host chat send fails | Log error; increment failure counter; skip audit; **still** `advanceGraphOrchestration` |
| Agent timeout / no JSON blocks | Log; optional single retry with steer “emit machine JSON only”; then continue orchestration |
| Invalid auto amendments | Drop invalid ops; log; apply valid subset |
| Git sync failure | Log warning; apply local amendments |
| Max audits / max amendments | Fuse; trace `detail: rate_limited` |

**Cost:** Each audit is a full Cursor/research agent turn on the host—roughly 1 extra LLM call per cadence × completions. With default cadence 1, expect ~1 audit per completed task (high). Document in UI settings.

**Loop guard:** If structural approval adds only new `TODO` tasks without changing briefs, do not immediately re-trigger audit until those complete. If auto-amendments count is 0 for three consecutive audits while completions continue, exponential backoff cadence (optional) or notify “audit not improving briefs”.

### Concurrency summary

```mermaid
sequenceDiagram
  participant TaskA as Executing task
  participant Orch as local-engine orchestration
  participant Host as Gap audit host chat
  participant Human as Human

  TaskA->>Orch: status DONE
  Orch->>Orch: recordOrchestrationCompletions
  Orch->>Host: auto gap audit message (if cadence)
  Note over Orch: advance paused
  Host-->>Orch: reply (auto + structural JSON)
  Orch->>Orch: apply auto amendments + log
  alt structural ops
    Orch->>Human: approval modal
    Human->>Orch: approve subset
    Orch->>Orch: applyGraphDeltaProposal
  end
  Orch->>Orch: advanceGraphOrchestration
```

---

## Decision ledger / decision propagation

### Symptom (orchestration today)

Chris answers a decision on task **A** (grilling / chat). Task **A** runs and completes. Task **B** (dependent) starts in a **new** Cursor session and asks the **same** questions again. The decision never reached **B**’s prompt context, or it was never captured in durable form.

### Investigation: how decisions are captured today

| Mechanism | Where | What is stored | Reaches task N+1? |
|-----------|--------|----------------|-------------------|
| **Grilling Q&A in chat** | Agent emits `❓ **Qn**` blocks; parsed by `parseGrillingQuestions` (`agent-interaction-prompt.ts`) | Question ids are ephemeral (`q1`, `q2` from regex); human reply via Send or `formatGrillingReplyAcceptRecommendations` → **chat message only** (`local-engine.record` → local message store in `project_config` / task chat files, **not git**) | **No** — downstream `launchWithFirstMessage` does not load upstream chat transcripts |
| **Grilling UI “accept recommendations”** | `store.acceptAgentGrillingRecommendations` → `sendTaskMessage` with formatted answers (`agent-interaction-prompt.ts`) | Same as chat; **no** write to `task.brief.context` or ledger | **No** |
| **Target-project question ids (e.g. H1, G1–G6)** | May appear in agent text per **target repo** `AGENTS.md` rules; Battleplan does not assign or persist them | Not modeled in Battleplan types | **No** |
| **REVIEW / plan approval** | `CURSOR_EXECUTE_PLAN_USER_MESSAGE`, merge approve (`agent-interaction-prompt.ts`, `local-engine` approve paths) | Recorded as user chat intent; plan markdown in assistant turn | **No** structured propagation; only if agent copies plan into artifacts |
| **Cross-graph orchestration approval** | `approveOrchestrationCrossGraphPrerequisite` → `approved_external_prereq_ids` on run (`graph-orchestration.ts`, `orchestration-dispatch-diagnostics.ts`) | **Dependency unblock only** (task id approved), not semantic Q&A | **No** decision text |
| **Task brief `context`** | `ProjectTask.brief` / git node in `task_graphs.json` | Static unless human edits or gap audit applies | **Only** what was already in brief at dispatch |
| **Task completion handoff** | `buildTaskHandoff` on DONE (`task-handoff.ts`, set in `local-engine` merge / no-review complete paths) | `summary` ≈ PR title / `pr_message`, branch, sha, artifacts — **not** grilling decisions | **Partial** — `upstreamHandoffMarkdown` passes summary to **tree parents’ children only** |
| **Upstream handoff injection** | `upstreamHandoffMarkdown` (`local-engine.ts`) | Iterates **`normalParentIds`** (tree child-link parents only), not full `task_graph_edges` prerequisites | **Misses** ordering/sibling upstream tasks; summary rarely contains decisions |
| **Input documents** | `buildInputDocumentsSection` (`input-documents.ts`) | Folder paths + `output_manifest` entries from **graph prerequisites** | **No** decision semantics; files may exist but agents re-ask anyway |
| **Sibling dependency hint** | `launchWithFirstMessage` | One line: completed task ids | **No** decision content |
| **Output artifacts** | `repo_path`, staged `inputs/` on execute | Agent-written markdown in repo | **Maybe**, if downstream agent reads files — **not guaranteed** in prompt |
| **Generate Tasks / discovery index** | `graph_discovery_index` (`graph-discovery.ts`, local `project_config`) | Partition summaries — not per-decision | **No** for execution tasks |

### Root cause(s) (file-level)

1. **No durable decision store** — human answers exist only in **local chat** (`local-engine.ts` `record` / `saveMessage`), which is explicitly excluded from git in `docs/BATTLEPLAN_STORAGE_V2.md`.
2. **Dispatch context is launch-prompt-sized** — each task’s first run uses `launchWithFirstMessage` (`local-engine.ts` ~4525–4566): brief + `buildInputDocumentsSection` + `upstreamHandoffMarkdown` + DAR; **no** upstream transcript and **no** decision rollup.
3. **Handoff does not capture decisions** — `task.handoff.summary` is set from PR message / title on complete (`local-engine.ts` ~2977, ~3946), not from parsed Q&A.
4. **Narrow upstream linking** — `upstreamHandoffMarkdown` uses `normalParentIds` (`dependencies.ts`), not `collectUpstreamTaskIds` / full prerequisite edges (`input-documents.ts`), so many graph dependencies never contribute context.
5. **Brief context not updated on answer** — `updateTask` brief patches are manual or gap-audit-driven; answering grilling does not append to `brief.context`.
6. **Ephemeral question ids** — `parseGrillingQuestions` ids (`q1`) are not stable across tasks or aligned with project grilling registries (e.g. customer_app **H1/G1**).
7. **Orchestration re-execute** tells the agent to “keep prior chat history” (`buildOrchestrationReExecuteMessage` in `agent-run-response.ts`) but **only for the same task’s agent** — task **B** still has a blank session.

Auto gap audit without a ledger **helps** briefs but does not fix capture at the moment the human answers; propagation must be **first-class**.

### Decision record (structured, git-synced)

**Storage (recommended):** new document alongside task graphs, same sync/push/pull pipeline as `task_graphs.json`:

| Location | Git path |
|----------|-----------|
| Local | `{BATTLEPLAN_ROOT}/projects/{project_id}/decision_ledger.json` |
| Remote | `battleplan/projects/{project_id}/decision_ledger.json` on **Source Branch** |

Mirror `TASK_GRAPHS_LOCAL_FILE` pattern in `task-graphs-document.ts` (`read` / `write` / `buildDecisionLedgerDocument` / `syncDecisionLedgerToGitMirror`). Optional `format_version` on project (`decision_ledger_format_version`).

**Entry schema (`DecisionLedgerEntry`):**

| Field | Type | Description |
|-------|------|-------------|
| `decision_id` | string | Stable id: `dec-{uuid}` or project-scoped slug (`H1`, `G3`) when agent/human supplies one |
| `question` | string | Normalized question text (title + body) |
| `chosen_option` | string | Selected answer / option label |
| `rationale` | string? | Why (human or agent) |
| `decided_by` | `'human' \| 'agent' \| 'system'` | Source |
| `decided_at` | ISO string | Timestamp |
| `source_task_id` | string | Task where decision was made |
| `source_message_id` | string? | Chat message id |
| `source_run_id` | string? | Cursor run id |
| `scope` | object | Default `{ kind: 'graph', graph_id }`; also `project`, `cross_graph`, `subtree` (`root_task_id`) |
| `status` | `'active' \| 'superseded' \| 'revoked'` | Lifecycle |
| `superseded_by` | string? | `decision_id` |
| `supersedes` | string? | Prior `decision_id` |
| `affects_task_ids` | string[]? | Tasks whose briefs/behavior this decision is meant to guide |
| `affects_brief_fields` | string[]? | e.g. `context`, `acceptance` |
| `tags` | string[]? | e.g. `auth`, `partition:mds` |
| `dedupe_key` | string? | Hash of `scope + normalized question` for merge |

**Document envelope:**

```json
{
  "project_id": "...",
  "format_version": 1,
  "updated_at": "...",
  "git": { "source_branch": "..." },
  "entries": [ /* DecisionLedgerEntry[] */ ]
}
```

**Consumption audit (local + optional git):** on each dispatch, append to `ProjectTask.handoff.metadata.decision_ids_injected` or `task_config` `last_dispatch_decision_ids` so UI can show “consumed by task B at …”.

### Capture (reliable at decision time)

**Priority order (all dedupe on `dedupe_key` within scope):**

1. **Human answer — structured UI (primary)**  
   Extend grilling panel (`app.component.html` + `agent-interaction-prompt.ts`): when `resolveAgentInteractionPrompt` returns questions, optional per-question answer fields (default = recommended). On **Send** or **Accept recommendations**, before `sendTaskMessage`, call `recordDecisionsFromGrilling({ task, questions, answers, decided_by: 'human' })`.

2. **Human answer — chat with pairing**  
   If user sends freeform text while prior assistant turn had parsed questions, match `Q1 (title): answer` lines (`formatGrillingReplyAcceptRecommendations` shape) to questions and record.

3. **Agent-emitted `BATTLEPLAN_DECISION` (primary for agent-finalized decisions)**  
   Plain-line token (**gap-closure [D3](auto-analyze-graph-orchestrate-GAPS-PLAN.md#d3--hard-cutover-plain-line-agent-handoffs-approved)**; hard cutover ~10:25 PM ET):

   ```text
   BATTLEPLAN_DECISION
   QUESTION: …
   CHOSEN_OPTION: …
   RULE_TYPE: graph
   SCOPE: graph:<graph_id>
   ```

   On assistant message persist, `tryParseBattleplanDecisionFromAssistant` → upsert ledger entries (`decided_by: 'agent'` unless `DECIDED_BY: human`). **No** fenced ```decision``` JSON in gap-closure PR.

4. **REVIEW / merge confirmations**  
   Map high-signal intents (`CURSOR_EXECUTE_PLAN_USER_MESSAGE`, approve merge) to system decisions where the assistant turn included explicit decision ids in plan markdown (optional v1).

5. **Fallback — extract from completed task**  
   When task → `DONE`, scan last N messages for grilling Q&A / inference (**not** legacy fences); propose entries with `decided_by: 'system'`. Lower trust — **22-A** / `pending_confirm` per gap plan.

**Cross-graph orchestration approval:** record a synthetic decision entry `kind: prerequisite` linking `from_task_id` → approved downstream scope (metadata only); does not replace semantic Q&A.

**Git:** `recordDecision*` updates local JSON + `buildTaskGraphsDocument`-style flush; **sync with same button/path as task graphs** (extend `syncTaskGraphsToGit` or parallel `syncDecisionLedgerToGit`).

### Propagation (dispatch → prompt)

**Resolver `decisionsForTask(task, project, tasks, edges, ledger)`:**

- Collect prerequisite task ids: `collectUpstreamTaskIds(task, tasks, edges)` (`input-documents.ts`).
- Include all **active** entries where:
  - `scope.kind === 'project'`, or
  - `scope.graph_id === task.graph_id` (default graph-scoped), or
  - `scope.subtree` contains `task.task_id`, or
  - `source_task_id` ∈ prerequisite set, or
  - `affects_task_ids` includes `task.task_id`.
- Exclude `superseded` / `revoked`.
- Sort: project-wide first, then by `decided_at`, stable tie-break `decision_id`.

**Injector `formatDecisionsAlreadyMadeBlock(entries)`** — appended in:

- `launchWithFirstMessage` system section (`local-engine.ts`)
- `buildOrchestrationReExecuteMessage` / orchestration execute (`agent-run-response.ts`)
- `feedbackPrompt` for ongoing task chat (`local-engine.ts`)

Example block:

```markdown
## Decisions already made — do not re-ask

The following decisions are binding for this task. Before asking the human, check this list.
If you need a different answer, emit **`BATTLEPLAN_RULE_CONFLICT`** (see agent contract) — do not repeat the question.

- **G4** (task auth-login, graph mds): Use session cookies, not JWT in localStorage. Rationale: …
- **H2** (task auth-login): MFA deferred to phase 2.
```

**Agent contract** (append to execute preamble / `NO_HUMAN_REVIEW` neighborhood in `agent-run-response.ts`):

- Before emitting `❓` grilling questions, search the **Decisions already made** block and brief `context`.
- If covered → cite `decision_id` and proceed; do **not** ask the human.
- To challenge → **`BATTLEPLAN_RULE_CONFLICT`** + **`REVIEW_BRANCH:`** + **`CONFLICT:`** lines → **Conflicts** drawer; proposed ledger changes live on the review sub-branch; **no** duplicate grilling.

Record `decision_ids_injected` on dispatch for consumption UI.

### Tie-in with auto analyze-graph

Each post-completion gap audit (`§ Trigger and cadence`) also **reconciles the ledger**:

1. Load `decision_ledger.json` + completed-task outputs listed in orchestration appendix.
2. **Extract** new decisions (agent **`BATTLEPLAN_DECISION`** tokens, missed capture fallback).
3. **Mark superseded** when audit finds conflicting brief patches or new decision with same `dedupe_key`.
4. **Propose brief amendments** that fold active decisions into downstream `brief.context` / `acceptance` (blast-radius rubric applies).
5. **Structural:** new tasks/edges to implement a decision → `structural-proposal`; revoked/supersede-all on graph partition → human approval if scope is `project` or affects many dependents.

Prompt appendix for orchestration audit: include serialized active decisions for amend partitions.

### Human UX

- **Project → Decisions** (or Graph tab sidebar): filter by `graph_id`, status, source task.
- **Actions:** edit `chosen_option` / rationale (writes new version via supersede chain), **revoke**, **supersede** manually.
- **Consumption:** per decision, list tasks that injected it (`decision_ids_injected` on dispatch); per task, list decisions received on last execute.
- **Conflicts:** queue from **`BATTLEPLAN_RULE_CONFLICT`** with link to ledger entry.

### Decision ledger — data model / files (additions)

| File | Change |
|------|--------|
| `src/app/core/decision-ledger.ts` | **New** — types, validation, dedupe, scope matching, `decisionsForTask` |
| `src/app/core/decision-ledger-document.ts` | **New** — JSON document build/parse (mirror `task-graphs-document.ts`) |
| `src/app/core/decision-plain-line-parse.ts` | **New** — `tryParseBattleplanDecisionFromAssistant`, `tryParseBattleplanRuleConflictFromAssistant` (**D3**; replaces fence parsers) |
| `src/app/core/decision-propagate.ts` | **New** — `formatDecisionsAlreadyMadeBlock`, agent contract markdown |
| `src/app/data/local-engine.ts` | Record on Send/grill; inject on launch/re-execute/feedback; DONE fallback extract; sync git |
| `src/app/data/repo*.ts` | read/write `decision_ledger.json` |
| `src/app/state/battleplan-store.service.ts` | Ledger signals, CRUD, sync |
| `src/app/app.component.html` | Decisions panel; conflict banner; grilling structured answers |

### Decision ledger — tests

| File | Focus |
|------|--------|
| `decision-ledger.test.ts` | Scope filter, supersede chain, dedupe |
| `decision-propagate.test.ts` | Block formatting, prerequisite rollup |
| `decision-plain-line-parse.test.ts` | Parse **`BATTLEPLAN_DECISION`** / **`BATTLEPLAN_RULE_CONFLICT`** tokens |
| **`local-engine.decision-propagation.test.ts`** | **Regression:** record decision on task **A** → execute task **B** → launch prompt contains `decision_id` and “do not re-ask”; mock agent must not receive duplicate question text |

---

## Data model / API / UI changes (by file)

### Core types

| File | Change |
|------|--------|
| `src/app/core/graph-orchestration.ts` | Extend `GraphOrchestrationRunState` with `gap_audit?: OrchestrationGapAuditState`; optional new transition kind `gap_audit_*` |
| `src/app/core/graph-delta.ts` | Add source `orchestration_auto_gap_audit`; document dual-block convention |
| `src/app/core/graph-delta-classify.ts` | **New** — classify ops, split auto vs structural, brief merge |
| `src/app/core/brief-blast-radius.ts` | **New** — dependents, deterministic score, tier + LLM hook |
| `src/app/core/graph-delta-orchestration-parse.ts` | **New** — parse `auto-amendments` + `structural-proposal` from assistant markdown |
| `src/app/core/brainstorm-frontier-probe.ts` | `buildOrchestrationScopedGapAuditMarkdown(...)` wrapping scoped audit + orchestration appendix |
| `src/app/core/gap-audit-host.ts` | **New** — `resolveGapAuditHostTask`, partition ids for scope |
| `src/app/core/task-brief-diff.ts` | **New** — field-level diff for log / UI |
| `src/app/core/decision-ledger.ts` | **New** — entry types, scope, dedupe, `decisionsForTask` |
| `src/app/core/decision-ledger-document.ts` | **New** — git-synced `decision_ledger.json` |
| `src/app/core/decision-plain-line-parse.ts` | **New** — parse **`BATTLEPLAN_DECISION`** / **`BATTLEPLAN_RULE_CONFLICT`** (**D3**) |
| `src/app/core/decision-propagate.ts` | **New** — inject “Decisions already made” block + agent contract |

### Engine

| File | Change |
|------|--------|
| `src/app/data/local-engine.ts` | Gap audit: `scheduleAutoGapAuditAfterCompletions`, `runOrchestrationGapAudit`, `onGapAuditAssistantReply`, `applyOrchestrationAutoAmendments`, dispatch gates. **Decisions:** record on grill/Send, parse assistant blocks, DONE fallback, inject on `launchWithFirstMessage` / re-execute / `feedbackPrompt`, git sync |
| `src/app/api/battleplan-api.service.ts` | Approve/reject structural, amendment log/revert; **ledger** list/upsert/revoke/supersede/sync |

### Store / UI

| File | Change |
|------|--------|
| `src/app/state/battleplan-store.service.ts` | Signals: pending structural, amendment log, audit in flight; actions approve/reject/defer; orchestration start options for auto audit settings |
| `src/app/app.component.html` | Orchestration toolbar badge; gap audit + structural modals; **Decisions** panel; grilling structured answers; decision conflict banner |
| `src/app/app.component.ts` | Wire modals, labels |
| `src/styles.scss` | Modal / list styles (mirror `orchestration-blockers-*`) |

### Docs

| File | Change |
|------|--------|
| `docs/TASK_WORKFLOW_LIFECYCLES.md` | Orchestration auto gap audit + decision ledger |
| `docs/GRAPH_OF_AGENTS.md` | Brief auto amend exception; canonical decisions in ledger |
| `docs/BATTLEPLAN_STORAGE_V2.md` | `decision_ledger.json` local/git table |
| `docs/specs/auto-analyze-graph-orchestrate.md` | This spec |

### Tests (new / extended)

| File | Focus |
|------|--------|
| `graph-delta-classify.test.ts` | Op classification, field sensitivity table, split high-tier ops |
| `brief-blast-radius.test.ts` | Dependent graph, deterministic points → tier; disagreement = max; examples 1–4 |
| `graph-delta-orchestration-parse.test.ts` | Dual JSON fences |
| `gap-audit-host.test.ts` | Host resolution, partition ∩ scope |
| `local-engine.orchestration-gap-audit.test.ts` | Trigger cadence, pause advance, apply + pending structural |
| `graph-orchestration.test.ts` | `orchestrationGapAuditBlocksDispatch` |
| `decision-ledger.test.ts` | Scope, supersede, dedupe |
| `decision-propagate.test.ts` | Prompt block + prerequisite rollup |
| `decision-plain-line-parse.test.ts` | Plain-line decision / rule-conflict tokens |
| `local-engine.decision-propagation.test.ts` | **Regression:** decision on task A → task B launch includes ledger |

---

## Testing plan

1. **Unit:** Classifier, **brief blast-radius rubric**, gap-audit parsers, host resolution, brief merge/diff, **decision ledger** scope/dedupe/supersede, propagation block formatting, rate limits.
2. **Integration (orchestration + gap audit):** Completion → audit → dual proposals → Low/Medium auto / High structural → dispatch pause → approve.
3. **Integration (decision propagation):** Record decision when human answers grilling on task **A** → mark **A** DONE → orchestration dispatches **B** → assert `launchWithFirstMessage` / Cursor `createAgent` prompt contains decision id + “do not re-ask”; optional e2e with mock agent that would have re-asked without block.
4. **Regression:** Manual gap audit unchanged when orchestration idle; decisions sync round-trip with git mirror mock.
5. **Edge:** Audit in-flight defer; git sync failure; supersede chain; **`BATTLEPLAN_RULE_CONFLICT`** surfaced without duplicate question.
6. **Verify:** Full `npm run verify`; >80% coverage on new modules per `code-task-dod.ts`.

---

## Implementation plan (ordered commits)

Branch: `cursor/auto-analyze-graph-orchestrate-61b3` (implementation continues on same or stacked branch after spec approval).

1. **docs:** This spec + storage doc pointers (ongoing on spec branch).
2. **decision ledger core:** `decision-ledger.ts`, `decision-ledger-document.ts`, repo read/write, git sync hook (mirror task graphs), tests.
3. **decision capture + propagate:** `decision-plain-line-parse.ts`, `decision-propagate.ts`, record on grill/Send, inject `launchWithFirstMessage` / re-execute / `feedbackPrompt`, agent contract string, **regression test A→B**.
4. **decision UX:** Decisions panel (view/edit/revoke/supersede), consumption display, optional structured grilling answers.
5. **orchestration gap audit types:** `OrchestrationGapAuditState`, transition kinds, settings on `newGraphOrchestrationRun`.
6. **classify + rubric + parse:** `graph-delta-classify.ts`, `brief-blast-radius.ts`, `graph-delta-orchestration-parse.ts`, tests.
7. **host + partitions + audit prompt:** `gap-audit-host.ts`, `buildOrchestrationScopedGapAuditMarkdown` + ledger reconcile appendix, tests.
8. **engine gap-audit trigger/apply:** Schedule, mutex, dispatch gate, auto-amend + structural queue, ledger reconcile in `onGapAuditAssistantReply`.
9. **API surface:** Structural approve/revert + ledger CRUD/sync.
10. **store + UI:** Orchestration badges, structural + amendment modals, cadence settings.
11. **docs:** `TASK_WORKFLOW_LIFECYCLES.md`, `GRAPH_OF_AGENTS.md`, `BATTLEPLAN_STORAGE_V2.md`.
12. **hardening:** DONE fallback extract, rule-conflict token flow, rate limits, backoff, `npm run verify`.

**Note:** Commits **2–4** (decision ledger) address Chris’s re-asking pain **before** or **in parallel with** gap-audit automation; gap audit then maintains ledger + briefs over time.

End deliverable for Chris: short implementation summary report (what shipped, how to enable, known limits) in PR description or `docs/specs/auto-analyze-graph-orchestrate.md` “Implementation notes” section.

---

## Open questions for Chris (with options)

### 1. Dispatch pause while structural approval is pending?

| Option | Pros | Cons |
|--------|------|------|
| **A. Pause all new dispatch until resolved (recommended)** | No races with new edges/tasks | Throughput stops until human acts |
| B. Continue dispatch for tasks unaffected by proposed edges | Higher throughput | Hard to prove “unaffected”; subtle bugs |
| C. Pause only tasks downstream of proposed new edges | Middle ground | More complex dependency analysis |

**Recommendation:** A (matches cross-graph approval conservatism).

### 2. ~~Amend briefs on `DONE` tasks automatically?~~ **Resolved**

Chris chose a **blast-radius rubric** on **goal / scope / acceptance** (and escalated verify/context): Low and Medium auto-apply with logged diff; **High** always uses the structural approval screen. `DONE` status adds deterministic points (+25), which often pushes substantive goal/scope edits to **High** but still allows clarifying Low-tier edits. See § “Blast-radius rubric”.

### 3. Cadence default = 1 (every task) in production?

| Option | Pros | Cons |
|--------|------|------|
| **A. Default 1 as requested** | Maximum learning | High agent cost / latency |
| B. Default 3–5 | Cheaper | Slower graph improvement |
| C. Default 1 but backoff when no amendments | Adaptive | More logic |

**Recommendation:** A for initial ship with visible cost indicator; add backoff in commit 12 if cost bites.

### 4. Machine format: dual JSON blocks vs single proposal with tags?

| Option | Pros | Cons |
|--------|------|------|
| **A. Two fenced blocks `auto-amendments` / `structural-proposal` (recommended)** | Simple parser; clear contract | Model may omit one block |
| B. Single `graph-delta` with `meta.auto_approve: true` per op | One structure | Extends schema; risks accidental auto |
| C. Parse `TASK_BRIEF_PATCH` text | Matches legacy prompts | No parser today; brittle |

**Recommendation:** A; keep `TASK_BRIEF_PATCH` as human fallback only.

### 5. Where to persist amendment history long-term?

| Option | Pros | Cons |
|--------|------|------|
| A. Only on `graph_orchestration` run (lost after run ends) | Small | No cross-run audit trail |
| **B. Append to `project_config.json` `gap_audit_history[]` capped (recommended)** | Survives run; supports revert UI | Local only (not git) |
| C. Git commit per auto amend | Full audit in repo | Noisy commits |

**Recommendation:** B with cap 500 entries.

### 6. Orchestration started from subtree without brainstorm host?

| Option | Pros | Cons |
|--------|------|------|
| **A. Fall back to project brainstorm / any discovery root (recommended)** | Audit still runs | Prompt may reference out-of-scope partitions |
| B. Disable auto audit if host not in scope | Simple | Feature silent on subtree play |
| C. Require explicit “audit host” picker at orchestration start | Clear | Extra UI step |

**Recommendation:** A + restrict amend/search partitions to orchestration scope intersection.

### 7. Should auto audit run when orchestration is `paused`?

| Option | Pros | Cons |
|--------|------|------|
| A. No — only when `running` | Clear semantics | Missed learning while paused |
| **B. Yes on completions, but still no dispatch (recommended)** | Briefs improve while human pauses execution | Host traffic while “paused” |

**Recommendation:** B if completions can still occur; else A.

### 8. Decision ledger file: separate vs embedded in `task_graphs.json`?

| Option | Pros | Cons |
|--------|------|------|
| **A. `decision_ledger.json` sibling file (recommended)** | Clear ownership; smaller task graph diffs; independent sync/version | Second file to push/pull |
| B. `task_graphs.json` top-level `decisions[]` | One artifact | Mixes graph layout with volatile decisions; larger merges |
| C. Per-task files under `tasks/{slug}/decisions.json` | Localized | Harder graph-wide queries; more git noise |

**Recommendation:** A — same git policy block pattern as `task_graphs.json`.

### 9. When to record human decisions?

| Option | Pros | Cons |
|--------|------|------|
| **A. On every grill/Send when questions were shown (recommended)** | Capture at answer time | Must detect Q&A pairing on freeform Send |
| B. Only when user clicks “Save to ledger” | Explicit | Easy to forget; re-asking returns |
| C. Only on task DONE extraction | Simple | Too late for task B if A and B overlap |

**Recommendation:** A + agent `decision` blocks + DONE fallback.

### 10. Project-wide (`scope.kind === 'project'`) decisions default?

| Option | Pros | Cons |
|--------|------|------|
| A. Default graph-scoped only | Safer partition isolation | Cross-graph repeats until human marks project-wide |
| **B. Agent may propose project scope; human approves in ledger UI (recommended)** | Handles true cross-cutting calls | Extra UI |
| C. Auto project-wide for brainstorm host | Fewer clicks | Blast radius across partitions |

**Recommendation:** B — default graph-scoped; promote via ledger edit or structural approval when audit proposes.

---

## Summary for review

This plan adds two complementary mechanisms:

1. **Decision ledger** — git-synced `decision_ledger.json`, capture at human/agent decision time (**plain-line tokens**, **D3**), inject **Decisions already made — do not re-ask** at dispatch, **`BATTLEPLAN_RULE_CONFLICT`** agent contract, UI to view/supersede/revoke and see consumption. Fixes today’s gap: answers live only in local chat and handoff summaries do not carry Q&A across **new** Cursor sessions on dependent tasks.

2. **Auto orchestration gap audit** — scoped GAP prompt after each completion, dual JSON contract, **blast-radius rubric** on sensitive brief fields, structural approval UI, dispatch gating. Reconciles ledger and folds decisions into downstream briefs (Low/Medium auto).

Manual analyze-tab flow stays intact when orchestration is not running.

*Implementation waits on Chris’s approval of this plan.*