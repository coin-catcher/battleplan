# Gap-closure plan (pre-PR to `develop`)

**Branch:** `cursor/auto-analyze-graph-orchestrate-61b3`  
**Approved spec:** `4da2a56` (`docs/specs/auto-analyze-graph-orchestrate.md`)  
**Baseline report:** `docs/specs/auto-analyze-graph-orchestrate-REPORT.md`  
**Status:** Plan only — **no implementation** until Chris approves this document.

Chris asked to close **four** known gaps vs the approved spec before opening a PR to `develop`. Per `AGENTS.md`, agents do **not** open PRs or merge; this plan ends with `npm run verify` green and a human-owned PR.

---

## Scope summary

| Gap | Current state | Target (spec) |
|-----|---------------|---------------|
| **1. LLM blast-radius tier** | `scoreBriefFieldChange` accepts `llmTier` but nothing supplies it; classify uses deterministic only | Client-side **weighted signal engine** decides when to **request** an LLM rating; `final_tier = max(deterministic_tier, llm_tier)`; never downgrade deterministic **high** |
| **2. DONE fallback extract** | No scan on task completion | On `DONE`, scan messages (+ optional manifest) for `decision` blocks / grilling Q&A; upsert ledger with dedupe |
| **3. Ledger UI + conflicts + temporal lifecycle** | Analyze tab is read-only; `tryParseDecisionConflictsFromAssistant` exists, not persisted or surfaced; no bulk invalidation | Edit / revoke / supersede; queue `decision_conflict`; **epoch + audit trail** so Chris can invalidate one decision or **reset all binding decisions** (graph or project) without deleting history — see **Decision 9** |
| **4. Orchestration gap-audit E2E** | Unit tests on classifier/parser/host + dispatch gate; no `local-engine.orchestration-gap-audit.test.ts` | Engine integration: completion → audit → auto-amend / structural pause / High → human / ledger at dispatch |

---

## Gap 1 — LLM blast-radius tier (client-side gate + on-demand LLM)

### Design principle (Chris)

All **deterministic** scoring — signal definitions, weights, caps, tier cutoffs, threshold ratio, and per-signal **mandatory_llm** flags — lives in **Battleplan code/config on the client**. Agents do **not** self-score blast radius in the main gap-audit prompt. The host agent returns an LLM rating **only when Battleplan explicitly requests one** after reviewing `auto-amendments` (and optional first-pass reply).

Invariant: **`final_tier = max(deterministic_tier, llm_tier)`** (low &lt; medium &lt; high). If deterministic tier is already **high**, never apply an LLM tier that would lower it (LLM may still raise medium→high).

### Approach

1. **Weighted signal engine (refactor `brief-blast-radius.ts`)**
   - Replace ad-hoc point sums with a **signal table**: each row has `id`, `weight`, optional `cap`, `mandatory_llm` (boolean), and a pure `compute(ctx) → number` (or discrete bump) for that signal.
   - For each sensitive brief-field diff, produce:
     - `weighted_sum` = sum of applied signal contributions (respect per-signal caps, then global cap if any).
     - `max_possible_sum` = sum of **maximum** contribution each signal could add for that evaluation context (fixed from table + field class).
     - `fired_mandatory` = any signal with `mandatory_llm: true` that contributed &gt; 0.
     - `deterministic_tier` = map `weighted_sum` to low/medium/high via configurable cutoffs (defaults aligned with spec: 0–24 low, 25–59 medium, ≥60 high).

2. **LLM trigger rule (client-side, both configurable)**
   - **Threshold:** request LLM when `weighted_sum / max_possible_sum > llm_trigger_ratio` (default **`0.5`** = 50% of max possible weighted score). Ratio and cutoffs are **not** sent to the agent as scoring rules.
   - **Mandatory:** request LLM when **any** fired signal has `mandatory_llm: true`, **even if** ratio is below threshold.

3. **Orchestration apply pipeline (`onOrchestrationGapAuditReply`)**
   - Parse `auto-amendments` / `structural-proposal` as today.
   - For each candidate `patch_node.brief` op, run the signal engine per changed sensitive field; collect the set **`llm_requests`**: `{ task_id, field, deterministic_tier, weighted_sum, max_possible_sum, fired_signals[], mandatory_triggered }`.
   - **If `llm_requests` is empty:** classify with deterministic tiers only.
   - **If non-empty:** send a **targeted** host message (steer or follow-up run — see Decision 1) containing **only** the listed fields, before/after snippets, dependent summary, and deterministic breakdown. Ask for fenced:

     ````markdown
     ```blast-radius-llm-ratings
     { "ratings": [
       { "request_id": "…", "task_id": "…", "field": "goal", "blast_radius": "low|medium|high", "rationale": "…" }
     ]}
     ```
     ````

     Battleplan generates stable `request_id` per row so parse can match replies.

   - Parse ratings → merge into `classifyGraphDeltaOps` via `scoreBriefFieldChange(..., llmTier)`. Persist `llm_tier`, `rationale`, and signal breakdown on amendment log / structural rows.

