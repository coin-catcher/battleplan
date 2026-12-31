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
| **1. LLM blast-radius tier** | `scoreBriefFieldChange` accepts `llmTier` but nothing supplies it; classify uses deterministic only | `final_tier = max(deterministic_tier, llm_tier)` per field/op |
| **2. DONE fallback extract** | No scan on task completion | On `DONE`, scan messages (+ optional manifest) for `decision` blocks / grilling Q&A; upsert ledger with dedupe |
| **3. Ledger UI + conflicts** | Analyze tab is read-only; `tryParseDecisionConflictsFromAssistant` exists, not persisted or surfaced | Edit / revoke / supersede; queue `decision_conflict` for human resolution |
| **4. Orchestration gap-audit E2E** | Unit tests on classifier/parser/host + dispatch gate; no `local-engine.orchestration-gap-audit.test.ts` | Engine integration: completion → audit → auto-amend / structural pause / High → human / ledger at dispatch |

---

## Gap 1 — LLM blast-radius tier

### Approach

1. **Extend the orchestration machine-output contract** in `buildOrchestrationScopedGapAuditMarkdown` (wrapper in `brainstorm-frontier-probe.ts`) with a third fenced JSON block:

   ````markdown
   ```blast-radius-assessments
   { "assessments": [
     { "task_id": "…", "field": "goal", "blast_radius": "low|medium|high", "rationale": "…" }
   ]}
   ```
   ````

   One assessment per **sensitive field** that appears in `auto-amendments` `patch_node.brief` (goal, scope, acceptance, and escalated verify/context/forbidden per spec table). The audit host already has graph + orchestration appendix context; this avoids a **second** Cursor turn in the common case.

2. **Parse** assessments in new `src/app/core/blast-radius-assessments-parse.ts` (mirror `graph-delta-orchestration-parse.ts`), with tests in `blast-radius-assessments-parse.test.ts`.

3. **Plumb into classification** — extend `classifyPatchNodeOp` / `classifyGraphDeltaOps` to accept `Map<string, BlastRadiusTier>` keyed by `task_id|field` (or pass assessment list). For each changed sensitive field, call `scoreBriefFieldChange(..., llmTier)` so `combineBlastRadiusTiers` runs. Store `llm_tier` and `rationale` on `ClassifiedBriefPatch` and on amendment log patches (types already allow optional `llm_tier` on log entries in spirit; extend `ClassifiedBriefPatch` explicitly).

4. **Apply path** — in `onOrchestrationGapAuditReply` (`local-engine.ts`), parse assessments before `classifyGraphDeltaOps`. On parse failure or empty assessments: **deterministic only** (spec failure mode). Never downgrade deterministic **high**.

5. **Optional follow-up steer** (only if Chris chooses Option B below): if assessments block missing and `auto-amendments` contains sensitive-field patches, single steer on host: “emit `blast-radius-assessments` only” — gated by fuse to avoid audit loops.

### Files touched

| File | Change |
|------|--------|
| `src/app/core/brainstorm-frontier-probe.ts` | Document third JSON block in orchestration appendix |
| `src/app/core/blast-radius-assessments-parse.ts` | **New** — parse + validate assessments |
| `src/app/core/graph-delta-classify.ts` | Accept LLM map; populate `llm_tier` on classified patches |
| `src/app/core/brief-blast-radius.ts` | Export helper to key assessments; ensure `llm_tier` on result type |
| `src/app/core/orchestration-gap-audit.ts` | Optional: type for assessment row on `GapAuditAmendmentPatchLog` |
| `src/app/data/local-engine.ts` | Wire parse → classify in `onOrchestrationGapAuditReply` |
| `src/app/app.component.html` | Structural modal: show deterministic score + LLM rationale when present (ties to Gap 3/4 UX) |
| `brainstorm-frontier-probe.test.ts` | Assert orchestration prompt mentions `blast-radius-assessments` |
| `brief-blast-radius.test.ts` | Example 4 style: disagree → max tier |
| `graph-delta-classify.test.ts` | Patch classified high when LLM says high even if deterministic medium |

### Commit breakdown (Gap 1)

