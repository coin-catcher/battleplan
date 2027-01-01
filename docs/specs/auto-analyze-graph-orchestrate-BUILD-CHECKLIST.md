# Gap-closure build checklist

**Branch:** `cursor/auto-analyze-graph-orchestrate-61b3`  
**Plan:** [auto-analyze-graph-orchestrate-GAPS-PLAN.md](./auto-analyze-graph-orchestrate-GAPS-PLAN.md)  
**Authorized:** Chris **GO ~10:35 PM ET**; **continuous build ~10:36 PM ET** — Phases **1 → 2 → 3** without pausing between phases (verify + phase report after each). **~10:37 PM ET:** Phase 1 must ship **full H1–H16**; stable **verify + Electron perf + e2e** at Phase 1 gate, then **auto Phase 2**; **Phase 2 end = MERGE CHECKPOINT** (`PHASE 2 READY TO MERGE`); Phase 3 continues on same branch unless Chris says otherwise.

Work **top to bottom**. Tick `[x]` in the **same commit** as the implementing code. Run **`npm run verify`** before each phase gate. **6-A″:** code commits separate from decision/config (**battleplan**) commits.

**Excluded:** local agents, **D21**, factory **`versions check`**, keychain (**b2**), **22-D**, judge stack.

---

## Phase 1 — Perf, IPC, CI, legal, project split

**Decisions:** **NFR-1 A + S1**, **24**, **b1**, **MIT-0**, **D24 xvfb**, **D2/D22** caps (history/conflict ingest deferred to Phase 2 where UI exists).

