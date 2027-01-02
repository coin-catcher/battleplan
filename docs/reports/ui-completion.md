# UI completion report

Branch: `cursor/merge-lock-followup` (from `develop` @ eb344cb).

## Develop CI fix (Playwright Electron)

**Root cause:** `playwright.config.ts` started the browser `webServer` with `npm run build` (default production `ng build`), which **overwrote** `dist/frontend/browser/` produced by `npm run build:electron` and reset `<base href="/">`. Electron loads `index.html` via `file://`; absolute base breaks chunk URLs (`ERR_FILE_NOT_FOUND`), Angular never bootstraps, and specs time out on `.map-stage .map-node` because the mindmap is gated on `store.project()` after `loadProjects()`.

**Fix:** Serve browser tests with `ng serve --configuration development` only (no production build clobber). Added heuristics **H6** to reject Electron dist without `<base href="./">`. Electron launch helper adds container-safe Chromium flags and documents `--user-data-dir`; main process calls `app.setPath('userData', …)` from argv before first read.

- **Playwright:** 17/17 green under `CI=true` + `xvfb-run` (same as `.github/workflows/test-develop.yml`)
- **`npm run verify`:** PASS (759 unit tests, coverage >80%)

### Screenshots (`docs/reports/screenshots/`)

| File | Spec |
|------|------|
| `electron-decisions-tab.png` | `ui-completion-electron` |
| `electron-drawer-conflicts.png` | `ui-completion-electron` |
| `electron-drawer-pending.png` | `ui-completion-electron` |
| `electron-drawer-develop-red.png` | `ui-completion-electron` |
| `electron-grilling-cards.png` | `grilling-cards-electron` |
| `electron-needs-attention-structural.png` | `orchestration-live-electron` |
| `electron-mindmap-new-node.png` | `orchestration-live-electron` |
| `electron-orchestration-parallel-doing.png` | `orchestration-parallel-electron` |
| `electron-project-analysis-tab.png` | `project-analysis-electron` |
| `electron-task-analyze-red.png` | `task-analyze-status-electron` |
| `electron-task-analyze-done.png` | `task-analyze-status-electron` |
| `electron-chat-external-link-tooltip.png` | `external-links-electron` |
| `electron-analyze-panel-720px.png` | `analyze-panel-scroll-electron` |

## Merge-lock follow-up (same branch)

- Reentrant `mergeBySourceBranchMutex` so `continueTaskMergeRecovery` can call `executeApproveMergeWhilePending` under the per-source-branch lock without deadlock.
- `docs/TASK_STATUS_TRANSITIONS.md` — completion policy matches authoritative agent completion (non-terminal runs are not completed from transcript heuristics).

---

**DEVELOP FIX READY** — `794e4fcaaa15e0fe7e8672181181f382beccb861` on `cursor/merge-lock-followup` (includes `chore: bump version to 1.0.108`).