4. **When LLM rating was required but missing** (see Decision **7**): do not silently treat as low; apply conservative policy (recommended: **hold** auto-apply for those ops → structural queue + trace event).

5. **Config location (defaults + overrides)**
   - **Defaults (code):** `src/app/core/brief-blast-radius-config.ts` — exported `DEFAULT_BLAST_RADIUS_SIGNAL_TABLE`, `DEFAULT_LLM_TRIGGER_RATIO` (`0.5`), tier cutoffs.
   - **Per-run overrides (optional):** `GraphOrchestrationRunState.gap_audit.blast_radius_config?` — shallow merge over defaults when orchestration starts (advanced tuning without rebuild).
   - **Per-project defaults (optional, later UI):** `project_config.json` → `orchestration_defaults.gap_audit_blast_radius_config` merged when `newGraphOrchestrationRun` initializes `gap_audit` (Chris can tune threshold/flags per project without code change once UI exists; v1 can be code-only defaults + JSON hand-edit).

6. **Main gap-audit prompt unchanged** for blast radius — no requirement for agents to emit assessments in the first reply. Optional one-line note: “Battleplan may send a follow-up requesting blast-radius JSON for specific brief edits.”

#### Signal table example (illustrative defaults)

| Signal `id` | Weight | Cap | Mandatory LLM | Fires when (summary) |
|-------------|--------|-----|-----------------|----------------------|
| `dependent_count_tier` | 10–40 | 40 | no | 0 / 1–2 / 3–5 / ≥6 dependents (step function × weight) |
| `dependent_depth` | 5 | 30 | no | BFS depth to non-DONE dependents × weight |
| `cross_partition_dependent` | 20 | 20 | **yes** | Dependent with different `graph_id` |
| `task_status_doing_review` | 20 | 20 | no | Patched task `DOING` or `REVIEW` |
| `task_status_done` | 25 | 25 | **yes** | Patched task `DONE` |
| `task_status_blocked_abandoned` | — | — | **yes** | Forces high deterministic + mandatory LLM review (or immediate structural) |
| `deliverable_add_remove` | 35 | 35 | **yes** | Bullet count change on goal/scope/acceptance |
| `deliverable_edit` | 15 | 15 | no | Same bullet count, large line edits |
| `new_path_or_command_token` | 10 | 30 | no | New `src/…`, `faas/`, `` `npm …` `` in diff |
| `textual_delta_ratio` | 15–40 | 40 | no | Token change ratio bands |

`max_possible_sum` for a field evaluation = sum of (weight × cap) or documented max step for capped signals. **Threshold example:** weighted_sum **32**, max_possible **80** → ratio **0.4** → no LLM unless `cross_partition_dependent` fired (mandatory).

### Files touched

| File | Change |
|------|--------|
| `src/app/core/brief-blast-radius-config.ts` | **New** — signal table, defaults, merge helpers |
| `src/app/core/brief-blast-radius.ts` | Refactor to weighted engine + `needsLlmRating()` + `BlastRadiusEvaluation` breakdown |
| `src/app/core/blast-radius-llm-parse.ts` | **New** — parse `blast-radius-llm-ratings` fence |
| `src/app/core/blast-radius-llm-request.ts` | **New** — build targeted follow-up prompt from `llm_requests` |
| `src/app/core/graph-delta-classify.ts` | Accept LLM ratings map; store breakdown on `ClassifiedBriefPatch` |
| `src/app/core/orchestration-gap-audit.ts` | Optional `blast_radius_config` on gap audit state |
| `src/app/core/graph-orchestration.ts` | Initialize gap_audit config from project defaults |
| `src/app/data/local-engine.ts` | Two-phase gap-audit apply: parse amendments → evaluate → conditional LLM request → classify/apply |
| `src/app/app.component.html` | Structural modal: det breakdown + LLM rationale when present |
| `brief-blast-radius.test.ts` | Threshold vs mandatory; max(det, llm); never downgrade high |
| `blast-radius-llm-parse.test.ts` | **New** |
| `graph-delta-classify.test.ts` | LLM raised tier routes to structural |

### Commit breakdown (Gap 1)