| Done | ID | Item | Acceptance | Proves | Plan |
|------|-----|------|------------|--------|------|
| [x] | **P1-01** | **`InteractionTracer`** + `window.__BATTLEPLAN_PERF_LOG__` | Click `startAction(id)` → `markFeedback(id)` records duration ms | `interaction-tracer.test.ts` | [NFR-1 baseline](auto-analyze-graph-orchestrate-GAPS-PLAN.md#nfr-1-baseline-measurement) |
| [x] | **P1-02** | **`?perfOverlay=1`** dev overlay | Overlay lists last N actions + ms when query set | Manual / Playwright smoke | [NFR-1 Option A](auto-analyze-graph-orchestrate-GAPS-PLAN.md#nfr-1-enforcement--option-a-approved) |
| [x] | **P1-03** | **Pre-refactor baseline report** | `docs/perf/baseline-*.json` + short `BASELINE.md` for project open, tab switch, drawer, ledger scroll paths | Playwright or tracer harness exports JSON | [NFR-1 baseline](auto-analyze-graph-orchestrate-GAPS-PLAN.md#nfr-1-baseline-measurement) |
| [x] | **P1-04** | **Heavy perf refactor** — paginated/bounded `listTasks` / `listProjects` IPC (**H8**) | Large fixture: no full-graph blocking read on tab open | IPC contract test + file-repository test | [Hot spots](auto-analyze-graph-orchestrate-GAPS-PLAN.md#known-hot-spots--rule--fix) |
| [x] | **P1-05** | **Task index** — avoid full `locateTask` scan where possible | `getTask` by id uses index path | `file-repository.test.ts` | [Hot spots](auto-analyze-graph-orchestrate-GAPS-PLAN.md#known-hot-spots--rule--fix) |
| [x] | **P1-06** | **H1–H5** static enforcement | CI/`verify` greps: no `sendSync`, `@electron/remote`, hot-path `*Sync` fs | `scripts/check-electron-heuristics.sh` exit 0 | [H1–H5](auto-analyze-graph-orchestrate-GAPS-PLAN.md#electron-responsiveness-heuristics) |
| [x] | **P1-07** | **H6–H9** IPC contract tests | Payload/call-count budgets on instrumented actions | Vitest `ipc-perf-contract.test.ts` | [H6–H9](auto-analyze-graph-orchestrate-GAPS-PLAN.md#electron-responsiveness-heuristics) |
| [x] | **P1-08** | **H10–H14** perf test bootstrap | Long-task observer + feedback SLA hooks in test entry | Vitest / Playwright perf spec | [H10–H14](auto-analyze-graph-orchestrate-GAPS-PLAN.md#electron-responsiveness-heuristics) |
| [x] | **P1-09** | **H15–H16** — defer non-critical startup work | Migration/update checks after `ready` | Startup test or trace | [H15–H16](auto-analyze-graph-orchestrate-GAPS-PLAN.md#electron-responsiveness-heuristics) |
| [x] | **P1-10** | **`npm run verify`** runs heuristics + perf gate subset | `npm run verify` fails on injected violation | Local run green | [NFR-1 A](auto-analyze-graph-orchestrate-GAPS-PLAN.md#nfr-1-enforcement--option-a-approved) |
| [x] | **P1-11** | **b1** `project.json` + `project.secrets.json` + migration | Legacy `project_config.json` migrates; secrets not in git mirror | `file-repository.test.ts` migration case | [Project split](auto-analyze-graph-orchestrate-GAPS-PLAN.md#project-split-b1-approved) |
| [x] | **P1-12** | **Secret lint** `battleplan/**/*.json` | CI fails on denylisted keys in repo JSON | Script in `verify` / `test-develop` | [Guardrails](auto-analyze-graph-orchestrate-GAPS-PLAN.md#c-guardrails) |
| [x] | **P1-13** | **`LICENSE` MIT-0** | `Copyright (c) 2026 CoinCatcher` | File present | [MIT-0](auto-analyze-graph-orchestrate-GAPS-PLAN.md#repo-license-mit-0-approved) |
| [x] | **P1-14** | **`package.json`** `"license": "MIT-0"` | SPDX field set | `package.json` | [MIT-0](auto-analyze-graph-orchestrate-GAPS-PLAN.md#repo-license-mit-0-approved) |
| [x] | **P1-15** | **`THIRD_PARTY_NOTICES`** in desktop build | Generated on `build:electron` or `dist` | Artifact contains notices file | [MIT-0](auto-analyze-graph-orchestrate-GAPS-PLAN.md#repo-license-mit-0-approved) |
| [x] | **P1-16** | **`test-develop.yml`** | Push `develop`: lint, heuristics, unit, Playwright + xvfb Electron | Workflow file | [D24-B CI](auto-analyze-graph-orchestrate-GAPS-PLAN.md#d24-b-ci--develop-gate-approved) |
| [x] | **P1-17** | **`test-branch.yml`** | Push `cursor/ci-fix-*`: same suite as develop | Workflow file | [b2](auto-analyze-graph-orchestrate-GAPS-PLAN.md#d24-b-test-branch-gate-approved) |
| [x] | **P1-18** | **CI auto-fix** + **a2** auto-merge + **c1** + loop guard | **Engine:** workflow skip/dispatch when `CURSOR_API_KEY` missing. **Shipped UI:** `develop-ci-red-row` in Needs attention (pat from `project.secrets.json`, poll GitHub Actions) | Workflow + `develop-ci-github.ts` + Electron Playwright | [CI failure](auto-analyze-graph-orchestrate-GAPS-PLAN.md#d24-b-ci-failure--auto-dispatch-approved) |

### Phase 1 gate

| Done | Item | Acceptance | Proves |
|------|------|------------|--------|
| [x] | **P1-GATE** | **`npm run verify` green** | All Phase 1 boxes above checked | `npm run verify` |
| [x] | **P1-REPORT** | **Chris summary** | Phase 1 verification report: changes, checklist, baseline vs after, commits, manual steps | Bot / agent message |

---

## Phase 2 — Gaps, ledger, tokens, drawer (MERGE CHECKPOINT at P2-GATE)

| Done | ID | Item | Acceptance | Proves | Plan |
|------|-----|------|------------|--------|------|
| [x] | **P2-01** | **Gap 1** impact analysis / **1-A** gate | **Engine:** `evaluatePlanningImpactGate` + steer. **Shipped UI:** `impact-analysis-missing-row` in Approvals drawer | `planning-impact-analysis.test.ts` + Electron Playwright | [Gap 1](auto-analyze-graph-orchestrate-GAPS-PLAN.md#gap-1--llm-blast-radius-tier-client-side-gate--on-demand-llm) |
| [x] | **P2-02** | **Gap 2** DONE fallback + **22-A** | **Engine:** `decision-ledger-extract` tiers. **Shipped UI:** Pending tab rows for `BATTLEPLAN_DECISION_CONFIRM_REQUEST` | extract tests + Electron Playwright | [Gap 2](auto-analyze-graph-orchestrate-GAPS-PLAN.md#gap-2--done-fallback-scan-into-ledger) |
| [x] | **P2-03** | **Gap 3** **23-B** + caps **50/50/10** | **Engine:** caps + ingest. **Shipped UI:** Project **Decisions** tab + drawer tabs (virtualized ledger) | Electron Playwright + `workspace-change.test.ts` | [Gap 3](auto-analyze-graph-orchestrate-GAPS-PLAN.md#gap-3--ledger-ui-edit--revoke--supersede--decision_conflict-queue) |
| [x] | **P2-04** | **Gap 4** orchestration gap-audit E2E | `local-engine.orchestration-gap-audit.test.ts` | Vitest | [Gap 4](auto-analyze-graph-orchestrate-GAPS-PLAN.md#gap-4--end-to-end-orchestration-gap-audit-test) |
| [x] | **P2-05** | **`rules`/`applicable`** CLI + **9 F′** | Deterministic goldens | CLI tests | [Decision 9](auto-analyze-graph-orchestrate-GAPS-PLAN.md#decision-9--temporal-ledger-rule-types-world-has-changed-semver-windows) |
| [x] | **P2-06** | **`version_line.json`** (**D11 A′**) | Binding major.minor from develop | Document + test | [D11](auto-analyze-graph-orchestrate-GAPS-PLAN.md#decision-11--binding-semver-for-applicable-rules) |
| [x] | **P2-07** | **D3** plain tokens | `BATTLEPLAN_DECISION` / `_CONFIRM` / `_RULE_CONFLICT` parsers | `decision-plain-line-parse.test.ts` | [D3](auto-analyze-graph-orchestrate-GAPS-PLAN.md#d3--hard-cutover-plain-line-agent-handoffs-approved) |
| [x] | **P2-08** | **9-RC** conflict flow | **Engine:** queue + merge APIs. **Shipped UI:** Conflicts drawer **Merge / Reject** + diff summary | Engine tests + Electron Playwright | [9-RC](auto-analyze-graph-orchestrate-GAPS-PLAN.md#decision-9--ruleconflict-surfacing-9-rc) |
| [x] | **P2-09** | **4-A′** Approvals rows | Collapsed high-tier holds | Playwright **24-B** | [Decision 4](auto-analyze-graph-orchestrate-GAPS-PLAN.md#decision-4--high-blast-radius-structural-hold-ux) |
| [x] | **P2-10** | **B3/R1/P1** + `pushPlanningFilesToBranch` | Taxonomy commits | Integration tests | [6 git](auto-analyze-graph-orchestrate-GAPS-PLAN.md#6-git-mechanics-approved) |
| [x] | **P2-11** | **Extended sync** in `AGENTS.md` / `agent-branch.ts` | Policy lines match plan | Review | [8 extended sync](auto-analyze-graph-orchestrate-GAPS-PLAN.md#8-extended-sync-rule-approved) |
| [x] | **P2-12** | **24-B** feature UI Playwright | Needs attention / gap-audit flows | `playwright/` specs | [Decision 24](auto-analyze-graph-orchestrate-GAPS-PLAN.md#decision-24--deterministic-ui-level-automated-test-harness) |
| [x] | **P2-GATE** | **`npm run verify` green** + Phase 2 report | All P2 boxes | `npm run verify` |

---

## Phase 3 — Scorer CLI, 6-T, Orchestration form (do not start until Chris approves)

| Done | ID | Item | Acceptance | Proves | Plan |
|------|-----|------|------------|--------|------|
| [x] | **P3-01** | **`score`** CLI + library | Same output as app scorer | Golden tests | [6-T](auto-analyze-graph-orchestrate-GAPS-PLAN.md#decision-6-t--planning-mixture-approved-in-principle) |
| [x] | **P3-02** | **`battleplan/bin/battleplan-cli.mjs`** | Bundled in managed repo layout | Build artifact committed or scripted | [Managed CLI](auto-analyze-graph-orchestrate-GAPS-PLAN.md#managed-cli-distribution-approved) |
| [x] | **P3-03** | **6-T Option E** sub-branches + tokens | **Engine/CLI:** tokens + `planning-review-merge`. **Shipped UI:** E-review rows in Approvals + merge/reject | CLI tests + Electron Playwright | [6-T E](auto-analyze-graph-orchestrate-GAPS-PLAN.md#6-t-option-e-sub-details-approved) |
| [x] | **P3-04** | **Orchestration tab** `scoring_config` **form** | Save → P1 develop + steer | Component test / manual | [8 form UX](auto-analyze-graph-orchestrate-GAPS-PLAN.md#8-orchestration-tab--scoring_config-form-ux-approved) |
| [x] | **P3-GATE** | **`npm run verify` green** + Phase 3 report | All P3 boxes | `npm run verify` |

---

## UI completion — live graph + shipped surfaces (`cursor/orchestrate-ui-completion`)

| Done | ID | Item | Engine | Shipped UI | Proves |
|------|-----|------|--------|------------|--------|
| [x] | **UI-01** | Project **Decisions** tab (23-B L1) | Ledger persist APIs | Tab + virtual list + upcoming section | `ui-completion-electron.spec.ts` |
| [x] | **UI-02** | E-review merge/reject (9-RC + 6-T) | `planning-review-merge` | Drawer Approvals/Conflicts | Electron specs |
| [x] | **UI-03** | Needs attention discoverability | `needsAttentionCount` | Persistent badge + tab priority | Electron + browser 24-B |
| [x] | **UI-04** | Live workspace refresh | `WorkspaceChangeBus` + IPC `battleplan:workspace-changed` | Debounced store ingest + mindmap pins/highlight | `orchestration-live-electron.spec.ts` |
| [x] | **UI-GATE** | **`npm run verify` + Playwright (browser + Electron xvfb)** | | | `npm run verify` + `npm run test:perf-ui` |