# Auto gap audit during task-graph orchestration

**Status:** Spec / plan for review (Chris). No application code in this document.  
**Repo:** coin-catcher/battleplan (`develop` base)  
**Branch:** `cursor/auto-analyze-graph-orchestrate-61b3` (spec only)

## Problem

Task graphs are created early (brainstorm / research / Generate Tasks) with limited knowledge of the target codebase. The manual **Task graph gap audit (GAP analysis)** flow lets a human re-analyze the graph to find missing tasks, weak briefs, and undecided forks. When that audit is not run, downstream **Execute** / orchestration tasks lack decisions and keep stopping for human clarification—so orchestration delivers little automation.

**Goal:** While a task graph runs under **orchestration** (`Project.graph_orchestration.status === 'running'`), Battleplan automatically runs the same gap-audit analysis (hosted on the discovery / brainstorm root) on a configurable cadence (default: **after every task completion**). The run incorporates outputs from tasks that have finished. Outcomes:

1. **Brief amendments** (scope, goal fine-tuning, acceptance, context, verify, etc.—same task identity and intent) → **auto-approved and applied** without the human.
2. **Structural changes** (new tasks, new edges, title/kind changes, splitting, dependency rewires) → **approval UI** with per-item accept/reject and rationale.

---

## Current state (grounded in code)

### Manual gap audit (“analyze graph”)

| Concern | Location |
|--------|-----------|
| Frontier probe + retro GAP scan prompt bodies | `src/app/core/brainstorm-frontier-probe.ts` (`BRAINSTORM_FRONTIER_PROBE_MARKDOWN`, `BRAINSTORM_TASK_GRAPH_RETRO_GAP_SCAN_MARKDOWN`, `buildScopedTaskGraphGapAuditMarkdown`) |
| Eligibility (brainstorm / discovery root) | `src/app/core/task-generate-eligibility.ts` (`canShowTaskGraphGapAudit`) |
| Partition lists (search vs amend `graph_id`) | `src/app/core/task-graphs-document.ts` (`summarizeTaskGraphPartitions`, `isGapAuditPartitionSelectable`) |
| UI (Analyze tab) | `src/app/app.component.html` (section `task-graph-gap-audit`), indicators in `app.component.ts` (`gapAuditDeltaCounts`, `gapAuditStatusLabel`) |
| Run / apply wiring | `src/app/state/battleplan-store.service.ts` (`runScopedGraphGapAudit`, `applyGapAuditFromLastAssistant`, partition signals) |
| Docs walkthrough | `docs/TASK_WORKFLOW_LIFECYCLES.md` § “Scoped graph re-audit” |

**Run flow today**

1. User selects a gap-audit **host** task (brainstorm root or eligible discovery root).
2. `runScopedGraphGapAudit()` → `syncTaskGraphsToGit()` → builds prompt via `buildScopedTaskGraphGapAuditMarkdown({ gitTaskGraphsPath, sourceBranch, searchGraphIds, amendGraphIds })` → `sendTaskMessage()` on the host task.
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

### Classifier: amendment vs structural

Implement `classifyGraphDeltaOps(ops, tasksById, options)` in new module e.g. `src/app/core/graph-delta-classify.ts`:

| Op | Classification | Notes |
|----|----------------|-------|
| `patch_node` with **only** `brief` | **Auto-amendment** | Validate task exists; optional field-level merge policy (below) |
| `patch_node` with `title`, `node_kind`, `loop_mode`, or `prompt` | **Structural** | Prompt change = intent change |
| `add_node`, `add_edge`, `graduate_fog`, `resolve_decision` | **Structural** | |
| Full `task_graphs.json` in reply | **Structural** | Never auto-apply under orchestration |

**Per-task status rules (auto-amendment application):**

