# Implementation report: auto gap audit + decision ledger

**Branch:** `cursor/auto-analyze-graph-orchestrate-61b3` (base: `develop`, spec approved at `4da2a56`)  
**Status:** Implementation complete on branch; **no PR opened** per task instructions.

## Summary

Two mechanisms from the approved spec are implemented:

1. **Decision ledger** — `decision_ledger.json` beside task graphs, capture on grill/Send and agent `decision` fences, injection of **Decisions already made — do not re-ask** on Execute / re-execute / feedback, and a project decisions list on the task Analyze tab.
2. **Orchestration auto gap audit** — After completions (default cadence 1), a scoped GAP audit runs on the resolved host task; replies use **`auto-amendments`** / **`structural-proposal`** JSON fences; Low/Medium brief patches auto-apply with blast-radius scoring; High-tier and structural ops queue for approval; dispatch pauses while an audit is in flight or structural approval is pending.

Chris’s open questions **1–10** were implemented as recommended (pause dispatch on structural pending, blast-radius rubric, cadence 1, dual JSON blocks, `gap_audit_history` on project, separate ledger file, capture on grill/Send, graph-scoped decisions by default, host fallback, audits on pause when completions occur).

## Commits (newest first)

| SHA | Summary |
|-----|---------|
| `10a7c8d` | docs: workflow + storage notes for ledger and orchestration auto gap audit |
| `b4f026b` | feat(gap-audit): API, store signals, ledger panel, structural approval UI |
| `07a170c` | feat(gap-audit): blast-radius, classify, dual-block parser, host + orchestration prompt |
| `586ccc3` | feat(gap-audit): `OrchestrationGapAuditState` on run, transition kinds, dispatch gate |
| `e6eba53` | feat(decision-ledger): local-engine inject, capture, git mirror on task-graph sync |
| `667df89` | feat(decision-ledger): grills capture, JSON extract, propagate tests |
| `304e668` | feat(decision-ledger): core types, document, repository I/O (IDB/IPC/file) |

Earlier on the same branch (spec only): `4da2a56`, `b419840`, `394b751`.

## Files touched (by area)

| Area | Paths |
|------|--------|
| Decision ledger | `src/app/core/decision-ledger*.ts`, `decision-propagate.ts`, `decision-plain-line-parse.ts` (**D3** replaces `decision-json-extract.ts`), `decision-grilling-capture.ts`, `src/app/data/decision-ledger-engine.ts`, repo/IPC/IDB/electron I/O |
| Gap audit core | `orchestration-gap-audit.ts`, `brief-blast-radius.ts`, `graph-delta-classify.ts`, `graph-delta-orchestration-parse.ts`, `gap-audit-host.ts`, `task-brief-diff.ts`, `graph-orchestration.ts`, `brainstorm-frontier-probe.ts`, `graph-delta.ts`, `models.ts` |
| Engine | `src/app/data/local-engine.ts` (ledger + schedule/apply gap audit, structural approve/reject/revert) |
| API / UI | `battleplan-api.service.ts`, `battleplan-store.service.ts`, `app.component.html/ts` |
| Docs | `docs/BATTLEPLAN_STORAGE_V2.md`, `docs/TASK_WORKFLOW_LIFECYCLES.md`, this report |
| Tests | `decision-ledger.test.ts`, `decision-propagate.test.ts`, `decision-json-extract.test.ts`, `local-engine.decision-propagation.test.ts`, `brief-blast-radius.test.ts`, `graph-delta-classify.test.ts`, `graph-delta-orchestration-parse.test.ts`, `gap-audit-host.test.ts`, `graph-orchestration.test.ts` |

## How to try it manually

### Decision ledger

1. Open a project; on a **code** task with grilling, answer questions in chat and **Send** (or accept recommendations).
2. Open the task **Analyze** tab → **Project decisions (ledger)** lists entries.
3. Create a dependent task (ordering edge), complete upstream, **Execute** downstream; inspect the Cursor launch prompt (or orchestration trace) for **Decisions already made** and the decision id.
4. **Sync & push task graphs** — `decision_ledger.json` is written to the git mirror alongside `task_graphs.json` when present.

### Orchestration auto gap audit

1. Start **task graph orchestration** (mindmap play) on a graph whose host is a brainstorm/discovery root (or ensure a fallback host exists).
2. Complete a scoped task; toolbar may show **Gap audit running…**; dispatch pauses until the host agent finishes.
3. Host reply must include fenced **`auto-amendments`** and **`structural-proposal`** JSON (see spec contract).
4. Low/Medium brief patches apply automatically; **Graph changes need approval** opens the structural modal → Approve selected / Reject all.
5. After resolution, orchestration **advance** resumes.

## Verify

```text
npm run verify
```

Result: **pass** (build:electron, test:local, test:coverage). Coverage thresholds satisfied (v8 report ≥80% on configured paths).

## Deviations and notes

| Topic | Choice |
|-------|--------|
| LLM blast-radius tier | **Deterministic score only** in automation; optional `llmTier` parameter exists on `scoreBriefFieldChange` for a future follow-up classifier. Spec: LLM unavailable → deterministic only. |
| Commit plan | Spec listed **12** commits; delivered **7** implementation commits after **3** spec commits (engine gap-audit + ledger share `local-engine.ts` in one commit). |
| Decision UX | Ledger **view** on Analyze tab; edit/revoke/supersede UI partial; fence parsers in `decision-json-extract.ts` → **D3** plain tokens (**GAPS-PLAN** ~10:25 PM ET). |
| DONE fallback extract | Not implemented (commit 12 hardening item). |
| `local-engine.orchestration-gap-audit.test.ts` | Covered by unit tests on classifier/parser/host + `graph-orchestration.test.ts` dispatch gate; no full engine integration test file. |
| `graph-delta-classify` high-tier split | High brief patches are bundled into structural queue via `classifyGraphDeltaOps`; field-level sub-items in UI are not denormalized yet. |

## Known limitations

- Gap audit host must have (or inherit) a **Cursor agent**; otherwise audit is skipped with trace `no_host` / send error.
- Orchestration auto audit adds **one host agent turn per completion** (cadence 1) — cost/latency as spec warns.
- Structural approval applies **filtered ops in one** `applyGraphDeltaProposal` call (no per-checkbox filtering yet; approve uses all ops).
- Grilling question ids remain parser-derived (`q1`…) unless the agent uses project ids in `decision` blocks.

## Follow-ups (optional)

- DONE-time ledger fallback scan; exponential backoff when consecutive empty audits.
- LLM blast-radius follow-up JSON on audit host reply.
- Full Decisions panel CRUD (supersede/revoke/project scope promote).
- Dedicated `local-engine.orchestration-gap-audit.test.ts` integration test with mocked host reply.
- `docs/GRAPH_OF_AGENTS.md` brief auto-amend exception paragraph (not edited in this pass).

## Before merge to `develop`

Chris to confirm:

1. Accept **deterministic-only** blast-radius for v1 vs. requiring LLM classifier before merge.
2. Whether **partial decision UX** (view-only ledger) is enough for first merge or block on edit/revoke UI.
3. PR stacking target (`develop`) and human PR ownership (agents do not open PRs per `AGENTS.md`).