1. `feat(gap-audit): configurable blast-radius signal table and LLM trigger gate`
2. `feat(gap-audit): blast-radius LLM request prompt, parse, and classify merge`
3. `feat(gap-audit): orchestration two-phase apply with conditional LLM round-trip` (may fold 2+3 if small)

### Tests

- Unit: signal table — mandatory fires → `needsLlmRating` true below threshold; ratio above 0.5 → true without mandatory.
- Unit: parser for `blast-radius-llm-ratings` partial/missing rows.
- Unit: `max(det, llm)` and deterministic high floor.
- Integration: mock host — first reply only `auto-amendments`; second message only when gate triggers.

### Risks

| Risk | Mitigation |
|------|------------|
| Extra Cursor turn when gate triggers | Gate reduces LLM calls vs scoring every field; tune ratio |
| Host omits ratings after mandatory trigger | Decision 7 — structural hold, no silent auto-apply |
| Wrong `max_possible_sum` math | Table-driven tests with fixed fixtures; document formula |
| Config drift project vs code | Single merge function; defaults in one module |

### Rough size

**Medium–large** — ~5–6 core modules, engine two-phase flow, ~250–400 LOC production + tests (larger than always-same-turn block because of gate + follow-up).

---

## Gap 2 — DONE fallback scan into ledger

### Approach

1. **`src/app/core/decision-ledger-extract.ts` (new)** — pure functions:
   - `extractDecisionsFromTaskTranscript(messages, task, options)` → candidate `DecisionLedgerEntry[]`
   - Uses `tryParseDecisionBlocksFromAssistant` on each assistant message (last **N** turns, default **N=12** configurable constant).
   - Pair grilling: last assistant with `parseGrillingQuestions` + subsequent user messages (`decisionsFromGrillingAnswers` shape).
   - Optional: read `output_manifest` / artifact text paths from task handoff metadata if present (strings only, no file IO in unit tests).
   - Set `decided_by: 'system'`, attach `source_message_id` / `source_run_id` when known.
   - **Dedupe** via existing `dedupe_key` / `upsertDecisionEntry` semantics.

