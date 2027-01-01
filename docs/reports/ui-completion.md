# UI completion report

Branch: `cursor/orchestrate-ui-completion` (stacked from `develop`).  
Agents do not open PRs per `AGENTS.md`; Battleplan/humans merge when green.

## Live findings (Chris)

| When (ET) | Finding | Status |
|-----------|---------|--------|
| v1.0.107 ~12:54 PM | **Unsaved changes** modal stayed open ~30s after Yes while pending GitHub refresh ran | **Fixed** — modal closes immediately; save + pending refresh async with inline Saving…/Refreshing…; non-modal error + Retry; H17 lint; Electron test with delayed recompute |
| ~12:58 PM | **Grilling** showed only decision id + recommendation; need full decision context app-wide | **In progress** — `GRILLING_FORMAT_CONTRACT` injected via `wrapAgentRunPromptForProject`; extended parse model + contract tests; grilling cards UI + Playwright pending |
| ~12:59 PM | **External links** opened a **blank Electron window** instead of the system browser | **Fixed** — `setWindowOpenHandler` + `will-navigate` on main `BrowserWindow`; URL allowlist (`http`/`https`/`mailto`); renderer `battleplanExternalLinks` on shell + drawer; link `title` tooltip + Copy link context menu; Playwright + unit tests |
| ~1:05 PM | **Analyze tab** right panel did not scroll — **Project decisions** cut off at bottom | **Fixed** — `task-page-body--scroll` + `project-page` scroll; collapsible sections (`app-collapsible-section`) with persisted `panel_sections_collapsed` prefs; Analyze / Decisions / Orchestration tabs; Playwright at 720px + screenshot |
| ~1:07 PM | **Graph decisions** looked task-local — Analyze showed full ledger with `(status, task_id)` on the task page | **Fixed** — root cause: UI listed all `decisionLedgerEntries` (ledger is project-wide; `source_task_id` is provenance only). Analyze + labels now use shared ledger only, filtered by `applicable-rules` per task graph; live refresh on `ledger` workspace events; promotion from chat at done/send; agent contract + prompt labels `Graph decision · from task X` |
| ~1:09 PM | Analyze must not read task-local decision copies | **Fixed** — same as 1:07 (no task-file decision source; `ledgerEntriesForTaskAnalyze`; `loadDecisionLedger` on project open); Electron: `playwright/decision-ledger-analyze-electron.spec.ts` |
| v1.0.107 ~2:15 PM ET | **Repeat grilling** — agents re-asked decisions humans already answered in another task | **Root cause:** `decisionPromptExtras()` (ledger block + `DECISION_LEDGER_AGENT_CONTRACT`) was wired only on `launchWithFirstMessage`, `reExecuteOrchestrationTask`, and `sendTaskMessage`. Other task-scoped Cursor paths (`generateTaskTasks`, layered/repair generate, gap-audit send, merge-conflict recovery steer, branch-refresh steer, queued flush) called `wrapAgentRunPromptForProject` **without** the ledger block. Prompt selection also preferred `binding_rules` only, then fell back to **upstream-edge** `decisionsForTask`, so same-graph decisions without an edge were dropped when `graph_id` was missing on the task overlay (also **fixed** in `applyTaskGraphsNodeOverlay`). **Fixed:** `task-agent-decision-prompt.ts` centralizes applicable rows (`ledgerEntriesForTaskAnalyze`) + `composeTaskAgentMessageBody`; `dispatchTaskScopedCursorRun` / `wrapTaskScopedCursorPrompt` on every task dispatch; flush rebuilds queued runs; UI **Decisions sent to agent** shows `last_dispatch_decision_ids`; engine tests in `local-engine.decision-propagation.test.ts` + `local-engine.cursor-prompt-coverage.test.ts`. |
| ~2:19 PM ET (Chris approved) | **ANALYZE** task status + lifecycle before DONE | **Fixed** — `TODO → DOING → REVIEW → ANALYZE → DONE`; gap audit on **entering ANALYZE** (`transitionTaskToAnalyzePhase` / `beginTaskAnalyzeGapAudit`; removed batch `scheduleOrchestrationGapAuditAfterCompletions` on DONE); decision fallback on ANALYZE entry; structural hold + approve/reject → DONE; dependents blocked until DONE; orchestration in-flight includes ANALYZE; mindmap/kanban/legend **red** (`--status-analyze`); `analyze_state`, `deferred_analyze_task_ids`; docs `TASK_STATUS_TRANSITIONS.md` + `GRAPH_ORCHESTRATION.md`; tests `local-engine.task-analyze.test.ts`, `task-analyze-lifecycle.test.ts`, `task-state-machine.test.ts`; Electron `playwright/task-analyze-status-electron.spec.ts` → `/opt/cursor/artifacts/electron-task-analyze-red.png`. |
| ~2:30 PM ET (Chris approved) | Remove task **Analyze** tab; add project **Analysis** tab | **Fixed** — `app-project-analysis-tab`: virtualized `gap_audit_history` (outcome, counts, triggers), per-audit amendments + **Revert** (`revertOrchestrationGapAuditAmendment`), pending structural inline approve/reject or Needs attention; **Run analysis now** per graph (`runOnDemandGraphAnalysis`); tasks in **ANALYZE** with phase; decisions **only** on Decisions tab; deleted manual Search/Amend UI + `runScopedGraphGapAudit` / `applyGapAuditFromLastAssistant` / `canShowGraphGapAudit` store surface. Electron: `playwright/project-analysis-electron.spec.ts` → `/opt/cursor/artifacts/electron-project-analysis-tab.png`. |

## External links (NFR / security)

- **Main process:** `electron/external-links.ts` denies all `window.open` and blocks off-origin navigation; allowed schemes open via `openExternalUrlIfAllowed` (`electron/open-external-url.ts`).
- **Renderer:** `[battleplanExternalLinks]` intercepts anchor clicks in Electron and calls `shell:openExternal` IPC (same allowlist).
- **Tests:** `src/app/core/external-url.test.ts`; `playwright/external-links-electron.spec.ts` (no second window; log stub via `BATTLEPLAN_TEST_OPEN_EXTERNAL_LOG`).

Screenshot: `/opt/cursor/artifacts/electron-chat-external-link-tooltip.png` (after e2e run).

## Project Analysis tab

- Component: `src/app/components/project-analysis-tab/` (collapsible sections + virtualized history).
- Engine: `GapAuditHistoryEntry.outcome`, `runOnDemandGraphAnalysis`, `patchGapAuditHistoryOutcome` on structural approve/reject.

Screenshots: `/opt/cursor/artifacts/electron-project-analysis-tab.png` (`playwright/project-analysis-electron.spec.ts`); `/opt/cursor/artifacts/electron-analyze-panel-720px.png` (Analysis + Decisions at 720px).

## Evidence paths

- Electron UI completion: `/opt/cursor/artifacts/electron-decisions-tab.png`, `electron-drawer-*.png` (when `playwright/ui-completion-electron.spec.ts` is run).
- Unsaved modal: `playwright/unsaved-modal-electron.spec.ts`.
- External links: `playwright/external-links-electron.spec.ts`.

## Verify

`npm run verify` **PASS** (733 unit tests, coverage >80%) at `2db6fff` on `cursor/orchestrate-ui-completion`.  
Electron: `playwright/project-analysis-electron.spec.ts` **PASS** → `/opt/cursor/artifacts/electron-project-analysis-tab.png`.