1. `feat(gap-audit): blast-radius-assessments parse and prompt contract`
2. `feat(gap-audit): merge LLM tier in classify and orchestration apply path`

### Tests

- Unit: parser fixtures (valid / malformed / partial).
- Unit: `classifyGraphDeltaOps` with assessment map — **High** routes to structural bundle (existing behavior) when `max(det, llm)` is high.
- Extend `brief-blast-radius.test.ts` Example 4 (DOING + scope expand, LLM high).

### Risks

| Risk | Mitigation |
|------|------------|
| Host omits assessments block | Deterministic-only fallback; log `orchTrace` detail |
| Host hallucinates wrong `task_id`/`field` | Validate keys against actual patch ops; ignore unknown rows |
| Extra prompt tokens / cost | Same turn only; assessments are small JSON |

### Rough size

**Medium** — ~4 new/edited core modules, ~1 engine hook, ~150–250 LOC production + tests.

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

### Approach

1. **Persistence for conflicts** — extend `Project` (local `project_config.json`):

   ```ts
   decision_conflicts_pending?: DecisionConflictQueueItem[];
   ```

   `DecisionConflictQueueItem`: `conflict_id`, `decision_id`, `proposed_option`, `reason`, `source_task_id`, `source_message_id?`, `created_at`, `status: 'pending' | 'resolved' | 'dismissed'`.

2. **Engine API** (`local-engine.ts` + `battleplan-api.service.ts`):
   - `upsertDecisionEntry(projectId, entry)` — human edit creates **supersede** chain (`upsertDecisionEntry` with new `decision_id`, old → `superseded`).
   - `revokeDecisionEntry(projectId, decisionId)`
   - `supersedeDecisionEntry(projectId, decisionId, patch)` — explicit wrapper
   - `recordDecisionConflictsFromAssistant(taskId, content)` — on assistant persist (same hook as `captureAssistantDecisionBlocks`); merge into queue, dedupe by `decision_id` + `proposed_option`
   - `resolveDecisionConflict(projectId, conflictId, resolution)` — resolutions: **accept proposed** (supersede ledger), **keep existing** (dismiss), **custom option** (supersede with human text)

3. **Store** (`battleplan-store.service.ts`):
   - Signals: `decisionConflictsPending`, `decisionLedgerEntries` (existing)
   - Actions: `saveDecisionEdit`, `revokeDecision`, `resolveConflict`, refresh after mutations
   - Banner when `decisionConflictsPending.length > 0` (project toolbar or Analyze tab)

4. **UI** (`app.component.html` / `.ts`):
   - Replace read-only ledger list with expandable rows: **Edit**, **Revoke**, **Supersede** (modal: question, chosen_option, rationale, scope promote to project — **recommended B** in decisions below).
   - **Conflicts** sub-panel: list pending conflicts, link to ledger entry, actions above.
   - Show `last_dispatch_decision_ids` on selected task (from `ProjectTask`) in task Details or Analyze.

5. **Styles** — reuse `orchestration-blockers-modal` / list patterns in `styles.scss`.

### Files touched

| File | Change |
|------|--------|
| `src/app/core/decision-ledger.ts` | Helpers for supersede/revoke payloads (may already exist; extend) |
| `src/app/core/models.ts` | `DecisionConflictQueueItem`, project field |
| `src/app/data/local-engine.ts` | CRUD + conflict capture on assistant ingest |
| `src/app/api/battleplan-api.service.ts` | Public methods |
| `src/app/state/battleplan-store.service.ts` | Signals + actions |
| `src/app/app.component.html` / `.ts` | Ledger editor + conflict modals |
| `src/styles.scss` | Minor list/modal classes |
| `decision-json-extract.test.ts` | Already has conflict parse; add engine queue test |

### Commit breakdown (Gap 3)

1. `feat(decision-ledger): persist decision_conflict queue and engine CRUD`
2. `feat(decision-ledger): ledger edit/revoke/supersede and conflict resolution UI`

### Tests

- Unit: `resolveDecisionConflict` logic (supersede chain) in `decision-ledger.test.ts` or new `decision-conflict.test.ts`.
- Store: optional shallow test via engine public API.
- Manual: agent emits `decision_conflict` → banner → resolve → ledger updates.