2. **Trust / status policy** (see Chris decision **#2** below):
   - **Recommended:** candidates that pass dedupe and have fenced `decision` blocks → `status: 'active'`; grilling-only extractions → `status: 'active'` only when Q&A pairs unambiguous, else add to `decision_ledger_pending_confirm[]` on project for UI confirm (lightweight vs full queue).

3. **`afterTaskReachedDone(projectId, taskId)`** in `local-engine.ts` — single funnel called when task newly becomes `DONE`:
   - `updateTask` status `DONE`
   - Approve-merge / auto-complete to `DONE` paths (~3059, ~4038, orchestration auto-approve)
   - Ensure idempotent (no re-scan if already scanned: optional `task_config` flag `decision_fallback_scanned_at` or compare message ids)

4. **Gap-audit reconcile** (spec § tie-in): optionally invoke same extract when `onOrchestrationGapAuditReply` runs (ledger appendix already loaded) — **second commit** or same commit if small.

### Files touched

| File | Change |
|------|--------|
| `src/app/core/decision-ledger-extract.ts` | **New** |
| `src/app/core/decision-ledger-extract.test.ts` | **New** — messages with `decision` fence, grilling pairs, dedupe |
| `src/app/data/local-engine.ts` | `afterTaskReachedDone`; call from DONE transitions |
| `src/app/core/models.ts` | Optional `decision_ledger_pending_confirm`, `decision_fallback_scanned_at` on task/project |
| `src/app/data/decision-ledger-engine.ts` | `appendDecisionEntries` with supersede flags for system extract |
| `docs/TASK_WORKFLOW_LIFECYCLES.md` | One paragraph on DONE fallback |

### Commit breakdown (Gap 2)

1. `feat(decision-ledger): extract decisions from DONE task transcript`
2. `feat(decision-ledger): funnel DONE transitions through fallback scan` (may merge with 1 if small)

### Tests

- Unit: extract from synthetic transcript (decision block + duplicate suppress).
- Integration: `local-engine` test — task with assistant `decision` block, `transition(..., DONE)`, ledger contains entry without prior grill Send.

### Risks

| Risk | Mitigation |
|------|------------|
| False-positive grilling pairing | Prefer fenced `decision` blocks; cap N; pending-confirm path |
| Double scan on DONE + audit | Idempotent scan marker per task |
| Performance on large chats | Last N messages only |

### Rough size

**Small–medium** — ~1 core module, 1 engine funnel, ~120–200 LOC + tests.

---

## Gap 3 — Ledger UI: edit / revoke / supersede + `decision_conflict` queue

**Temporal model:** Ledger decisions are **not permanent law**. Chris may later reverse or supersede any entry (e.g. earlier “do not touch the auth module”, later “auth module is in scope”). Per-entry lifecycle and **bulk “world has changed”** invalidation are specified in **Decision 9** (cross-links **Decision 2** for `pending_confirm` after low-trust extract, **Decision 3** for conflict resolution when active decisions change).

### Approach

1. **Persistence for conflicts** — extend `Project` (local `project_config.json`):

   ```ts
   decision_conflicts_pending?: DecisionConflictQueueItem[];
   ```

   `DecisionConflictQueueItem`: `conflict_id`, `decision_id`, `proposed_option`, `reason`, `source_task_id`, `source_message_id?`, `created_at`, `status: 'pending' | 'resolved' | 'dismissed'`.

2. **Engine API** (`local-engine.ts` + `battleplan-api.service.ts`):
   - `upsertDecisionEntry(projectId, entry)` — human edit creates **supersede** chain (`upsertDecisionEntry` with new `decision_id`, old → `superseded`).
   - `revokeDecisionEntry(projectId, decisionId, meta)` — sets `revoked`, records `invalidated_at`, `invalidated_by`, `invalidation_reason`
   - `supersedeDecisionEntry(projectId, decisionId, patch)` — explicit wrapper (old → `superseded`, new → `active` at current epoch)
   - `invalidateDecisionLedgerBulk(projectId, scope, reason)` — **Decision 9**: bump scoped epoch and/or flip matching `active` rows; append document `invalidation_events[]`
   - `recordDecisionConflictsFromAssistant(taskId, content)` — on assistant persist (same hook as `captureAssistantDecisionBlocks`); merge into queue, dedupe by `decision_id` + `proposed_option`
   - `resolveDecisionConflict(projectId, conflictId, resolution)` — resolutions: **accept proposed** (supersede ledger), **keep existing** (dismiss), **custom option** (supersede with human text). If targeted `decision_id` is no longer **binding**, auto-dismiss conflict with trace reason (`ledger_entry_not_active`)

3. **Store** (`battleplan-store.service.ts`):
   - Signals: `decisionConflictsPending`, `decisionLedgerEntries` (existing)
   - Actions: `saveDecisionEdit`, `revokeDecision`, `resolveConflict`, refresh after mutations
   - Banner when `decisionConflictsPending.length > 0` (project toolbar or Analyze tab)

4. **UI** (`app.component.html` / `.ts`):
   - Replace read-only ledger list with expandable rows: **Edit**, **Revoke**, **Supersede** (modal: question, chosen_option, rationale, scope promote to project — **Decision 2**). Row shows status, epoch at creation, supersede chain, invalidation reason when not active.
   - **Conflicts** sub-panel: list pending conflicts, link to ledger entry, actions above (**Decision 3**).
   - **Analyze tab → Decisions:** primary ledger surface; add **“World changed — invalidate binding decisions”** (danger-styled): scope = **project** | **current graph** | **subtree from selected task**; required reason text; confirm dialog listing approximate count. Optional filter: by **tag**.
   - Show `last_dispatch_decision_ids` on selected task (from `ProjectTask`) in task Details or Analyze; warn when any id is no longer binding at next dispatch.

5. **Styles** — reuse `orchestration-blockers-modal` / list patterns in `styles.scss`.

### Files touched

| File | Change |
|------|--------|
| `src/app/core/decision-ledger.ts` | Supersede/revoke payloads; **`isBindingDecision(entry, scopeEpochs)`** for dispatch |
| `src/app/core/decision-ledger-document.ts` | `format_version` **2**: `ledger_epoch`, scoped epochs, `invalidation_events[]`, entry `ledger_epoch_at_creation` |
| `src/app/core/decision-propagate.ts` | Inject block from **binding** entries only; optional stale appendix (**Decision 10**) |
| `src/app/core/models.ts` | `DecisionConflictQueueItem`, project field |
| `src/app/data/local-engine.ts` | CRUD + bulk invalidation + conflict capture on assistant ingest |
| `docs/BATTLEPLAN_STORAGE_V2.md` | Document v2 ledger fields |
| `src/app/api/battleplan-api.service.ts` | Public methods |
| `src/app/state/battleplan-store.service.ts` | Signals + actions |
| `src/app/app.component.html` / `.ts` | Ledger editor + conflict modals |
| `src/styles.scss` | Minor list/modal classes |
| `decision-json-extract.test.ts` | Already has conflict parse; add engine queue test |

### Commit breakdown (Gap 3)

1. `feat(decision-ledger): persist decision_conflict queue and engine CRUD`
2. `feat(decision-ledger): temporal epoch, bulk invalidation, and binding filter at dispatch` (**Decision 9**)
3. `feat(decision-ledger): ledger edit/revoke/supersede, bulk reset UI, and conflict resolution` (Analyze tab)

### Tests

- Unit: `resolveDecisionConflict` logic (supersede chain) in `decision-ledger.test.ts` or new `decision-conflict.test.ts`.
- Unit: bulk invalidation — pre-epoch entries not in `decisionsForTask` binding set; post-supersede new entry is binding.
- Unit: dispatch prompt omits invalidated ids; `last_dispatch_decision_ids` mismatch handling.
- Store: optional shallow test via engine public API.
- Manual: agent emits `decision_conflict` → banner → resolve → ledger updates; bulk reset → next Execute lacks old “do not touch” line.

### Risks

| Risk | Mitigation |
|------|------------|
| Scope promote to `project` by mistake | Confirm in modal; default graph-scoped |
| Git sync races on ledger edit | Same `writeDecisionLedgerDocument` path; sync button unchanged |
| Large conflict queue | Cap pending list (e.g. 50), FIFO notice |

### Rough size

**Large** — ~9–11 files, ~550–800 LOC UI + engine + types (biggest gap; +1 commit for temporal invalidation).

---

## Gap 4 — End-to-end orchestration gap-audit test

### Approach

1. **Extract test double** — move `MemoryRepository` from `local-engine.test.ts` to `src/app/data/memory-repository.ts` (exported) so `local-engine.orchestration-gap-audit.test.ts` and `local-engine.decision-propagation.test.ts` do not import the entire 2k-line test file (vitest currently loads all `LocalEngine` tests when importing from `local-engine.test.ts`).

2. **`local-engine.orchestration-gap-audit.test.ts` (new)** — scenario script:
   - Project + brainstorm host task with `cursor_agent_id` (or inherit project agent).
   - Child tasks A → B in orchestration scope; **startGraphOrchestration**.
   - Mark A **DONE** → assert `gap_audit.in_flight` set (project reloaded); assert **`advanceGraphOrchestration` did not dispatch B** (no second `createAgent` for B yet, or trace via package state).
   - **Simulate host reply**: inject assistant message + FINISHED run on host task; call private behavior via **package-visible test hook** OR refactor `onOrchestrationGapAuditReply` to callable `OrchestrationGapAuditService` — **recommended:** export thin `applyOrchestrationGapAuditReplyForTest(engine, …)` in `local-engine-gap-audit.ts` **or** use `engine` public method `completeOrchestrationGapAuditForTest(projectId, auditId, replyText)` added for test only behind `/* test export */` pattern used elsewhere in repo (grep first; if none, add minimal public `__test__` method documented as test-only).

   Fixture reply JSON:
   - `auto-amendments`: one **Low** `patch_node` (timebox) on B.
   - `structural-proposal`: one `add_node` or **High** goal patch on B (deterministic high + optional LLM high after Gap 1).
   - After apply: assert amendment log count, B brief merged, `pending_structural` set, dispatch still blocked.
   - `approveOrchestrationStructuralProposal` → pending cleared.
   - Record decision on A, complete flow, dispatch B → assert prompt contains decision id (reuse propagation assertion).

3. **Mock Cursor client** — extend `cursor()` helper: record `createAgent`/`createRun` by task; allow test to deliver assistant text for host `latest_run_id` through `importReferencedRuns` or direct `repo.saveMessage` + invoke completion handler.

### Files touched

| File | Change |
|------|--------|
| `src/app/data/memory-repository.ts` | **New** — extracted repository |
| `src/app/data/local-engine.test.ts` | Import `MemoryRepository` from new file |
| `src/app/data/local-engine.decision-propagation.test.ts` | Import path update |
| `src/app/data/local-engine.orchestration-gap-audit.test.ts` | **New** — E2E scenario |
| `src/app/data/local-engine.ts` | Optional small test seam for gap-audit completion (avoid brittle private access) |
| `src/app/core/graph-delta-classify.test.ts` | Fixture ops for High tier used in E2E reply |

### Commit breakdown (Gap 4)

1. `refactor(test): extract MemoryRepository for isolated engine tests`
2. `test(gap-audit): local-engine orchestration gap-audit integration`

(Gap 1 E2E: first host reply `auto-amendments` only; second reply `blast-radius-llm-ratings` when gate triggers; or single-reply test when ratio stays low.)

### Tests

- One primary integration test covering: completion trigger → in_flight → reply → auto-amend + structural pending → approve → dispatch resume → ledger injection.
- Split optional second test: **High-only** auto-amendment never applied, only structural queue.

### Risks

| Risk | Mitigation |
|------|------------|
| Brittle private method access | Test seam on engine |
| Async `void autoDispatchReadyTasks` | `await` flush with small helper / fake timers only if needed |
| Flaky ordering | Assert on project state, not trace ordering |

### Rough size

**Medium** — refactor + ~200–350 LOC test + small engine seam.

---

## Combined commit order (recommended)

Execute gaps in an order that keeps `npm run verify` green after each step:

| Order | Commits | Gap |
|-------|---------|-----|
| 1 | MemoryRepository extract | 4 (prep) |
| 2 | Blast-radius signal table + LLM trigger gate (config) | 1 |
| 3–4 | LLM ratings parse + targeted request + two-phase orchestration apply | 1 |
| 5–6 | DONE extract + funnel | 2 |
| 7 | Conflict queue + ledger CRUD | 3 |
| 8 | Temporal epoch, bulk invalidation, binding filter at dispatch | 3 |
| 9–10 | Ledger + bulk-reset + conflict UI (Analyze tab) | 3 |
| 11–12 | Orchestration gap-audit integration test (includes gated LLM round-trip fixture) | 4 |
| 13–14 | `docs: update REPORT.md` + storage notes | — |

**Total:** ~13–14 commits on top of `887d990` (report). Alternative: **4 commits** (one per gap) if Chris prefers fewer, larger reviews.

---

## Verification

After all gaps:

```bash
npm run verify
```

Required per `AGENTS.md` and `code-task-dod.ts`: new modules covered by unit/integration tests; coverage remains above threshold.

Update `docs/specs/auto-analyze-graph-orchestrate-REPORT.md` § Deviations to mark gaps closed.

---

## Decisions for Chris

Each item uses **numbered options** with pros, cons, and a recommendation.

### Decision 1 — How to obtain the LLM blast-radius rating when Battleplan’s gate requests it?

Prerequisite (Chris, fixed): Battleplan’s **client-side** engine computes weighted signals, applies **threshold ratio** (default 50% of max possible sum) and **mandatory_llm** flags, then decides *whether* to ask for an LLM tier. Scoring rules are not delegated to the agent.

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | **Targeted follow-up** on the gap-audit host after first reply: Battleplan sends only `llm_requests` rows + snippets; agent returns **`blast-radius-llm-ratings`** fence | LLM runs only when gate says so; small, focused prompt; clear parse contract | Second host turn when gate triggers; audit mutex extended |
| **B** | **Same first reply** optionally includes ratings **if** Battleplan pre-pended a “pending requests” section (not possible without first-pass scores — **reject** for v1) | — | Requires scoring before agent edits; circular |
| **C** | **Bundled in first reply**: always ask for `blast-radius-llm-ratings` for every sensitive field in `auto-amendments` | One parse | Wastes tokens when ratio low and no mandatory; violates “only when requested” spirit |

**Recommendation:** **A** — two-phase host interaction: (1) `auto-amendments` / `structural-proposal`, (2) conditional `blast-radius-llm-ratings` only when `needsLlmRating` is true for any field. Never ask the agent to compute deterministic weights.

**When LLM was required but missing** (partial reply / timeout): see **Decision 7**.

---

### Decision 2 — DONE fallback: auto-activate extracted entries?

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A** | All deduped extractions → `status: 'active'` immediately | Simple; maximal capture | Grill pairing false positives propagate |
| **B (recommended)** | Fenced `decision` blocks → **active**; grilling-only → **`pending_confirm`** until human accepts in ledger UI | Aligns with spec “lower trust”; uses Gap 3 UI | Slightly more UX |
| **C** | All extractions → `pending_confirm` | Safest | Humans must confirm everything; slows adoption |

**Recommendation:** **B**. After **Decision 9** bulk invalidation, entries stuck in `pending_confirm` from DONE fallback should be **cleared or marked stale** (recommended: auto-dismiss pending_confirm tied to invalidated epochs / scoped reset).

---

### Decision 3 — Resolving `decision_conflict` vs editing ledger directly?

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | Conflict queue drives **supersede**; direct edit/revoke available in ledger panel for proactive fixes | Clear audit trail; matches agent contract | Two UI surfaces to learn |
| **B** | Conflicts only informational; human must open ledger and edit manually | Minimal logic | Easy to ignore conflicts |
| **C** | Auto-accept proposed_option after N days | Hands-off | Violates human-in-the-loop spirit |

**Recommendation:** **A** — resolve actions call same `supersedeDecisionEntry` as manual edit. When Chris **revokes** or **bulk-invalidates** the ledger entry referenced by a pending conflict, **auto-dismiss** the conflict (no silent accept of proposed option). If an agent emits `decision_conflict` against an entry that is already `superseded`/`revoked`/`expired`, ingest treats it as **informational** or drops with trace — do not resurrect binding status without a new active entry (**Decision 9**).

---

### Decision 9 — Temporal ledger: per-entry lifecycle + bulk “world has changed”

**Problem:** Decisions are **time-varying policy**. Chris must (1) **supersede** or **revoke** individual entries with full history (`who`/`when`/`why`), and (2) **invalidate all binding decisions** he cannot enumerate (project-wide or graph-scoped) so downstream agents stop treating old answers as settled.

**Binding rule (all options):** Only **`active`** entries that pass scope match **and** pass the option’s validity gate are included in **`Decisions already made — do not re-ask`**. Everything else remains in `decision_ledger.json` for audit but is not binding.

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A** | **Ledger epoch / generation counter** — document holds `ledger_epoch` (and optional per-`graph_id` epoch map). Each new entry stores `ledger_epoch_at_creation`. **Bulk invalidation** = increment epoch for chosen scope; binding iff `status === 'active'` **and** `ledger_epoch_at_creation === current_epoch_for_scope`. Individual **supersede** / **revoke** unchanged | O(1) bulk reset without scanning; catches entries Chris forgot; git-friendly event log (`invalidation_events[]` with reason, scope, `from_epoch`→`to_epoch`) | Mental model: epoch vs per-row status; must set epoch on every create |
| **B** | **Bulk status flip** — `invalidateAllActive(scope)` sets every matching `active` → `expired` (new status) with shared `invalidation_id` + reason; no epoch | Explicit per-row state in JSON; easy to read in UI | Must scan all entries; race if new `active` rows land mid-operation unless locked |
| **C** | **TTL only** — optional `expires_at` per entry; binding until wall clock | Automatic decay for time-boxed choices | Does **not** solve “world changed now”; poor for non-time decisions |
| **D** | **Scoped tag/graph/subtree invalidation only** — no project-wide nuclear control; flip or epoch bump only within filter | Fine-grained | Fails requirement (2): cannot invalidate **all** including unknown enumerations without project-wide mechanism |
| **E** | **Re-confirmation queue** — bulk move `active` → `pending_reconfirm`; dispatch **omits** them until Chris re-accepts in UI | Safe; forces explicit re-approval | Slow; agents may re-ask everything; heavy UX after large resets |
| **F (recommended)** | **Hybrid A + B (+ optional C later):** **Scoped epoch bump** as primary bulk action (project / graph / subtree / tag filter); **per-entry** supersede, revoke, or `expired` with audit fields; new entries always stamped with current scope epoch. Optional per-entry `expires_at` deferred post-v1 | Meets both requirements; bulk is cheap; individual reversals stay precise; aligns with existing `superseded`/`revoked` | Slightly richer schema; implement `isBindingDecision()` central filter |

**Recommendation:** **F** — implement **Option A epochs** as the bulk “invalidate everything binding in this scope” lever; use **Option B**-style row updates only for **enumerated** bulk (optional optimization when entry count is small); do **not** rely on TTL alone for v1.

#### Cross-cutting behavior (under **F**)

| Concern | Behavior |
|---------|----------|
| **Dispatch block** | `decision-propagate` / `decisionsForTask` return **binding** entries only. Text: *“Decisions already made — do not re-ask”* lists question + **chosen_option** + `decision_id`. After invalidation, dropped decisions **disappear** from this block; agents may ask again. |
| **Stale context for agents** | See **Decision 10** — default **omit** stale decisions from the prompt (cleanest re-ask). |
| **`decision_conflict`** | Conflicts reference `decision_id`. If entry non-binding, **dismiss** pending conflict. Resolution paths still use **supersede** (**Decision 3**). New conflicts after bulk reset compare against **current** binding set only. |
| **`decision_ledger.json` (v2)** | Bump `format_version` to **2**. Document: `ledger_epoch` (number), `graph_epochs?: Record<graph_id, number>`, `invalidation_events[]` `{ event_id, at, by, scope, reason, epoch_before, epoch_after, tag_filter? }`. Entry additions: `ledger_epoch_at_creation`, `invalidated_at?`, `invalidated_by?`, `invalidation_reason?`, optional `expires_at?`. Status enum: add **`expired`** (bulk or TTL) distinct from **`revoked`** (human) and **`superseded`** (replaced by newer id). Migrate v1 → v2 by setting `ledger_epoch = 1` and `ledger_epoch_at_creation = 1` on all existing rows. |
| **UI** | **Analyze tab → Decisions** (primary): row actions + history; **World changed** bulk action (**Decision 9 F**). Ledger remains git-synced via existing mirror path. |
| **DONE fallback** | New extracts after bulk reset get current epoch and are binding unless **Decision 2** `pending_confirm` applies. |

---

### Decision 10 — Show invalidated decisions in dispatch as non-binding context?

Applies after **Decision 9** invalidation.

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | **Omit** invalidated entries entirely from Execute / feedback prompts | Agents naturally re-ask; no contradictory instructions | Loses nuance unless agent reads git history |
| **B** | Second block: *“Historical decisions (not binding — may re-ask)”* with question + old option + `decision_id` + invalidation reason | Continuity for long threads | Agents may still treat as soft constraints |
| **C** | Include only invalidations since last dispatch on this task (`last_dispatch_decision_ids` diff) as **B** | Targeted steer | More engine bookkeeping |

**Recommendation:** **A** for v1; **C** optional if Chris wants explicit “we reversed X” without listing entire history.

---

### Decision 4 — High blast-radius brief patches in structural approval UI?

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | Denormalize **`highTierBriefPatches`** into modal rows: field diff + deterministic score + LLM rationale + checkbox | Matches spec “field-level diff summary” | More UI work |
| **B** | Keep single `patch_node` op row only | Already partially works | Harder to review goal/scope edits |
| **C** | Split High patches into separate synthetic `patch_node` ops per field in proposal | No UI change | Mutates proposal; awkward apply |

**Recommendation:** **A** — extend structural modal (Gap 3 UI commit can share work).

---

### Decision 5 — E2E test seam on `LocalEngine`?

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | Public `completeOrchestrationGapAuditReply(projectId, replyText)` documented for tests (thin wrapper over private handler) | Stable test; no reflection | One extra public method |
| **B** | Test invokes full agent sync path with mocked `CursorClient` only | Most realistic | Heavy setup; flaky |
| **C** | Extract `orchestration-gap-audit-engine.ts` pure module | Clean architecture | Larger refactor |

**Recommendation:** **A** for this PR scope; **C** as optional later refactor.

---

### Decision 6 — Commit granularity?

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | ~13–14 small commits per table above | Reviewable diffs | More SHAs |
| **B** | 4 commits (one per gap) | Faster review batches | Larger diffs |
| **C** | 1 squash commit | Single changelog entry | Hard to review |

**Recommendation:** **A** (consistent with original 12-commit spec spirit).

---

### Decision 7 — Required LLM rating missing after follow-up?

Applies when `needsLlmRating` was true (threshold and/or **mandatory_llm**) but the host reply has no matching `blast-radius-llm-ratings` row.

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | **Do not auto-apply** affected brief ops; add ops to **structural / approval** queue with reason `llm_rating_required`; deterministic tier still shown | Safe; matches mandatory intent | More human clicks when host fails |
| **B** | Fall back to **deterministic tier only** for that field | Keeps automation moving | Ignores mandatory_llm; may auto-apply risky edits |
| **C** | **Retry once** with steer, then A if still missing | Recovers transient omissions | Up to two extra host turns; fuse required |

**Recommendation:** **A**, with **optional C** (single retry) if audits often omit the fence in practice.

---

### Decision 8 — Where may Chris tune threshold and mandatory flags?

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | **Code defaults** in `brief-blast-radius-config.ts`; optional **per-project** JSON `orchestration_defaults.gap_audit_blast_radius_config` (merge at run start); per-run override on `gap_audit` for experiments | Clear layering; git-friendly project defaults | Project JSON needs validation UI later |
| **B** | Code defaults only until UI exists | Simplest ship | Retune requires release |
| **C** | App-wide `app_config.json` only | One knob for all projects | No per-project tuning |

**Recommendation:** **A** — defaults in code (threshold **0.5**, mandatory flags as in signal table example); project JSON optional for v1 (hand-edited); document shape in `BATTLEPLAN_STORAGE_V2.md` when implemented.

---

## Post-gap PR checklist (human)

- [ ] Chris approves this plan.
- [ ] Implementation on `cursor/auto-analyze-graph-orchestrate-61b3`.
- [ ] `npm run verify` green.
- [ ] `REPORT.md` updated.
- [ ] **Chris or Battleplan** opens PR to `develop` (not the agent).

---

## Open questions (non-blocking)

- Should target-repo `AGENTS.md` document how to respond to Battleplan’s **follow-up** `blast-radius-llm-ratings` request (not upfront scoring)? (Doc-only follow-up if desired.)
- Cap `decision_conflicts_pending` and `gap_audit_history` sizes are already specified; confirm caps in implementation match spec (50 vs 500).

*Plan author: implementation agent. Awaiting Chris approval to build.*