| Task status | Policy |
|-------------|--------|
| `TODO` | Apply brief patch; set `cross_graph_edit_rationale` summarizing GAP ids |
| `DOING` / `REVIEW` | Apply brief patch to stored brief; set rationale for **next** agent steer / re-execute; **do not** abort current Cursor run |
| `DONE` | Apply only if patch touches **non-goal** fields (`context`, `acceptance`, `verify`, `report`, `standing`) OR goal change is below similarity threshold (optional heuristic); otherwise downgrade to structural approval |
| `BLOCKED` / `ABANDONED` | No auto apply; include in structural bundle for human |

**Similarity / guardrails**

- Reject auto patch if `goal` or `scope` string edit distance > 40% of longer string (configurable) → move op to structural bundle.
- Cap ops per response (`max_amendments_per_run`).
- Drop patches for `task_id` not in amend partition list (same rule as scoped audit).
- No task deletes (not in graph-delta today).

**Brief merge vs replace:** Prefer **field-wise merge** for auto path: only overwrite brief fields present in patch; leave omitted fields unchanged. (Manual `applyGraphDeltaProposal` today replaces whole `brief` object—implement `applyBriefPatch(task.brief, patch.brief)` for orchestration auto path only.)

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
- `patches`: `{ task_id, title, fields_changed[], before: TaskBrief, after: TaskBrief, rationale? }`
- `reverted_at?` / `revert_of?`

**Apply path:** new `applyOrchestrationAutoAmendments(projectId, proposal, context)` in `local-engine.ts`:

1. Classify + validate.
2. For each allowed patch: `updateTask` brief + `cross_graph_edit_rationale`.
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

## Data model / API / UI changes (by file)

### Core types

| File | Change |
|------|--------|
| `src/app/core/graph-orchestration.ts` | Extend `GraphOrchestrationRunState` with `gap_audit?: OrchestrationGapAuditState`; optional new transition kind `gap_audit_*` |
| `src/app/core/graph-delta.ts` | Add source `orchestration_auto_gap_audit`; document dual-block convention |
| `src/app/core/graph-delta-classify.ts` | **New** — classify ops, brief merge, status rules |
| `src/app/core/graph-delta-orchestration-parse.ts` | **New** — parse `auto-amendments` + `structural-proposal` from assistant markdown |
| `src/app/core/brainstorm-frontier-probe.ts` | `buildOrchestrationScopedGapAuditMarkdown(...)` wrapping scoped audit + orchestration appendix |
| `src/app/core/gap-audit-host.ts` | **New** — `resolveGapAuditHostTask`, partition ids for scope |
| `src/app/core/task-brief-diff.ts` | **New** — field-level diff for log / UI |

### Engine

| File | Change |
|------|--------|
| `src/app/data/local-engine.ts` | `scheduleAutoGapAuditAfterCompletions`, `runOrchestrationGapAudit`, `onGapAuditAssistantReply`, `applyOrchestrationAutoAmendments`; gate `advanceGraphOrchestration`; hook in `autoDispatchReadyTasks` / completion path; host message via `sendTaskMessage` + watch completion (reuse agent comms polling) |
| `src/app/api/battleplan-api.service.ts` | Expose approve/reject structural, list amendment log, revert amendment |

### Store / UI

| File | Change |
|------|--------|
| `src/app/state/battleplan-store.service.ts` | Signals: pending structural, amendment log, audit in flight; actions approve/reject/defer; orchestration start options for auto audit settings |
| `src/app/app.component.html` | Orchestration toolbar badge; **Gap audit amendments** modal; **Structural proposal** approval modal; settings in orchestration start or project settings |
| `src/app/app.component.ts` | Wire modals, labels |
| `src/styles.scss` | Modal / list styles (mirror `orchestration-blockers-*`) |

### Docs

| File | Change |
|------|--------|
| `docs/TASK_WORKFLOW_LIFECYCLES.md` | Section on orchestration auto gap audit |
| `docs/GRAPH_OF_AGENTS.md` | Exception: brief-only auto amend under orchestration |
| `docs/specs/auto-analyze-graph-orchestrate.md` | This spec |