### Risks

| Risk | Mitigation |
|------|------------|
| Scope promote to `project` by mistake | Confirm in modal; default graph-scoped |
| Git sync races on ledger edit | Same `writeDecisionLedgerDocument` path; sync button unchanged |
| Large conflict queue | Cap pending list (e.g. 50), FIFO notice |

### Rough size

**Large** — ~6–8 files, ~400–600 LOC UI + engine + types (biggest gap).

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

(Gap 1 LLM assessments fixture can be added to the same E2E reply once Gap 1 lands.)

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
| 2–3 | Blast-radius assessments parse + wire | 1 |
| 4–5 | DONE extract + funnel | 2 |
| 6–7 | Conflict queue + ledger CRUD | 3 |
| 8–9 | Ledger + conflict UI | 3 |
| 10–11 | Orchestration gap-audit integration test | 4 |
| 12 | `docs: update REPORT.md` + spec implementation notes | — |

**Total:** ~11–12 commits on top of `887d990` (report). Alternative: **4 commits** (one per gap) if Chris prefers fewer, larger reviews.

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

### Decision 1 — How to obtain LLM blast-radius tier?

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | **Same audit turn**: require fenced `blast-radius-assessments` JSON alongside `auto-amendments` / `structural-proposal` | Matches spec “structured JSON”; no extra latency/cost; single parse path | Model may omit block → deterministic-only fallback |
| **B** | **Follow-up steer** on host when assessments missing | Higher chance of LLM tier when first reply incomplete | Extra Cursor turn; audit mutex longer; more failure modes |
| **C** | **Embedded per-op meta** inside each `patch_node` in `auto-amendments` | One block only | Extends graph-delta schema; validators must ignore unknown keys |

**Recommendation:** **A** — extend prompt + parse third fence; optional B as fuse-limited fallback only if audits often omit assessments in practice.

---

### Decision 2 — DONE fallback: auto-activate extracted entries?

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A** | All deduped extractions → `status: 'active'` immediately | Simple; maximal capture | Grill pairing false positives propagate |
| **B (recommended)** | Fenced `decision` blocks → **active**; grilling-only → **`pending_confirm`** until human accepts in ledger UI | Aligns with spec “lower trust”; uses Gap 3 UI | Slightly more UX |
| **C** | All extractions → `pending_confirm` | Safest | Humans must confirm everything; slows adoption |

**Recommendation:** **B**.

---

### Decision 3 — Resolving `decision_conflict` vs editing ledger directly?

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | Conflict queue drives **supersede**; direct edit/revoke available in ledger panel for proactive fixes | Clear audit trail; matches agent contract | Two UI surfaces to learn |
| **B** | Conflicts only informational; human must open ledger and edit manually | Minimal logic | Easy to ignore conflicts |
| **C** | Auto-accept proposed_option after N days | Hands-off | Violates human-in-the-loop spirit |

**Recommendation:** **A** — resolve actions call same `supersedeDecisionEntry` as manual edit.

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
| **A (recommended)** | ~11–12 small commits per table above | Reviewable diffs | More SHAs |
| **B** | 4 commits (one per gap) | Faster review batches | Larger diffs |
| **C** | 1 squash commit | Single changelog entry | Hard to review |

**Recommendation:** **A** (consistent with original 12-commit spec spirit).

---

## Post-gap PR checklist (human)

- [ ] Chris approves this plan.
- [ ] Implementation on `cursor/auto-analyze-graph-orchestrate-61b3`.
- [ ] `npm run verify` green.
- [ ] `REPORT.md` updated.
- [ ] **Chris or Battleplan** opens PR to `develop` (not the agent).

---

## Open questions (non-blocking)

- Should `blast-radius-assessments` be required in CI fixture prompts for gap-audit host agents in target repos’ `AGENTS.md`? (Out of scope unless Chris wants doc-only follow-up.)
- Cap `decision_conflicts_pending` and `gap_audit_history` sizes are already specified; confirm caps in implementation match spec (50 vs 500).

*Plan author: implementation agent. Awaiting Chris approval to build.*