### Tests (new / extended)

| File | Focus |
|------|--------|
| `graph-delta-classify.test.ts` | Op classification, DONE goal guard, merge |
| `graph-delta-orchestration-parse.test.ts` | Dual JSON fences |
| `gap-audit-host.test.ts` | Host resolution, partition ∩ scope |
| `local-engine.orchestration-gap-audit.test.ts` | Trigger cadence, pause advance, apply + pending structural |
| `graph-orchestration.test.ts` | `orchestrationGapAuditBlocksDispatch` |

---

## Testing plan

1. **Unit:** Classifier, parser, host resolution, brief merge/diff, rate limits.
2. **Integration (local-engine):** Simulate completion → audit scheduled → mock assistant reply with dual proposals → auto patches on TODO + DOING tasks → structural pending blocks dispatch → approve → next task dispatches.
3. **Regression:** Manual `runScopedGraphGapAudit` / `applyGapAuditFromLastAssistant` unchanged when orchestration idle.
4. **Edge:** Completion during in-flight audit (deferred coalesce); git sync failure; empty structural ops; max amendments exceeded.
5. **Verify:** Full `npm run verify` on implementation branch; target >80% coverage on new modules per `code-task-dod.ts`.

---

## Implementation plan (ordered commits)

Branch: `cursor/auto-analyze-graph-orchestrate-61b3` (implementation continues on same or stacked branch after spec approval).

1. **docs:** This spec + lifecycle doc stub pointers (done in spec commit).
2. **core types:** `OrchestrationGapAuditState`, transition kinds, settings defaults on `newGraphOrchestrationRun`.
3. **classify + parse:** `graph-delta-classify.ts`, `graph-delta-orchestration-parse.ts`, tests.
4. **host + partitions:** `gap-audit-host.ts`, orchestration-scoped partition selection, tests.
5. **prompt:** `buildOrchestrationScopedGapAuditMarkdown` + orchestration appendix in `brainstorm-frontier-probe.ts`, tests.
6. **engine trigger:** Completion counter, schedule audit, in-flight mutex, pause `advanceGraphOrchestration` gate, trace events.
7. **engine apply:** Auto-amend path with brief merge, amendment log, `cross_graph_edit_rationale`.
8. **engine structural queue:** Pending proposal persistence on run state; watch host task messages (hook into existing agent completion / message poll).
9. **API surface:** approve/reject/revert endpoints on `BattleplanApiService` / `local-engine`.
10. **store + UI:** Toolbar badges, structural approval modal, amendment log modal, optional cadence settings on orchestration start.
11. **docs:** Update `TASK_WORKFLOW_LIFECYCLES.md`, `GRAPH_OF_AGENTS.md`.
12. **hardening:** Rate limits, backoff, `npm run verify`, fix gaps.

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

### 2. Amend briefs on `DONE` tasks automatically?

| Option | Pros | Cons |
|--------|------|------|
| A. Allow only non-goal fields auto | Keeps historical “intent” stable | May leave wrong goal text |
| **B. Allow full brief if goal/scope change &lt; threshold; else approval (recommended)** | Balances automation vs safety | Needs heuristic tuning |
| C. Never auto-amend DONE | Safest | Less learning from completed work |

**Recommendation:** B.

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

---

## Summary for review

Automatic orchestration gap audit reuses the existing scoped GAP prompt and graph-delta machinery, triggered after each task completion (configurable), hosted on the brainstorm/discovery root. The new work is primarily: **orchestration scheduling + dual JSON contract**, **op classification**, **auto brief merge with audit log**, **structural approval UI** modeled on cross-graph blockers, and **dispatch gating** while structural changes are pending. Manual analyze-tab flow stays intact when orchestration is not running.

*Implementation waits on Chris’s approval of this plan.*