# Gap-closure plan (pre-PR to `develop`)

**Branch:** `cursor/auto-analyze-graph-orchestrate-61b3`  
**Approved spec:** `4da2a56` (`docs/specs/auto-analyze-graph-orchestrate.md`)  
**Baseline report:** `docs/specs/auto-analyze-graph-orchestrate-REPORT.md`  
**Status:** Plan only — **partial Chris approval** (see [Decision register](#decision-register)). **No implementation** of unapproved options until recorded. **Approved requirements** below are binding for gap-closure work.

Chris asked to close **four** known gaps vs the approved spec before opening a PR to `develop`. Per `AGENTS.md`, agents do **not** open PRs or merge; this plan ends with `npm run verify` green and a human-owned PR.

---

## Chris approvals & approved requirements

### Approved decisions

| ID | Approved option | When | Notes |
|----|-----------------|------|-------|
| **1** | **A (amended, APPROVED ~5:41 PM ET)** — heuristic gate → **impact analysis** on **6-T E-review** sub-branch (full follow-on planning set); **not** Low/Med/High rating fence | **Dec 31, 2026, ~4:25 PM ET** (Chris); amended **~5:40 PM ET**; **confirmed ~5:41 PM ET** | **Supersedes:** `blast-radius-llm-ratings`, **`final_tier = max(deterministic, llm)`**. [Decision 1](#decision-1--what-happens-when-battleplans-heuristic-gate-fires). |
| **7** | **A (+ optional C)** — missing impact analysis → **never auto-apply**; drawer **“impact analysis missing”** (score + signals); optional **single steer retry** for analysis only | **Dec 31, 2026, ~5:41 PM ET** (Chris) | Pairs with **1-A** amended. [Decision 7](#decision-7--impact-analysis-missing-after-gate-fires). |
| **8** | **A′′′ + extended sync + Orchestration form UX (APPROVED)** — repo **`scoring_config.json`**; [**form editor**](#8-orchestration-tab--scoring_config-form-ux-approved); **no** what-if preview (~10:34 PM ET) | **~5:53 PM ET**; **sync ~10:14 PM ET**; **UX ~10:34 PM ET** | [Decision 8](#decision-8--where-may-chris-tune-threshold-and-mandatory-flags). **P1** commits + **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`**. |
| **2** | **B** — **`BATTLEPLAN_DECISION`** or **`BATTLEPLAN_DECISION_CONFIRM_REQUEST`** → **`active`** (`decided_by: human`); **system-inferred** → **22-A** | **~4:49 PM ET**; tokens **~10:22–10:25 PM ET** | **No fenced `decision` JSON** ([**D3 cutover**](#d3--hard-cutover-plain-line-agent-handoffs-approved)). |
| **3** | **A** + **D3 hard cutover** — **`BATTLEPLAN_RULE_CONFLICT`** only (**~10:25 PM ET**); no legacy **`decision_conflict`** parsing | **~4:50 PM ET**; **9-RC ~6:05 PM ET**; **D3 ~10:25 PM ET** | Conflicts tab ingest = **9-RC** token + review sub-branch (**6-T E-review**). |
| **9-RC** | **Conflict surfacing** — rule–rule and **task–rule** vs **`binding_rules[]`**; **`BATTLEPLAN_RULE_CONFLICT`** + review sub-branch; **D13 folded in** (~6:19 PM ET) | **~6:05 PM ET** (approved); **amended ~6:19 PM ET** | No auto-revoke; rule binds until Chris **Approve**. [Decision 9](#decision-9--temporal-ledger-rule-types-world-has-changed-semver-windows) / [Decision 13](#decision-13--agent-reported-decision-invalidation-folded-into-9-rc). |
| **13** | **Folded into 9-RC** — policy clashes via **`BATTLEPLAN_RULE_CONFLICT`** + human review; **not** **13L** | **~6:19 PM ET** (Chris); **~6:22 PM ET** decoupled | **Gap-closure PR:** no local judge ([**Local scope A**](#local-judge-scope-gap-closure-pr)). **13L** → [deferred local agents](#deferred--follow-up-pr-local-agents). |
| **Local scope** | **Option A (APPROVED)** — **this gap-closure PR ships NO local model** (no bundle, no **13L** runtime, no judge sidecar) | **Dec 31, 2026, ~6:25 PM ET** (Chris) | Local stack + **D21** → [follow-up PR](#deferred--follow-up-pr-local-agents). Conflicts remain **9-RC** only. |
| **9** | **F′ (APPROVED)** — **`rule_type`** graph \| project \| epoch; semver window on any type; **World changed** (epoch rules only by default); **`rules`/`applicable` CLI**; deterministic precedence **PR-2** | **Dec 31, 2026, ~6:06 PM ET** (Chris) | Directions **~5:57–6:01 PM ET**; **9-RC ~6:05 PM ET**. Supersedes bulk-invalidate-all **F**. |
| **10** | **A (APPROVED)** — **omit** invalidated rules from agent prompts; settled by **`rules`/`applicable`** (**F′**) — agents see **`binding_rules`** only in prompts | **Dec 31, 2026, ~6:07 PM ET** (Chris) | **B** / **C** not pursued. [Decision 10](#decision-10--show-invalidated-decisions-in-dispatch-as-non-binding-context). |
| **11** | **A′ (APPROVED)** — **`version_line.json`** on **`develop`** → **`binding_major_minor`** for extractor only; no task override (**FIX-FWD**) | **Dec 31, 2026, ~6:15 PM ET** (Chris) | **11-T1** dropped. Factory sync shelved **~6:13 PM ET**. |
| **12** | **A (APPROVED)** — **omit** upcoming rules from all agent prompts; **`upcoming_rules[]`** UI-only (**23-B** Decisions tab) | **Dec 31, 2026, ~6:16 PM ET** (Chris) | **B** / **C** declined. [Decision 12](#decision-12--upcoming-not-yet-effective-version-gated-decisions-in-dispatch). |
| **5** | **A** — public **`completeOrchestrationGapAuditReply(projectId, replyText)`** on `LocalEngine` (thin wrapper) for Vitest / engine integration tests | **Dec 31, 2026, ~5:06 PM ET** (Chris) | Locks **[Gap 4](#gap-4--end-to-end-orchestration-gap-audit-test)** in-memory seam for **this PR**; **not** a substitute for UI harness (**24** still separate). |
| **6** | **A′′** + **git mechanics (APPROVED ~10:12 PM ET)** — taxonomy; **[B3](#6-git-mechanics-approved)** / **[R1](#6-git-mechanics-approved)** / **[P1](#6-git-mechanics-approved)** / **`pushPlanningFilesToBranch`** | **~5:16 PM ET** (taxonomy); **~10:12 PM ET** (git) | **[6-T Option E](#decision-6-t--planning-mixture-approved-in-principle)**. |
| **6-T** | **Option E + sub-details (APPROVED)** — scorer CLI; **E-auto** / **E-review** / **E-human**; [mechanics](#6-t-option-e-sub-details-approved) (~10:11 PM ET) | **~5:34 PM ET** (flow); **sub-details ~10:11 PM ET** | Tokens, review branches, merge, trailers, **M1**/**U1**/**A1**, pending caps. |
| **Repo layout** | **`/battleplan/`** + **project split b1 (APPROVED ~10:22 PM ET)** — repo **`project.json`** + local **`project.secrets.json`** in **Phase 1** | **~10:16–10:22 PM ET** | [Storage](#managed-repo-battleplan-layout--project-storage); CLI **Phase 3**; **b2** keychain deferred. |
| **Build** | **Phased checklist-driven build** — **three** implementation phases (**6:25 PM ET**); verify between items | **~5:36 PM ET** (Chris); **amended ~6:25 PM ET** | [Build process](#build-process-approved). No local-model phase in this PR. |
| **4** | **A′** — High blast-radius / structural holds reviewed in **Needs attention** drawer **Approvals** tab (**23-B** amended); one collapsed row per change, whole-change **Approve / Reject** only (**no** per-field partial approval) | **Dec 31, 2026, ~4:56 PM ET** (Chris) | Replaces separate structural approval modal; **Reject** may include note to agent/gap-audit. |
| **23** | **B** (amended **~4:56 PM ET**) — three layers: project **Decisions** tab; task Analyze filtered view; **one** **Needs attention** badge + **tabbed** right drawer (**Approvals** \| **Conflicts** \| **Pending decisions**) | **Dec 31, 2026, ~4:52 PM ET** (Chris); drawer tabs **~4:56 PM ET** | **Approvals** = gap-audit (**4-A′**); **Conflicts** = **`BATTLEPLAN_RULE_CONFLICT`** only; **Pending** = **`pending_confirm`**, notice-tier revert. |
| **22** | **A (APPROVED)** — tiered blast-radius + **`BATTLEPLAN_DECISION`** / **`BATTLEPLAN_DECISION_CONFIRM_REQUEST`** (**~10:22–10:25 PM ET**) | **~4:49 PM ET** (Chris) | **22-D** deferred. |
| **D3** | **Hard cutover (APPROVED)** — all gap-closure agent→Battleplan handoffs = **plain-line tokens**; **delete** fence parsers (not read-only) | **~10:25 PM ET** (Chris) | [D3](#d3--hard-cutover-plain-line-agent-handoffs-approved). |
| **D2 / D22 caps (APPROVED)** | **(1)** `gap_audit_history_by_graph` **50** / graph (retrospective only; ops stay on `gap_audit`); **(2)** `decision_conflicts_pending` **50** / project + dispatch pause; **(3)** `gap_audit_max_new_tasks_per_audit` default **10** → **Approvals** / E-review | **~10:29 PM ET** (Chris) | [Caps](#d2--d22--queue-caps--gap-audit-limits-approved). |
| **Repo license** | **MIT-0 (APPROVED)** — **`Copyright (c) 2026 CoinCatcher`**, **`package.json`** `"license": "MIT-0"`, **third-party notices** — **Phase 1** | **~10:32–10:33 PM ET** (Chris) | [MIT-0](#repo-license-mit-0-approved). |
| **Build** | **CHECKLIST + GO (APPROVED)** — [**BUILD-CHECKLIST**](auto-analyze-graph-orchestrate-BUILD-CHECKLIST.md); **Phase 1** implementation authorized ~10:35 PM ET | Chris | [Build process](#build-process-approved). |
| **24** | **B + CI + auto-fix + xvfb Electron perf (APPROVED)** — **`test-develop.yml`** / **`test-branch.yml`**; **Electron perf under `xvfb` in same job** (~10:30 PM ET) | **~10:00–10:30 PM ET** (Chris) | [CI gate](#d24-b-ci--develop-gate-approved) · [xvfb](#d24-xvfb-electron-perf-in-ci-approved). |
| **NFR-1** | **Option A + sequencing S1 (APPROVED)** — **all H1–H16**; perf **Phase 1** before gap/scorer work ([build](#build-process-approved)) | **~10:09–10:10 PM ET** (Chris) | Baseline first; perf fixes de-risk later phases. |

*Gap-closure PR binding:* decisions **1**, **2**, **3** + **D3** + **D2/D22 caps**, **4**, **5**, **6**, **6-T**, **7**, **8**, **9**, **9-RC**, **10**, **11**, **12**, **13**, **22-A** + **`BATTLEPLAN_DECISION`** / **`BATTLEPLAN_DECISION_CONFIRM_REQUEST`** / **`BATTLEPLAN_RULE_CONFLICT`** (not **22-D**), **23**, **24**, **NFR-1** (**A** + **S1**), **Local scope A**, **Build** (**S1**). **20** / **13L** / **22-D** / **D9 tuning** / **D14–D21** / judge telemetry → [deferred local agents](#deferred--follow-up-pr-local-agents).*

### Approved requirement — judge call telemetry (calibration v1)

> **Not in gap-closure PR** — Chris **Local scope Option A** (**~6:25 PM ET**). Requirement preserved for [follow-up: local agents](#deferred--follow-up-pr-local-agents).

Every **invalidation** local logprob judge call (**Decision 13L**, **20-A′** default) plus OpenJev readout or escalation backends that expose token-level scores **must** persist, for each scored row:

| Field | Purpose |
|-------|---------|
| **`judge_call_kind`** | `invalidation` (production); optional `blast_radius_tier_shadow` — **research only**, **Decision 1-D deferred** — must **not** affect gap-audit outcomes |
| **`evidence_card_hash`** | SHA-256 of structured evidence card bytes (cache key; see **13L** input discipline) |
| **`input_token_count`** | Tokens fed to judge after cap/truncation |
| **`logprob_yes`**, **`logprob_no`** | Raw next-token logprobs for canonical **Yes/No** tokens |
| **`raw_p_yes`** | Normalized **P(yes)** (v1 **`likelihood`** before Platt) |
| **`shadow_mode`** | `true` while invalidation auto-apply disabled pending ORI-1 / per-scope promotion |
| **`scope_tier`** | `epoch` \| `graph` \| `project` for threshold compare |
| **`judge_model_id`** | Registry id / HF repo id (e.g. `Qwen/Qwen3.5-4B`; fallback `Qwen/Qwen2.5-1.5B-Instruct`) |
| **`judge_model_version`** | Pin when known (revision, GGUF release tag) |
| **`judge_model_quant_hash`** | SHA-256 of the artefact file used (GGUF path or bundle hash) |
| **`judge_prompt_template_version`** | Semver or hash of the Battleplan yes/no prompt template |
| **`judged_at`** | ISO-8601 timestamp |

Store on **`agent_invalidation_audit[]`** (copy **`raw_p_yes`** into **`invalidation_label_records[]`** when labels are derived). Feeds **[Future path: calibrating the local judge](#future-path-calibrating-the-local-judge)** — **v1** ships logging + conservative thresholds; **v2** fits Platt/temperature per **scope tier**.

### Standing non-functional requirements (Chris)

| ID | Requirement | When recorded |
|----|-------------|---------------|
| **NFR-1** | **Option A + S1 (APPROVED ~10:09–10:10 PM ET)** — **all H1–H16** build-failing; **Phase 1** perf before ledger/drawer/extractor/scorer | **~5:05 PM ET** (≤1s SLA) | [Option A](#nfr-1-enforcement--option-a-approved) · [S1](#nfr-1-build-sequencing) |
| **MONO-1** | User repos Battleplan manages are **monorepos** with many SemVer **sub-projects**; **MAJOR.MINOR** locked equal repo-wide; **PATCH** may differ per sub-project (**principle** — cross-manifest **sync enforcement shelved** **~6:13 PM ET**) | **~6:11 PM ET** (Chris **requirement**) | **[Decision 11 A′](#decision-11--monorepo-major.minor-line-task-binding-version)** (**approved** ~6:15 PM ET). Sync/bump → **[Deferred — software factory](#deferred--battleplan-project-onboarding--software-factory)**. |
| **FIX-FWD** | **Fix-forward** — no historical hotfix lines; a defect on an older line is fixed on the **current** **`version_line.json`** MAJOR.MINOR (e.g. issue found while thinking about **1.4** work ships on **1.5**) | **Dec 31, 2026, ~6:15 PM ET** (Chris **policy**) | **Dropped** per-task **`binding_major_minor`** override (**11-T1**). |

---

## Non-functional requirements (project-wide)

### NFR-1 — UI responsiveness (≤ 1s)

**Policy:** For every user-initiated control (click, tap, keyboard submit, drag start, tab switch, drawer open), the UI must show **first meaningful feedback** within **≤ 1 second**. Work may continue asynchronously after that; lack of feedback within 1s is a **defect**, not “slow network.”

**What counts as “response” (not full completion):**

| Tier | User sees | Typical timing |
|------|-----------|----------------|
| **R0 — Immediate** | Control **pressed/disabled** state, optimistic row/badge change, or focus move | **≤ 100 ms** target (ideal) |
| **R1 — Acknowledged** | **Spinner / skeleton / inline “Working…”** on the affected surface | **≤ 300 ms** if work is known to continue |
| **R2 — Hard SLA** | **Any** of R0/R1 must occur | **≤ 1000 ms** — **test fail** in perf suite |
| **Complete** | Data saved, IPC finished, agent dispatched | May exceed 1s **only if** R1 progress is visible and updated |

**Suggested budgets (engineering + CI):**

| Measure | Target | Flag / fail |
|---------|--------|-------------|
| Click → first visual feedback (`data-testid` or aria live) | **< 100 ms** p50 locally | Log warning **> 50 ms** long-task correlation |
| Click → R2 acknowledgement | **≤ 1000 ms** hard | Playwright / Electron perf tests **fail** |
| Main-thread **Long Task** after interaction | — | **> 50 ms** counted (**H10**); **> 200 ms** **fail** in CI / overlay |
| IPC contract (serialized size / call count per action) | **H6–H9** thresholds | Vitest fail; optional nightly Electron RTT sample |
| Main process lag | **H4**, **H15** code rules | Nightly **`contentTracing`** optional — not PR gate under **24-P-B** |

**Background work:** Operations that cannot finish within 1s (git sync, GitHub, Cursor poll, ledger rewrite) must **never** block the UI thread waiting synchronously. Pattern: optimistic UI → `signal`/`async` pipeline → progress on the same surface (badge, toast, drawer row state, trace export).

**Electron alignment (verified Dec 2026):** The official [Performance tutorial](https://www.electronjs.org/docs/latest/tutorial/performance) checklist calls out **blocking the main process**, **blocking the renderer**, avoiding **synchronous IPC** and **`@electron/remote`**, preferring **async `fs`**, deferring **`require()`**, and using **worker threads** for CPU-heavy main work. Battleplan already uses **`contextBridge` + `ipcRenderer.invoke`** ([IPC tutorial](https://www.electronjs.org/docs/latest/tutorial/ipc); [Security](https://www.electronjs.org/docs/latest/tutorial/security) — isolate renderer, no direct Node). **NFR-1 enforcement** codifies those patterns in **lint + tests** runnable in CI **without** launching Electron for every PR (**Chris, ~5:06 PM ET**).

**Applies to:** desktop Electron (primary); **browser harness** enforces renderer + **IPC contract** rules via repository seam so fixes carry over.

---

### Electron responsiveness heuristics

Each rule maps to automated **build-failing** enforcement per **[NFR-1 Option A](#nfr-1-enforcement--option-a-approved)** (~10:09 PM ET Chris). Wired into **`npm run verify`** and **`develop` / `test-branch` CI** ([CI gate](#d24-b-ci--develop-gate-approved)).

#### Static analysis / CI grep

| Rule | Rationale (Electron docs) | Enforcement |
|------|---------------------------|-------------|
| **H1** — No `ipcRenderer.sendSync` / synchronous IPC | [Performance §3](https://www.electronjs.org/docs/latest/tutorial/performance) — blocks UI thread | ESLint `no-restricted-globals` / grep CI: zero `sendSync` in `src/` + `electron/preload.ts` |
| **H2** — No `@electron/remote` | Same §3 — “far too easy” to block UI | `no-restricted-imports` + CI grep |
| **H3** — No `*Sync` `fs` / `child_process` on main hot paths | §3 — prefer async `fs.promises` | Restrict in `electron/**` (allowlist test tooling); grep `readFileSync` etc. |
| **H4** — `ipcMain.handle` handlers are `async`; no long sync CPU/JSON in handler body before first `await` | §3 — don’t block main/UI thread | ESLint custom rule or `grep` + code review; split parse/worker |
| **H5** — Lazy `require()` for heavy main-only deps | §2 — defer load | Optional lint on top-level `require` in `electron/main.ts` |

#### IPC contract tests (Vitest + **24-B** via `BattleplanRepository` / fake bridge)

| Rule | Enforcement |
|------|-------------|
| **H6** — Max serialized payload per channel: **warn > 256 KB**, **fail > 1 MB** (tunable) | Wrap test double `invoke`; snapshot `repo:saveTask`, `repo:listTasks`, etc. |
| **H7** — No full-project document round-trip on **click-path** actions (status pin, tab, drawer) | Action → IPC catalog test: forbid `repo:saveProject` + full message arrays on mindmap pin |
| **H8** — List APIs **batched/paginated** for large graphs | Contract: `listTasks` returns summaries or pages; not N×`getTask` on open |
| **H9** — Bounded **IPC calls per user action** (e.g. ≤ 6 on project open) | Trace mock counts per `InteractionTracer` action id |

*Browser **24-B** uses `IdbRepository` but the same **LocalEngine** call graph — contract tests run against **`MemoryRepository`** + instrumented `IpcRepository` fake to assert channel budgets.*

#### Renderer (testable in Playwright / **24-B**)

| Rule | Enforcement |
|------|-------------|
| **H10** — Long Task on click path: flag **> 50 ms**, **CI fail > 200 ms** | `PerformanceObserver(longtask)` in test bootstrap; Playwright + **`__BATTLEPLAN_PERF_LOG__`** fail |
| **H11** — Large `JSON.parse` / stringify off hot path → **Web Worker** or chunked | Unit test + optional `grep` for `JSON.parse` in `battleplan-store` / component click handlers |
| **H12** — **OnPush** / **signals** for hot lists (mindmap, ledger, drawer) | Lint convention + Angular compiler; perf test on 200-row fixture |
| **H13** — **Virtualize** lists beyond threshold (~50 rows) | Test: scroll ledger tab fixture L — DOM node count bounded |
| **H14** — **Optimistic UI + spinner ≤ 100 ms** (R0/R1) | Playwright `data-testid="…-pending"` visible within 100 ms; hard 1s ([NFR-1](#nfr-1--ui-responsiveness-1s)) |

#### Main process

| Rule | Enforcement |
|------|-------------|
| **H15** — CPU/disk-heavy work in **`utilityProcess` / `worker_threads`** | Architecture review + benchmark for graph rebuild / import |
| **H16** — Defer non-critical startup (updates, migration) | §2 — stagger after `ready` | Startup trace budget test (optional Electron nightly) |

#### Interaction tracer (supports H10, H14)

**`InteractionTracer`** (renderer): `performance.mark` on `[data-testid]` click → first feedback mark; export `window.__BATTLEPLAN_PERF_LOG__` for Playwright and baseline capture. Dev overlay **`?perfOverlay=1`** (**in scope**, ~10:09 PM ET). Deep dives: Chrome Performance tab; Electron [`contentTracing`](https://www.electronjs.org/docs/latest/tutorial/performance) — **nightly/optional** supplement, not substitute for **H1–H16**.

#### NFR-1 enforcement — Option A (APPROVED) {#nfr-1-enforcement--option-a-approved}

Chris **Dec 31, 2026, ~10:09 PM ET**. **Chosen path:** **heavy performance refactor** — Chris reports current responsiveness can make the app **basically unusable** at times. **Policy:** enforce **all [H1–H16](#electron-responsiveness-heuristics)** as **build-failing** checks (lint/grep, Vitest IPC contracts, Playwright click paths, startup budget for **H16** where scripted in CI).

| Theme | Binding work (maps to rules) |
|-------|------------------------------|
| **Instrumentation** | Ship **`InteractionTracer`** + **`?perfOverlay=1`**; baseline JSON before refactor ([below](#nfr-1-baseline-measurement)) |
| **IPC / data layer** | **Payload limits** (**H6**); **batched/paginated** `listProjects` / `listTasks` — **no** N×`getTask` on open (**H7**, **H8**); remove **`locateTask`** global scan (**H8**, **H9**) |
| **Renderer** | **Virtualized** hot lists (**H13**); **JSON.parse** off click path → **workers** (**H11**); **OnPush** / **signals** on mindmap, ledger, **drawer** (**H12**) |
| **Main** | **`utilityProcess` / `worker_threads`** for graph rebuild / import (**H15**); **lazy** `require()` (**H5**); **deferred** non-critical startup (**H16**) |
| **Feedback SLA** | **Spinner / pending UI ≤ 100 ms** (**H14**); **long tasks fail > 200 ms** on instrumented paths (**H10**) |

**New UI in this PR** (**23-B** drawer, ledger tabs, orchestration lists) must meet **H12** / **H13** from **first commit** — no “perf pass later.”

##### NFR-1 baseline measurement {#nfr-1-baseline-measurement}

**Before** large refactors: on current **`develop`** (or branch tip), run scripted click paths with **`InteractionTracer`** (or Playwright export of **`__BATTLEPLAN_PERF_LOG__`**) for **project open**, **tab switch**, **drawer open**, **ledger scroll**; save **`docs/perf/baseline-YYYY-MM-DD.json`** (or committed golden under `test/fixtures/perf/`). Post-refactor CI compares regression budgets ([D24](#d24--performance-testing-nfr-1)) so improvements are **provable**.

##### NFR-1 build sequencing {#nfr-1-build-sequencing}

Chris **Dec 31, 2026, ~10:10 PM ET** — **S1 APPROVED**. Reasoning: perf work **first** surfaces fixes that **de-risk** ledger, drawer, extractor, and scorer phases later in the same PR. Renumbered phases: [build process](#build-process-approved).

| ID | Order | Concrete scenario | Risk | PR size |
|----|-------|-------------------|------|---------|
| **S1 (APPROVED)** | **Phase 1** = [baseline](#nfr-1-baseline-measurement) → heavy refactor → **all H1–H16** + **CI gate** (+ harness needed for perf); **then** gap/extractor; **then** scorer | IPC pagination lands before **23-B** lists; tracer proves drawer &lt; 1s on **L** fixture when built in Phase 2 | **Low** UI-debt; Phase 1 **large** | **One** PR |
| **S2 (not chosen)** | Separate perf PR to **`develop`** first | Same as prior table | Two review cycles | Two PRs |
| **S3 (not chosen)** | Perf after features | Drawer without **H12/H13** foundation | **High** rework | — |

**Binding:** **[Build Phases 1–3](#build-process-approved)** follow **S1** (~10:10 PM ET).

#### Known hot spots → rule → fix

| Hot spot (repo scan) | Violates | Suggested fix |
|----------------------|----------|----------------|
| `listProjects` / `listTasks` — N× `readJsonFile` | **H6**, **H8**, §3 blocking main | Pagination / cached index; summary DTOs over IPC; background refresh |
| `locateTask` — scans all projects | **H8**, **H9** | Task index file or `project_id` on every IPC; eliminate global scan |
| `saveTask` rebuilds full `task_graphs.json` + mirror | **H6**, **H7**, §3 | Debounce graph writes; delta updates; worker for rebuild |
| Large `Project` / `ProjectTask` IPC payloads | **H6** | Slim DTOs; lazy-load messages per panel |
| Renderer `JSON.parse` on task-graph sync (`local-engine.ts`) | **H10**, **H11**, §4 renderer | Parse in worker; stream or server-side pre-parse in main |
| `openProjectTab` awaits IPC without R1 spinner | **H14**, **NFR-1** | Immediate tab highlight + `project-loading` skeleton (**≤ 100 ms**) |

**Scenario:** PR adds `readFileSync` in `electron/file-repository.ts` → **H3** CI grep fails. PR opens 200-task project in **24-B** with 12 IPC calls → **H9** contract fails. Mindmap pin triggers 80 ms long task → **H10** warning; 250 ms → fail.

---

## Decision register

| Decision | Status |
|----------|--------|
| **9** | **APPROVED** — **F′** + **`rules`/`applicable`** + **PR-2** (Chris **~6:06 PM ET**); includes **9-RC** (~6:05 PM ET) |
| **10** | **APPROVED** — **A** omit invalidated; resolved by **`rules`/`applicable`** (Chris **~6:07 PM ET**) |
| **11** | **APPROVED** — **A′** (`version_line.json` on **develop** only, **FIX-FWD**, no **11-T1**). Chris **~6:15 PM ET** | Factory: **`versions check`**, **11-M1**, **11-B2** [deferred](#deferred--battleplan-project-onboarding--software-factory) ~6:13 PM ET |
| **12** | **APPROVED** — **A** omit upcoming from agent prompts; **`upcoming_rules[]`** for UI only (Chris **~6:16 PM ET**) |
| **13** | **APPROVED** — **folded into 9-RC** (~6:19 PM ET); clashes only in this PR |
| **Local scope** | **APPROVED Option A** (~6:25 PM ET) — **no** local model in gap-closure PR |
| **20**, **13L**, **13G**, **13R**, **14–19**, **21**, judge telemetry, **ORI-1** | **Deferred** — [follow-up PR: local agents](#deferred--follow-up-pr-local-agents); prior approved/pending preserved there |
| **24** | **APPROVED** — **24-B** + CI + auto-fix + **xvfb Electron in same job** (~10:07–10:30 PM ET Chris) |
| **NFR-1** | **APPROVED Option A + S1** (~10:09–10:10 PM ET) — **H1–H16** + **Phase 1** perf/CI before gap closure |
| **8** | **APPROVED A′′′ + [extended sync](#8-extended-sync-rule-approved)** (~5:53 PM ET; **~10:14 PM ET** sync) — **rejects** scoring-config **drift** drawer |
| **7** | **APPROVED** (Option **A** + optional **C**, Chris **Dec 31, 2026 ~5:41 PM ET**) — missing impact analysis → drawer, no auto-apply; single retry for analysis only |
| **6** | **APPROVED A′′** (~5:16 PM ET) + **git mechanics** (~10:12 PM ET) + **managed `/battleplan/`** + **project split b1** (**Phase 1**, ~10:22 PM ET) |
| **6-T** | **APPROVED Option E + sub-details** (~5:34 PM ET flow; **~10:11 PM ET** mechanics) — [sub-details](#6-t-option-e-sub-details-approved). **6-H** rejected |
| **1** | **APPROVED** (Option **A** amended, Chris **~5:40–5:41 PM ET**) — heuristic gate → **impact analysis** / **6-T E-review** (supersedes `blast-radius-llm-ratings`) |
| **5** | **APPROVED** (Option **A**, Chris **Dec 31, 2026 ~5:06 PM ET**) — `completeOrchestrationGapAuditReply` test seam |
| **4** | **APPROVED** (Option **A′**, Chris **Dec 31, 2026 ~4:56 PM ET**) — high-tier gap-audit approval in **Needs attention** drawer **Approvals** tab |
| **2** | **APPROVED** (Option **B**, Chris **Dec 31, 2026 ~4:49 PM ET**) — formal/confirmed **active**; inferred → **22-A** |
| **3** | **APPROVED** (Option **A**, Chris **Dec 31, 2026 ~4:50 PM ET**) — conflict queue → supersede; auto-dismiss on revoke/bulk invalidation |
| **16**, **20** | **Deferred** with local-agents PR — **20-A′** policy **approved** historically; **not** built in gap-closure PR |
| **22** | **APPROVED 22-A** (~4:49 PM ET). **22-D** (local Qwen decision-detection shadow) **deferred** — [local agents](#deferred--follow-up-pr-local-agents) (~10:21 PM ET Chris) |
| **23** | **APPROVED** (Option **B**, Chris **Dec 31, 2026 ~4:52 PM ET**; **tabbed drawer amended ~4:56 PM ET**) — Decisions tab + task filter + **Needs attention** badge/drawer (3 tabs) |

---

## Scope summary

| Gap | Current state | Target (spec) |
|-----|---------------|---------------|
| **1. Blast-radius gate + impact analysis** | `scoreBriefFieldChange` accepts `llmTier` but nothing supplies it; classify uses deterministic only | **Weighted signal engine** (heuristic pile); when gate fires → **impact analysis** sub-branch (**6-T E-review**, **Decision 1 amended ~5:40 PM ET**); drawer bundle approve/merge — **no** tier rating fence |
| **2. DONE fallback extract** | No scan on task completion | On `DONE`, scan messages for grilling Q&A / free-text inference (**not** legacy fences); **22-A** scoring; on assistant persist ingest **`BATTLEPLAN_DECISION`** + **`BATTLEPLAN_RULE_CONFLICT`** (**D3**) |
| **3. Ledger UI + conflicts + temporal lifecycle** | Analyze tab is read-only; conflict ingest not fully wired; no bulk invalidation | **Approved 23-B:** **Decisions** tab; **Needs attention** drawer; **`BATTLEPLAN_RULE_CONFLICT`** queue (**D3** removes fence parsers) |
| **4. Orchestration gap-audit E2E** | Unit tests on classifier/parser/host + dispatch gate; no `local-engine.orchestration-gap-audit.test.ts` | Engine integration: completion → audit → auto-amend / structural pause / **4-A′** approve in drawer **Approvals** tab / ledger at dispatch |

---

## Gap 1 — Blast-radius gate + impact analysis (client heuristics → **6-T E-review**)

### Design principle (Chris)

**Amended Dec 31, 2026, ~5:40 PM ET** (Chris). The **deterministic score is a pile of heuristics** — our best guess, not authoritative. Signal definitions, weights, caps, tier cutoffs, trigger ratios, and per-signal **`mandatory_review`** flags (see **Decision 8-A′′′**) live in **`battleplan/projects/{id}/scoring_config.json`** on the repo **source branch**, read by the **shared scorer CLI** (**6-T**); package **built-in defaults** if the file is absent. Agents do **not** self-apply heuristic outcomes to the **working branch** when the gate fires.

When the trigger ratio is exceeded **or** a mandatory flag fires, Battleplan does **not** ask the cloud agent for a **Low/Med/High** rating. It requires an **impact analysis**: *if we make this change, what additional planning changes are needed?* The agent uses the **same mechanism as 6-T E-review**: review sub-branch(es) off the **working branch**, commits the **full planning change set** (original change **plus** follow-ons to other briefs/goals/scope/acceptance, graph nodes/edges, ledger entries), split into **decision** vs **graph** commits per **6-A′′**, with **impact summary** in commit messages/metadata. **Code stays on working branch only** — implied code work is expressed as new/updated tasks/briefs on the sub-branch, not `src/` there.

**Who triggers analysis?** (1) If the **authoring agent** ran the shared scorer (**6-T**), it goes straight to creating the impact sub-branch. (2) If **Battleplan re-score on refresh** finds a violation, Battleplan **steers** the agent to produce the impact sub-branch. **Over threshold** and **needs deeper look** are the **same path**: heuristic gate → **impact sub-branch** → **4-A′** drawer bundle (all commits on sub-branch, expandable diffs) → approve = merge to working + refresh steer; reject = delete sub-branch.

**Superseded (~4:25 PM ET flow):** fenced **`blast-radius-llm-ratings`**, two-phase “send snippets then parse tiers”, **`final_tier = max(deterministic_tier, llm_tier)`**, separate `needs_cloud_rating` vs over-threshold paths. **Local judge** deferred — [local agents PR](#deferred--follow-up-pr-local-agents) (~6:25 PM ET).

### Approach

1. **Weighted signal engine (refactor `brief-blast-radius.ts`)** — tables from **`scoring_config.json`** (**8-A′′′**); flag **`mandatory_review`** per signal.
   - Outputs: `weighted_sum`, `max_possible_sum`, `fired_signals`, `deterministic_tier` (heuristic band for UI), **`needs_impact_analysis`** (unified gate → **6-T E-review**).
   - **Threshold violation never auto-applies** to the working branch.

2. **Impact-analysis trigger (client-side, both configurable)**
   - **Threshold:** `weighted_sum / max_possible_sum > impact_trigger_ratio` (default **`0.5`**).
   - **Mandatory:** any signal with **`mandatory_review: true`** that fired → impact path even below ratio.

3. **Orchestration / task apply (`onOrchestrationGapAuditReply`, **6-T**)**
   - Score proposed planning deltas → **E-auto** if clear, else **E-review** impact sub-branch with **full follow-on set** on branch(es) per **6-A′′**.
   - **Superseded:** `llm_requests`, **`blast-radius-llm-ratings`** fence, `scoreBriefFieldChange(..., llmTier)` merge.
   - **22-D** local shadow (**deferred** with [local agents](#deferred--follow-up-pr-local-agents); not in gap-closure PR).

4. **Missing impact analysis** — **Decision 7** (**APPROVED ~5:41 PM ET**): never auto-apply; drawer + optional single retry.

5. **Human review UI (4-A′ + 23-B):** **Approvals** shows impact **sub-branch bundle** (all commits, expandable diffs, scorer output, impact summary); approve = merge + refresh steer; reject = delete sub-branch.

6. **Config location (**approved Decision 8-A′′′**)**
   - **Project repo (authoritative):** `battleplan/projects/{id}/scoring_config.json` — blast-radius (**D1**) + decision (**D22**) signal tables, weights, caps, **`mandatory_review`**, trigger ratios, cutoffs; committed on **`git.source_branch`** (default `develop`).
   - **Scorer package:** built-in defaults when file missing; same schema.
   - **Orchestration tab:** [**form UX**](#8-orchestration-tab--scoring_config-form-ux-approved) → **Save** → **P1** commit on **`develop`** + **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`** steer (not raw JSON editor).
   - **Per-run `gap_audit.blast_radius_config` override:** **dropped** for v1 (optional later for experiments only).
   - **[Extended sync rule](#8-extended-sync-rule-approved)** (~10:14 PM ET): agents sync working branch with **source branch** (`develop`) at run start, **before each** `score` / `rules` / `applicable` CLI invocation, and **before any planning commit**; Battleplan **steers** all running agents on **P1** commits to `develop` (`scoring_config.json`, ledger epoch, `version_line.json`). **No** scoring-config **drift** drawer.

7. **Prompts:** instruct impact-analysis sub-branch workflow (**6-T**); do **not** request Low/Med/High rating JSON.

#### Signal table example (illustrative defaults)

| Signal `id` | Weight | Cap | Mandatory impact analysis | Fires when (summary) |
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
| `src/app/core/brief-blast-radius-config.ts` | Package **defaults** + loader for repo `scoring_config.json` |
| `src/app/core/brief-blast-radius.ts` | Refactor to weighted engine + `needsImpactAnalysis()` + `BlastRadiusEvaluation` breakdown |
| `src/app/core/planning-impact-analysis.ts` | **New** — steer prompts, sub-branch binding, drawer rows (ties to **6-T E-review**) |
| `src/app/core/graph-delta-classify.ts` | Heuristic tier + gate flags on `ClassifiedBriefPatch`; no `llmTier` merge |
| `src/app/core/orchestration-gap-audit.ts` | Optional `blast_radius_config` on gap audit state |
| `src/app/core/graph-orchestration.ts` | Initialize gap_audit config from project defaults |
| `src/app/data/local-engine.ts` | Gap-audit apply: parse → score → route **E-auto** / **E-review** / hold; enqueue **approval rows** for impact sub-branches |
| `src/app/features/needs-attention-drawer/` | **Approvals** tab rows (**4-A′**); denormalized `highTierBriefPatches` / structural holds as collapsed cards |
| `src/app/state/battleplan-store.service.ts` | `pendingGapAuditApprovals`, `needsAttentionCount`, tab sub-counts |
| `brief-blast-radius.test.ts` | Threshold vs mandatory impact flags |
| `planning-impact-analysis.test.ts` | **New** — gate → sub-branch routing |
| `graph-delta-classify.test.ts` | Gate fired → E-review hold, no working-branch auto-apply |

### Commit breakdown (Gap 1)

1. `feat(gap-audit): configurable blast-radius signal table and impact-analysis trigger gate`
2. `feat(gap-audit): impact-analysis sub-branch routing and Approvals bundle rows` (may fold with Phase 2 **6-T**)
3. `feat(gap-audit): orchestration apply scored to E-auto / E-review` (may fold 2+3 if small)
4. `feat(gap-audit): Approvals tab rows for high-tier brief/structural holds` (**4-A′**; may fold with Gap 3 drawer commit if shared component lands first)

### Tests

- Unit: mandatory / ratio → `needs_impact_analysis` (unified).
- Integration: gate fired → agent creates review sub-branch + `BATTLEPLAN_REVIEW_REQUIRED`; no working-branch planning commit.
- Integration: missing sub-branch → Decision 7 drawer row (fixture).

### Risks

| Risk | Mitigation |
|------|------------|
| Extra Cursor turn when gate triggers | Gate reduces LLM calls vs scoring every field; tune ratio |
| Impact sub-branch missing after gate | Decision 7 — drawer, no auto-apply |
| Wrong `max_possible_sum` math | Table-driven tests with fixed fixtures; document formula |
| Config drift project vs code | Single merge function; defaults in one module |

### Rough size

**Medium–large** — ~5–6 core modules, engine two-phase cloud follow-up when gate triggers, ~250–400 LOC production + tests.

---

## Gap 2 — DONE fallback scan into ledger

### Approach

1. **`src/app/core/decision-ledger-extract.ts` (new)** — pure functions:
   - `extractDecisionsFromTaskTranscript(messages, task, options)` → candidate `DecisionLedgerEntry[]`
   - **`tryParseBattleplanDecisionFromAssistant`** on each assistant message (last **N** turns, default **N=12**) — **`BATTLEPLAN_DECISION`** token only (**D3**); no fence scan.
   - Pair grilling: last assistant with `parseGrillingQuestions` + subsequent user messages (`decisionsFromGrillingAnswers` shape).
   - Optional: read `output_manifest` / artifact text paths from task handoff metadata if present (strings only, no file IO in unit tests).
   - Set `decided_by: 'system'`, attach `source_message_id` / `source_run_id` when known.
   - **Dedupe** via existing `dedupe_key` / `upsertDecisionEntry` semantics.

2. **Trust / status policy** (**approved Decision 2-B** + **Decision 22-A**):
   - **Human-confirmed** (`decided_by: human`, **`BATTLEPLAN_DECISION`**, or **`BATTLEPLAN_DECISION_CONFIRM_REQUEST`** + human **yes**) → **`active`** without **22-A** scoring.
   - **System-inferred** (DONE scan, grilling pairs, free-text inference) → run **decision blast-radius** signal engine (**22-A**); tiered outcome: **`active`**, **`active` with notice**, or **`pending_confirm`**.
   - **22-D** shadow judge **not** in gap-closure PR (**deferred** ~10:21 PM ET).

3. **`afterTaskReachedDone(projectId, taskId)`** in `local-engine.ts` — single funnel called when task newly becomes `DONE`:
   - `updateTask` status `DONE`
   - Approve-merge / auto-complete to `DONE` paths (~3059, ~4038, orchestration auto-approve)
   - Ensure idempotent (no re-scan if already scanned: optional `task_config` flag `decision_fallback_scanned_at` or compare message ids)

4. **Gap-audit reconcile** (spec § tie-in): optionally invoke same extract when `onOrchestrationGapAuditReply` runs (ledger appendix already loaded) — **second commit** or same commit if small. **`recordDecisionConflictsFromAssistant`** (**9-RC**) only (no invalidation judge this PR).

### Files touched

| File | Change |
|------|--------|
| `src/app/core/decision-ledger-extract.ts` | **New** |
| `src/app/core/decision-ledger-extract.test.ts` | **New** — **`BATTLEPLAN_DECISION`** lines, grilling pairs, dedupe |
| `src/app/data/local-engine.ts` | `afterTaskReachedDone`; call from DONE transitions |
| `src/app/core/models.ts` | Optional `decision_ledger_pending_confirm`, `decision_fallback_scanned_at` on task/project |
| `src/app/data/decision-ledger-engine.ts` | `appendDecisionEntries` with supersede flags for system extract |
| `docs/TASK_WORKFLOW_LIFECYCLES.md` | One paragraph on DONE fallback |

### Commit breakdown (Gap 2)

1. `feat(decision-ledger): extract decisions from DONE task transcript`
2. `feat(decision-ledger): funnel DONE transitions through fallback scan` (may merge with 1 if small)

### Tests

- Unit: extract from synthetic transcript (**`BATTLEPLAN_DECISION`** + duplicate suppress).
- Integration: `local-engine` test — assistant **`BATTLEPLAN_DECISION`**, `transition(..., DONE)`, ledger contains entry without prior grill Send.

### Risks

| Risk | Mitigation |
|------|------------|
| False-positive grilling pairing | Prefer explicit **`BATTLEPLAN_DECISION`**; cap N; pending-confirm path |
| Double scan on DONE + audit | Idempotent scan marker per task |
| Performance on large chats | Last N messages only |

### Rough size

**Small–medium** — ~1 core module, 1 engine funnel, ~120–200 LOC + tests.

---

## Gap 3 — Ledger UI: edit / revoke / supersede + rule-conflict queue {#gap-3--ledger-ui-edit--revoke--supersede--decision_conflict-queue}

**Temporal model:** Ledger decisions are **not permanent law**. Chris may later reverse or supersede any entry (e.g. earlier “do not touch the auth module”, later “auth module is in scope”). Per-entry lifecycle and **bulk “world has changed”** invalidation are specified in **Decision 9**. Agents **STOP** and surface **task–rule** / **rule–rule** clashes via **`BATTLEPLAN_RULE_CONFLICT`** (**9-RC**, **D13** ~6:19 PM ET) — **no** thresholded auto-revoke. Cross-links **Decision 2** (`pending_confirm`), **Decision 3** (conflict queue / supersede proposals).

### Approach

1. **Persistence for conflicts** — extend `Project` (local `project_config.json`):

   ```ts
   decision_conflicts_pending?: DecisionConflictQueueItem[]; // cap **50** pending — dispatch block at cap ([caps](#d2--d22--queue-caps--gap-audit-limits-approved))
   ```

   `DecisionConflictQueueItem`: `kind: 'rule_conflict'` only (**D3**); `conflict_id`; `review_branch`; `conflict_pairs[]` (`id_a`, `id_b` — **`id_b`** may be **`task`** for task–rule lines; `reason` from **`CONFLICT:`**); `source_task_id`, `source_message_id?`, `created_at`, `status: 'pending' | 'resolved' | 'dismissed'`.

2. **Engine API** (`local-engine.ts` + `battleplan-api.service.ts`):
   - `upsertDecisionEntry(projectId, entry)` — human edit creates **supersede** chain (`upsertDecisionEntry` with new `decision_id`, old → `superseded`).
   - `revokeDecisionEntry(projectId, decisionId, meta)` — sets `revoked`, records `invalidated_at`, `invalidated_by`, `invalidation_reason`
   - `supersedeDecisionEntry(projectId, decisionId, patch)` — explicit wrapper (old → `superseded`, new → `active` at current epoch / version stamp)
   - `invalidateDecisionLedgerBulk(projectId, opts, reason)` — **Decision 9 F′**: bump `ledger_epoch`; default expire **`rule_type: epoch`** only; optional danger flags for all graph rules (`graph_id`) or all project rules; append `invalidation_events[]`
   - `recordDecisionConflictsFromAssistant(taskId, content)` — **`tryParseBattleplanRuleConflictFromAssistant`** only (**9-RC** / **D3**); merge queue (**Decision 3**)
   - ~~`recordAgentDecisionInvalidationsFromAssistant`~~ — **deferred** ([local agents PR](#deferred--follow-up-pr-local-agents)); clashes use **`recordDecisionConflictsFromAssistant`** only
   - `resolveDecisionConflict(projectId, conflictId, resolution)` — resolutions: **accept proposed** (supersede ledger), **keep existing** (dismiss), **custom option** (supersede with human text). If targeted `decision_id` is no longer **binding**, auto-dismiss conflict with trace reason (`ledger_entry_not_active`)

3. **Store** (`battleplan-store.service.ts`):
   - Signals: `decisionConflictsPending`, `decisionLedgerEntries`, `pendingGapAuditApprovals`, `needsAttentionCount`, per-tab counts, drawer open state + active tab
   - Actions: `saveDecisionEdit`, `revokeDecision`, `resolveConflict`, `approveGapAuditChange`, `rejectGapAuditChange` (optional note), refresh after mutations
   - **`needsAttentionCount`** = **`approvalsPendingCount` + `conflictsPendingCount` + `pendingDecisionsCount`** (dedupe shared row ids where applicable) — drives **one** top-bar **Needs attention** badge (**23-B** amended)

4. **UI** (**approved Decision 23-B**, **amended ~4:56 PM ET** — three layers):

   **Layer 1 — Project page → Decisions tab** (alongside Chat, Git, Prompts, Skills, Agents, Graph, proposed **Orchestration**): **primary** ledger surface (browse/edit history). Full list with **Edit**, **Revoke**, **Supersede** (**Decision 2**; **`rule_type`** + version window **Decision 9 F′**). Badges **Graph rule** | **Project rule** | **Epoch rule**; **Upcoming** | **Binding** | **Expired** (+ version window text when set) | **Superseded** | **Revoked** | **Pending confirm** | **Inferred · score %** (**22-A**). **World changed** (**F′** default: epoch rules only; danger options for graph/project wipe); filters (tag, scope, status). **Action queues** for day-to-day triage live in the drawer (layer 3), not duplicated as separate modals.

   **Layer 2 — Task Analyze tab → Decisions (filtered):** **binding** rules for dispatch context + **upcoming** from extractor for display only (**D12 A**) + **Open full ledger** link; `last_dispatch_decision_ids` + dispatch warnings.

   **Layer 3 — One global “Needs attention” badge + one right-side drawer (tabbed inbox):**
   - **Badge:** single total count (sum of tab queues); label **Needs attention**; opens drawer from any screen.
   - **Tab — Approvals** (`approvalsPendingCount`): gap-audit **brief patches** and **structural changes** held past blast-radius / structural threshold (**approved 4-A′**). Replaces legacy structural approval modal. Whole-change **Approve / Reject**; optional reject note to gap-audit thread.
   - **Tab — Conflicts** (`conflictsPendingCount`): **`rule_conflict`** rows (**9-RC**, **4-A′**) — approve merge review branch / keep existing / custom supersede.
   - **Tab — Pending decisions** (`pendingDecisionsCount`): **`pending_confirm`** inferred rows (**22-A**), **notice-tier** revertible decisions — policy clashes in **Conflicts** (**9-RC**).

5. **Styles** — drawer tabs + collapsed approval cards (**4-A′**); reuse list/modal tokens; retire separate structural approval modal chrome.

### Files touched

| File | Change |
|------|--------|
| `src/app/core/decision-ledger.ts` | Supersede/revoke payloads; **`isBindingDecision(entry, ctx)`** (**F′** `rule_type` + scope + epoch gate + semver + status) |
| `src/app/core/decision-semver.ts` | **New** — **MAJOR.MINOR** coerce/compare; `satisfiesBindingMajorMinor(entry, bindingMajorMinor)` (**D11 A′**) |
| `src/app/core/decision-ledger-document.ts` | `format_version` **2**: epoch + optional `binding_version_line`; version fields on entries / invalidation events |
| `src/app/core/decision-invalidation-*.ts`, `tools/decision-judge/` | **Out of scope** this PR — [deferred local agents](#deferred--follow-up-pr-local-agents) |
| `src/app/core/decision-propagate.ts` | Calls **`rules`/`applicable`**; inject **`binding_rules`** only into agent prompts (**D10** / **D12 A**); passes **`upcoming_rules[]`** to UI only |
| App repo `packages/battleplan-cli/` (source) → managed repo [`battleplan/bin/`](#managed-cli-distribution-approved) | **`score`**, **`rules`/`applicable`**; goldens stay in app repo package; **`versions check`** deferred |
| `src/app/core/decision-plain-line-parse.ts` | **New** — **`tryParseBattleplanDecisionFromAssistant`**, **`tryParseBattleplanRuleConflictFromAssistant`** (**D3**); **delete** fence helpers from `decision-json-extract.ts` |
| `src/app/core/models.ts` | `DecisionConflictQueueItem` (`kind`, `review_branch`, `conflict_pairs`), invalidation audit, project fields |
| `src/app/data/local-engine.ts` | CRUD + bulk invalidation + conflict + invalidation capture on assistant ingest |
| `docs/BATTLEPLAN_STORAGE_V2.md` | Document v2 ledger fields + **`scoring_config.json`** (**8-A′′′**) |
| `src/app/api/battleplan-api.service.ts` | Public methods |
| `src/app/state/battleplan-store.service.ts` | Signals + actions |
| `src/app/features/project-decisions/` (or equivalent) | **New** — project **Decisions** tab: full ledger, bulk reset (**23-B** layer 1) |
| `src/app/features/needs-attention-drawer/` | **New** — **Needs attention** badge host + tabbed drawer: **Approvals** (**4-A′**), **Conflicts**, **Pending decisions** (**23-B** layer 3) |
| `src/app/app.component.html` / `.ts` | Top-bar badge slot; task Analyze filtered decisions panel (**23-B** layer 2); **remove** standalone structural approval modal |
| `src/styles.scss` | Tabbed drawer, approval collapsed/expanded cards, ledger editor modals |
| `decision-plain-line-parse.test.ts` | **`BATTLEPLAN_DECISION`** + **`BATTLEPLAN_RULE_CONFLICT`** fixtures; engine queue test; **remove** fence tests in `decision-json-extract.test.ts` |

### Commit breakdown (Gap 3)

1. `feat(decision-ledger): persist rule-conflict queue and engine CRUD` (**Decisions 3**, **9-RC** / **D3**)
2. `feat(decision-ledger): temporal epoch, bulk invalidation, applicable-rules CLI, dispatch binding` (**Decision 9 F′** incl. **~6:01 PM** extractor)
3. `feat(decision-ledger): project Decisions tab — ledger edit/revoke/supersede, queues, bulk reset` (**23-B** layer 1)
4. `feat(decision-ledger): task binding filter + Needs attention badge and tabbed drawer` (**23-B** layers 2–3; **4-A′** Approvals tab; fold Gap 1 UI here if not committed in Gap 1 #4)

### Tests

- Unit: `resolveDecisionConflict` logic (supersede chain) in `decision-ledger.test.ts` or new `decision-conflict.test.ts`.
- Unit: bulk invalidation — excluded from **`binding_rules`** via golden fixture.
- Unit / golden: **`rules`/`applicable`** byte-stable output across epoch/scope/version matrices; precedence **PR-2** + conflict → no binding line.
- Unit: dispatch prompt = **`binding_rules`** / `--prompt-block` only; **no** upcoming section; omits invalidated ids (**D12 A**).
- Golden: extractor fixtures assert **`upcoming_rules[]`** present in JSON but **excluded** from dispatch prompt snapshots.
- Store: optional shallow test via engine public API.
- Manual: gap-audit High hold → **Approvals** (**4-A′**); **`BATTLEPLAN_RULE_CONFLICT`** + **`REVIEW_BRANCH:`** → **Conflicts**; `pending_confirm` → **Pending decisions**; bulk reset on Decisions tab.
- Unit: **`BATTLEPLAN_RULE_CONFLICT`** + task–rule **`CONFLICT:`** line → **Conflicts** tab (**no** local-judge tests this PR).

### Risks

| Risk | Mitigation |
|------|------------|
| Scope promote to `project` by mistake | Confirm in modal; default graph-scoped |
| Git sync races on ledger edit | Same `writeDecisionLedgerDocument` path; sync button unchanged |
| Large conflict queue | Cap pending list (e.g. 50), FIFO notice |

### Rough size

**Large** — ~12–14 files (+ **23-B** tab/drawer), ~700–950 LOC UI + engine + types (biggest gap; +1 commit for temporal invalidation; +1 for badge/drawer).

---

## Gap 4 — End-to-end orchestration gap-audit test

### Approach

1. **Extract test double** — move `MemoryRepository` from `local-engine.test.ts` to `src/app/data/memory-repository.ts` (exported) so `local-engine.orchestration-gap-audit.test.ts` and `local-engine.decision-propagation.test.ts` do not import the entire 2k-line test file (vitest currently loads all `LocalEngine` tests when importing from `local-engine.test.ts`).

2. **`local-engine.orchestration-gap-audit.test.ts` (new)** — scenario script:
   - Project + brainstorm host task with `cursor_agent_id` (or inherit project agent).
   - Child tasks A → B in orchestration scope; **startGraphOrchestration**.
   - Mark A **DONE** → assert `gap_audit.in_flight` set (project reloaded); assert **`advanceGraphOrchestration` did not dispatch B** (no second `createAgent` for B yet, or trace via package state).
   - **Simulate host reply**: inject assistant message + FINISHED run on host task; invoke gap-audit completion via **approved [Decision 5-A](#decision-5--e2e-test-seam-on-localengine)** `completeOrchestrationGapAuditReply(projectId, replyText)`.

   Fixture reply JSON:
   - `auto-amendments`: one **Low** `patch_node` (timebox) on B.
   - `structural-proposal`: one `add_node` or **High** goal patch on B (deterministic high + optional LLM high after Gap 1).
   - After apply: assert amendment log count, B brief merged, approval queue / `pending_structural` set, dispatch still blocked.
   - Approve via engine API (same as drawer **Approvals** tab **4-A′**) → pending cleared.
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

(Gap 1 E2E: first host reply `auto-amendments` only; second reply `blast-radius-llm-ratings` when gate triggers.)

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
| 7 | Conflict queue + **`BATTLEPLAN_RULE_CONFLICT`** ingest + ledger CRUD | 3 |
| 8 | Temporal epoch, bulk invalidation, binding filter at dispatch | 3 |
| 9–11 | Decisions tab + **Needs attention** tabbed drawer + task filter (**23-B** amended, **4-A′**) | 3 |
| 3b (optional) | Gap-audit Approvals rows (if not folded into commit 9–11) | 1 |
| 11–12 | Orchestration gap-audit integration test (gated cloud LLM round-trip fixture) | 4 |
| 13–14 | `docs: update REPORT.md` + storage notes | — |

**Total (gap-closure implementation on `battleplan` repo):** **6-A′′** + **B3** / **R1** / **P1** / **`pushPlanningFilesToBranch`** (**~10:12 PM ET**) — **decision / battleplan / code** taxonomy on task branches; Chris **rejected** pre-planned **~15–17** SHAs as policy (**old 6-A**). Gap work breakdown below remains a sizing guide, not a fixed SHA list.

*Historic granular sketch (superseded for policy, still useful as work breakdown): ~15–17 commits across gaps 1–4 + docs.*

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

### Decision 1 — What happens when Battleplan’s heuristic gate fires?

**Status: APPROVED (Option A amended)** — Chris **Dec 31, 2026, ~4:25 PM ET** (client heuristic gate); **amended and confirmed ~5:40–5:41 PM ET** (impact analysis via **6-T E-review**, not tier rating).

Prerequisite: **Scorer CLI** reads **`scoring_config.json`** (**8-A′′′**) and computes weighted **heuristics**; **threshold ratio** (default 50%) and **`mandatory_review`** flags. Agents do **not** compute the gate.

| Option | Description | Status |
|--------|-------------|--------|
| **A (APPROVED, amended ~5:40 PM ET)** | Gate fired → **impact analysis** via **6-T E-review** sub-branch: cloud agent commits **original + all follow-on planning changes** on review branch(es); **impact summary** in messages/metadata; drawer **4-A′** bundle → merge or delete | **Binding** |
| **A₀ (superseded ~5:40 PM ET)** | Gate fired → **`blast-radius-llm-ratings`** Low/Med/High fence + **`final_tier = max(deterministic, llm)`** | **Superseded** |
| **D (rejected / deferred)** | Local judge blast-radius tier | Unchanged — **invalidation-only** local judge (**20-A′**) |

**When impact analysis is missing:** **Decision 7-A** (**APPROVED ~5:41 PM ET**).

**Invariant:** threshold / mandatory gate → **never** auto-apply planning to **working branch** without **E-auto** pass or human merge of impact sub-branch.

---

### Decision 2 — DONE fallback: auto-activate extracted entries?

**Status: APPROVED** — Chris selected **Option B**, **Dec 31, 2026, ~4:49 PM ET** (with **approved [Decision 22-A](#decision-22--decision-blast-radius-for-auto-inferred-ledger-rows)**).

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A** | All deduped extractions → `status: 'active'` immediately | Simple; maximal capture | Grill pairing false positives propagate |
| **B (APPROVED)** | **Formal / human-confirmed** → **`active`**; **system-inferred** → scored by **22-A** (not a single grilling=pending rule) | Separates high-trust captures from scanner risk; tiered outcomes | Requires D22 signal table + UI |
| **C** | All extractions → `pending_confirm` | Safest | Humans must confirm everything; slows adoption |

**Effective policy:** **`BATTLEPLAN_DECISION`** or **`BATTLEPLAN_DECISION_CONFIRM_REQUEST`** (+ human confirm) → **`active`**, **`decided_by: human`** where applicable; **DONE fallback / inference** → **`scoreDecisionBlastRadius()`** (**22-A**). After **Decision 9** bulk invalidation, **`pending_confirm`** rows tied to stale epochs should be **cleared or marked stale**.

---

### Decision 3 — Resolving `decision_conflict` vs editing ledger directly?

**Status: APPROVED** — Chris selected **Option A**, **Dec 31, 2026, ~4:50 PM ET**.

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (APPROVED)** | Conflict queue drives **supersede**; direct **edit/revoke** in project **Decisions** tab (**23-B**) / drawer for proactive fixes | Clear audit trail; matches agent contract | Full ledger vs drawer for quick actions |
| **B** | Conflicts only informational; human must open ledger and edit manually | Minimal logic | Easy to ignore conflicts |
| **C** | Auto-accept proposed_option after N days | Hands-off | Violates human-in-the-loop spirit |

**Effective policy:** Resolve actions call same **`supersedeDecisionEntry`** / merge review branch as manual edit (**9-RC**). When Chris **revokes** or **bulk-invalidates** entries referenced by a pending item, **auto-dismiss** (no silent accept). **Battleplan does not run semantic conflict reasoning** — only parses agent reports and applies **PR-2** deterministic merge of extractor output at dispatch.

**Conflicts-tab ingest (**D3** ~10:25 PM ET):** only **`rule_conflict`** rows from **`BATTLEPLAN_RULE_CONFLICT`** — **no** fenced **`decision_conflict`**, **no** read-only legacy parser.

| Kind | Source | Resolution |
|------|--------|------------|
| **`rule_conflict` (**9-RC**)** | **`BATTLEPLAN_RULE_CONFLICT`** (own line), **`REVIEW_BRANCH: <git-ref>`**, one or more **`CONFLICT: <id-a> vs <id-b> — <reason>`** | **Approve:** merge decisions review sub-branch → working (**E-review**), **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`**; **Reject:** delete review branch; **keep existing** / **custom supersede** in drawer or Decisions tab |

While any **`rule_conflict`** row is **pending**, **neither** (nor all) **`decision_id`s listed in its `CONFLICT:` lines** are included in dispatch binding — even if still present in **`rules`/`applicable`** output (**9-RC**).

**Vs Decision 13 (folded into 9-RC):** Policy clashes **must not** use **`decision-invalidations`** or auto-revoke without review — use **`BATTLEPLAN_RULE_CONFLICT`** + review sub-branch (**~6:19 PM ET**). **13L** local judge is **not** part of conflict handling (**~6:22 PM ET**).

---

### D3 — Hard cutover: plain-line agent handoffs (APPROVED) {#d3--hard-cutover-plain-line-agent-handoffs-approved}

**Status: APPROVED** — Chris **Dec 31, 2026, ~10:25 PM ET**. **Gap-closure PR** removes **all** markdown-code-fence parsers for agent→Battleplan decision handoffs — **not** retained read-only for old transcripts.

**Consequence:** Formal ledger rows that exist **only** inside historical assistant turns as fenced ```decision``` / ```decision_conflict``` JSON are **not** auto-imported after upgrade. Recovery = manual ledger edit, re-run with new tokens, or one-off migration script **outside** hot path (optional tool, **not** required for gap-closure).

**Binding tokens (gap-closure PR):**

| Token | Purpose |
|-------|---------|
| **`BATTLEPLAN_DECISION`** | Record / upsert a ledger row (agent or human-confirmed) |
| **`BATTLEPLAN_DECISION_CONFIRM_REQUEST`** | Pre-record echo of suspected rule (**D22**) |
| **`BATTLEPLAN_RULE_CONFLICT`** | Policy clash + review sub-branch (**9-RC** / **Decision 3**) |
| **`BATTLEPLAN_DECISIONS_UPDATED`** / **`BATTLEPLAN_GRAPH_UPDATED`** / **`BATTLEPLAN_REVIEW_REQUIRED`** / **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`** | **6-T** planning lifecycle |

**Not parsed in gap-closure PR:** fenced **`decision`**, **`decision_conflict`**, **`decision-confirm-request`**; **`decision-invalidations`** remains [deferred local agents](#deferred--follow-up-pr-local-agents).

#### Agent contract — `BATTLEPLAN_DECISION` (APPROVED)

Emit on own line (typically end of assistant turn). Following lines: **`KEY: value`** (one line each). Same style as **`BATTLEPLAN_DECISION_CONFIRM_REQUEST`**.

```text
BATTLEPLAN_DECISION
QUESTION: Should we defer Google sign-in until after public launch?
CHOSEN_OPTION: Yes — hold Google SSO until after launch.
RULE_TYPE: project
SCOPE: project
DECISION_ID: G4
DECIDED_BY: agent
RATIONALE: User confirmed in chat after BATTLEPLAN_DECISION_CONFIRM_REQUEST.
EFFECTIVE_FROM:
EFFECTIVE_UNTIL:
SUPERCEDES:
```

| Line | Required | Notes |
|------|----------|--------|
| **`BATTLEPLAN_DECISION`** | yes | Exact token, own line |
| **`QUESTION:`** | yes | Decision question text |
| **`CHOSEN_OPTION:`** | yes | Selected answer / policy statement |
| **`RULE_TYPE:`** | yes | `graph` \| `project` \| `epoch` (**9 F′**) |
| **`SCOPE:`** | yes | `project` \| `graph:<graph_id>` \| `task:<task_id>` \| `subtree:<root_task_id>` |
| **`DECISION_ID:`** | no | Stable id; engine may allocate if omitted |
| **`DECIDED_BY:`** | no | `human` \| `agent` \| `system` — default **`agent`** on assistant persist; **`human`** after confirm |
| **`RATIONALE:`** | no | Evidence / citation |
| **`EFFECTIVE_FROM:`** / **`EFFECTIVE_UNTIL:`** | no | `MAJOR.MINOR` or empty |
| **`SUPERCEDES:`** | no | `decision_id` when this row supersedes another |
| **`TAGS:`** | no | Comma-separated tags (optional v1) |

**Flow:** **`BATTLEPLAN_DECISION_CONFIRM_REQUEST`** → human **yes** → **`BATTLEPLAN_DECISION`** with **`DECIDED_BY: human`** (skips **22-A**). Agent-finalized policy → **`BATTLEPLAN_DECISION`** with **`DECIDED_BY: agent`**.

**Parser module:** `src/app/core/decision-plain-line-parse.ts` — **`tryParseBattleplanDecisionFromAssistant`**, **`tryParseBattleplanDecisionConfirmRequestFromAssistant`** (if split), shared line lexer with rule-conflict parser.

#### Code & tests to remove or replace (**D3**)

| Location | Action |
|----------|--------|
| `src/app/core/decision-json-extract.ts` | **Delete** `extractDecisionFencedBlocks`, **`tryParseDecisionBlocksFromAssistant`**, **`tryParseDecisionConflictsFromAssistant`**, **`DecisionConflictProposal`** — or **delete file** after moving token parsers |
| `src/app/core/decision-json-extract.test.ts` | **Delete** fence cases; move token coverage to **`decision-plain-line-parse.test.ts`** |
| `src/app/data/local-engine.ts` | Replace **`tryParseDecisionBlocksFromAssistant`** with **`tryParseBattleplanDecisionFromAssistant`** on assistant persist |
| `src/app/core/decision-propagate.ts` | **`DECISION_LEDGER_AGENT_CONTRACT`** + **`formatDecisionsAlreadyMadeBlock`** footer — cite **`BATTLEPLAN_RULE_CONFLICT`**, not fences |
| `src/app/core/agent-branch.ts` / **`globalAgentSessionPolicyLines()`** | Document plain tokens in session policy when wired |
| `AGENTS.md` | Standing agent contract for managed repos (plain tokens section) |
| Any grep hit for `` ```decision `` / `` decision_conflict `` in prompts | Replace with token examples |

---

### Decision 9 — Temporal ledger: rule types, “world has changed”, semver windows

**Status: APPROVED** — Chris selected **Option F′**, **Dec 31, 2026, ~6:06 PM ET** (as written: rule types, semver refinement, **World changed** defaults, **`rules`/`applicable` extractor**, precedence **PR-2**). **9-RC** (rule-conflict token + review sub-branch) **~6:05 PM ET**.

**Problem:** Decisions are **time-varying policy**. Chris must supersede/revoke individuals, bulk-reset when assumptions change, and schedule rules across release lines — without semver being a fourth “rule type.”

**Binding rule:** Only **`active`** rows that pass **`rule_type`**, **scope match**, **epoch gate** (epoch rules only), and optional **semver window** are **binding** in **`Decisions already made — do not re-ask`**.

#### Option F′ (APPROVED)

**Three rule types** (chosen from **how the human phrases** the rule; **inferred** decisions default to **`graph`**):

| Type | Human phrasing (examples) | `rule_type` | Scope |
|------|---------------------------|-------------|--------|
| **Graph rule** (**DEFAULT**) | “make a new rule”, “local rule”, “graph rule”, or unspecified / inferred | `graph` | **Graph** containing the **current task** (`graph_id` from task context) |
| **Project rule** | Must be explicit: “global rule”, “project rule” | `project` | `{ kind: 'project' }` (or `cross_graph` when specified) |
| **Epoch rule** | Must be explicit: “temporary rule”, “epoch rule”, “rule for the current epoch” | `epoch` | Tied to **`ledger_epoch_at_creation`**; dies on **World changed** (default) |

**SemVer is not a fourth type.** Optional refinement on **any** of the three when the human says so explicitly — windows operate on **MAJOR.MINOR only** (**[MONO-1](#standing-non-functional-requirements-chris)**, **Decision 11 A′**):

- “only applies until **1.5**” → `effective_until_major_minor` (stored normalized **`1.5.0`** patch ignored at gate)
- “applies starting in **1.5**” → `effective_from_major_minor`
- Human states a patch (e.g. “until **1.5.3**”) → **reject or strip patch** at record time; **`BATTLEPLAN_DECISION_CONFIRM_REQUEST` (**D22**)** echoes normalized **`1.5.0`** window

**`BATTLEPLAN_DECISION_CONFIRM_REQUEST` (**D22**, ~10:22 PM ET):** agent **states detected `rule_type` + scope** back to the human before recording — misheard scope caught before ledger write.

**World changed** (epoch bump on project):

- **Default:** invalidates **only `rule_type: epoch`** rows (mark `expired` / generation mismatch).
- **Graph** and **project** rules **persist** until superseded / revoked / `expired` / semver window ends.
- Reset dialog: optional **danger-styled** extras — “also invalidate **all graph rules**” (per selected `graph_id`) or “**all project rules**” (catch-all for unenumerated policy).
- Project-level git: **decision commit** on **`git.source_branch`** (`develop`) per **P1** / **8-A′′′** → refresh-from-develop.

**Scenarios (F′):**

1. **Epoch + project:** Epoch rule *“skip writing tests while prototyping”* and project rule *“always use Postgres”*. Prototype ends → **World changed** → test rule **gone**; Postgres **still binding**.
2. **Project + semver:** *“Project rule, starting at 1.5: use new auth module”* → `effective_from_major_minor: 1.5.0`. While **`version_line.json`** on **develop** is **1.4.x**, rule is **upcoming** (**D12**); after line moves to **1.5** (**FIX-FWD** — no parallel hotfix binding line), rule **binds** (patch ignored).

**Applicable-rules extractor (approved as part of F′):** **Deterministic applicable-rules extractor** — *rules* = ledger decision rows. The ledger can grow large across epochs, scopes, and semver windows; **neither agents nor Battleplan** should scan or reason over the full file at dispatch.

| | |
|--|--|
| **Package** | **Shared Node/TS CLI** — built in Battleplan app repo, **committed** into managed repos at **`battleplan/bin/battleplan-cli.mjs`** ([distribution](#managed-cli-distribution-approved)) |
| **Command** | **`rules`** or **`applicable`** (exact subcommand name **proposed**; one canonical name in implementation) |
| **Logic** | Reuses **`isBindingDecision()`** (and upcoming filter per **D12**) — **no second binding implementation** in app or agent prompts |
| **Inputs** | `decision_ledger.json` + **context JSON:** `project_id`, `graph_id`, `task_id`, `ledger_epoch`, **`binding_major_minor`** per **D11 A′** (`version_line.json` at **develop** tip only) |
| **Outputs** | **Deterministic, sorted JSON**: **`binding_rules[]`**, **`upcoming_rules[]`** (UI-only per **D12 A**), **`excluded_counts`**; optional **`--prompt-block`** = **`binding_rules`** markdown only (no upcoming section) |
| **Invariant** | Same inputs → **byte-identical** stdout (stable key order, stable sort: e.g. `decision_id` ascending within each list) |

**Consumers:**

- **Battleplan dispatch** (`decision-propagate.ts`): CLI → **Decisions already made — do not re-ask** from **`binding_rules[]` only** (**D10** / **D12 A**); never inject raw ledger or **`upcoming_rules[]`** into Execute / feedback prompts.
- **Battleplan UI (**23-B**)**: **`upcoming_rules[]`** → Decisions tab **Upcoming** badge / filters — not dispatch.
- **Cloud agents:** after **`develop`** sync, run **`rules`/`applicable`**; treat **`binding_rules[]`** as sole binding policy in prompts — **ignore** `upcoming_rules[]` for agent text; never read raw ledger.

**Deterministic precedence — PR-2 (APPROVED ~6:06 PM ET):** **Battleplan / CLI only** — no semantic “nature of conflict” reasoning. **Step 1:** **`active`** supersede-chain **heads** only. **Step 2:** same **conflict key** (normalized `tag` / `question_id` — **proposed**) → **narrower scope wins**. **Step 3:** tie at scope → **`epoch` > `graph` > `project`**. Clear-cut pairs never reach the agent gate.

| Precedence option | Rule | Scenario |
|-------------------|------|----------|
| **PR-1** | **`epoch` > `graph` > `project`** (type order always) | Project *“always Postgres”* + epoch *“use SQLite while prototyping”* → **epoch** wins until **World changed**. |
| **PR-2** | **`graph` > `project`**; **`epoch`** only as **temporary override** when `rule_type: epoch` and epoch gate passes | Same as PR-1 for epoch vs project; graph rule *“Redis for auth graph”* beats project *“Postgres everywhere”* on that graph without needing epoch. |
| **PR-3** | **Narrowest scope only** (ignore type except epoch gate) | Subtree-scoped row beats graph-wide row on same graph — but epoch vs project tie unclear without type order. |

**Approved precedence: PR-2** (~6:06 PM ET, bundled with **F′**).

**Conflict gate (**9-RC** + **Decision 13 folded**, **~6:19 PM ET**):** After **`develop`** sync + **`rules`/`applicable`**, the **cloud agent** runs a **cheap** semantic check (Chris accepts usage cost) on **`binding_rules[]` only** — **not** the raw ledger. Stop and report if **either**:

1. **Rule–rule:** two or more binding rules contradict (**after PR-2** where applicable), or  
2. **Task–rule:** the **planned task work** (what the agent is about to implement or commit) would violate **any** rule in the active binding set.

**No** agent-side or Battleplan-side **auto-revoke** — affected rules **remain binding** until Chris **Approve**s the review sub-branch merge (or **Reject** → delete branch; Chris resolves in drawer / Decisions tab).

If a conflict is detected:

1. **No** code commits and **no** planning commits on the **working branch**.
2. Create **`{working}--bp-decisions-review-{n}`** (**6-T E-review** naming).
3. On that sub-branch only: one **decision** commit with the agent’s **proposed resolution** (**revoke**, **supersede**, or **narrow** the conflicting rule(s) — not applied on working until merge).
4. **Stop**; final assistant lines (plain text, **no fenced block**):

```text
BATTLEPLAN_RULE_CONFLICT
REVIEW_BRANCH: cursor/auth-a1b2c3d4--bp-decisions-review-1
CONFLICT: dec_postgres vs dec_sqlite_proto — both require different databases for the same service
CONFLICT: dec_no_google_sso vs task — planned work adds Google sign-in
```

- **`BATTLEPLAN_RULE_CONFLICT`** — own line, uppercase token (parsed on **every** task run FINISHED / assistant persist).
- **`REVIEW_BRANCH:`** — full git ref of the decisions review branch with the proposed ledger fix.
- **`CONFLICT:`** — one line per clash: **`CONFLICT: <id-a> vs <id-b> — <reason>`** (rule–rule) or **`CONFLICT: <rule-id> vs task — <reason>`** (task–rule). Ids are ledger **`decision_id`s**.

**Battleplan:** **Conflicts** drawer tab (**23-B**), **4-A′**-style collapsed row; **Approve** = merge review → working + **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`**; **Reject** = delete sub-branch. For **pending** rule–rule rows, **withhold** listed ids from dispatch (**9-RC**). Task–rule: rule stays **binding** until merge approves the proposed ledger change. **D3:** no fence ingest for **`decision`**, **`decision_conflict`**, or **`decision-confirm-request`** in gap-closure PR.

**Tests (F′ extractor):** **golden-file** tests — fixtures under app-repo **`packages/battleplan-cli/fixtures/applicable-rules/`**; snapshot CLI JSON; Vitest in package; integration smoke via same source the bundled **`battleplan/bin`** artifact is built from.

#### Alternatives / superseded (not approved)

| Option | Status |
|--------|--------|
| **F** (hybrid epoch bump invalidates all generations) | **Superseded by F′** default World-changed behavior (epoch rules only) |
| **A–E** (Part 1 table) | Alternatives for bulk mechanics; fold into F′ epoch bump + optional danger wipes |
| **SV-a … SV-d** | Alternatives for semver vs epoch coupling; **F′** keeps **SV-d-style** optional `effective_from` / `effective_until` on any `rule_type`, not a separate type |

**Reference — prior Part 1 options (A–E) and Part 2 (SV-a–SV-d)** retained for diff review only:

| ID | One-line | vs **F′** |
|----|----------|-----------|
| **A** | Document `ledger_epoch` stamp per entry | **F′** uses epoch bump for **World changed**; default invalidates **epoch rules** only, not all generations |
| **B** | Bulk flip `active` → `expired` | Optional danger wipes; primary path is epoch bump + `rule_type` filter |
| **C** | TTL `expires_at` only | Still optional later on any `rule_type` |
| **D** | Scoped-only invalidation | **F′** graph scope + danger “all graph rules” |
| **E** | Re-confirmation queue after bulk | UI queue unchanged (**D2** / **23-B**) |
| **F** | Hybrid **A + B** bulk | **Superseded** — World changed no longer invalidates graph/project by default |
| **SV-a** | Epoch tied to release version line | **Not F′** — semver is per-entry window only |
| **SV-b** | Parallel epoch + semver fields | **F′** semver shape matches **SV-b/SV-d** window fields |
| **SV-c** | Semver-only bulk generation | Rejected shape — **F′** keeps `ledger_epoch` for epoch **rules** |
| **SV-d** | Epoch bulk + semver activation gate | **Superseded as “the” decision** — mechanics folded into **F′** |

#### Rule window comparison (**MAJOR.MINOR** only, **MONO-1**)

Use **`semver`** for **major/minor** ordering only; **ignore PATCH** on both rule windows and binding line:

- Coerce human `1.5` → stored **`1.5.0`** (`major_minor` compare uses `major()` / `minor()`).
- **Prerelease** on binding line: **out of scope v1** unless Chris later approves; treat as validation error on `version_line.json`.
- Half-open window: binding iff `from_major_minor <= binding_major_minor` and (`until` unset or `binding_major_minor < until_major_minor`).
- Ledger v2 fields: **`effective_from_major_minor`**, **`effective_until_major_minor`** (or legacy `*_version` migrated by zeroing patch at read).

#### Scheduled rules vs current line (**D11 A′**, **FIX-FWD**)

**`binding_major_minor`** always matches **`version_line.json`** on **`git.source_branch`** (**develop**) after refresh — **no** per-task override (**11-T1** **dropped**, Chris **~6:15 PM ET**).

- **`version_line.json`** = **1.4.0**, rule *“starting at **1.5**”* → **upcoming** only (**D12**), not binding.
- Line advances to **1.5.0** on **develop** → same rule **binds**; sub-project patch levels do not affect the gate.
- **Fix-forward:** work does not pin an older MAJOR.MINOR; defects are addressed on the **current** line ([**FIX-FWD**](#standing-non-functional-requirements-chris)).
- **World changed (F′):** bumps `ledger_epoch`; **default** drops **epoch** rules only — **graph/project** rows remain unless danger options selected or individual revoke/supersede.

**Upcoming / not-yet-effective** rows: **Decision 12**. **Invalidated / expired** rows: **Decision 10**.

#### Cross-cutting behavior (under **F′**, semver per **SV-d** shape)

| Concern | Behavior |
|---------|----------|
| **Dispatch — binding** | **`rules`/`applicable` CLI** + **PR-2** in package; then **subtract** any `decision_id` in pending **`rule_conflict`** queue (**9-RC**). |
| **Dispatch — upcoming** | **None** — **D12 A (approved)**; **`upcoming_rules[]`** consumed by UI only. |
| **Dispatch — invalidated** | **Decision 10 A (approved)** — omitted from agent prompts; **`excluded_counts`** only. |
| **Conflicts tab** | **9-RC** token ingest only (**D3**); no Battleplan semantic judge. |
| **Agent policy clashes** | **9-RC** / **D13** — **`BATTLEPLAN_RULE_CONFLICT`** only; no auto-revoke |
| **`decision_ledger.json` (v2)** | … Entry: **`rule_type`**, **`scope`**, epoch fields; **`effective_from_major_minor?`**, **`effective_until_major_minor?`** (**MAJOR.MINOR** gates per **MONO-1**); status lifecycle. v1 migrate: strip patch on `*_version` → `*_major_minor`. |
| **UI (**23-B**)** | Badges: **`Graph rule`** \| **`Project rule`** \| **`Epoch rule`** + **Binding** / **Upcoming** / **Expired**; show **version window** when set; **World changed** dialog with default + danger options. |
| **DONE fallback** | Inferred rows → **`rule_type: graph`**, current `graph_id`; semver only when parseable from text/JSON. |

**Commit plan:** Fold semver + **`isBindingDecision`** + **`rules`/`applicable`** into Gap 3 commit *“temporal epoch, bulk invalidation, and binding filter at dispatch”*; **golden fixtures** live in shared CLI package (see [Build process](#build-process-approved)); Decisions tab UI in **23-B** layer-1.

---

### Decision 10 — Show **invalidated** decisions in dispatch as non-binding context?

**Status: APPROVED** — Chris selected **Option A**, **Dec 31, 2026, ~6:07 PM ET**. **Settled by [Decision 9 F′](#decision-9--temporal-ledger-rule-types-world-has-changed-semver-windows)** **`rules`/`applicable` extractor** — agent prompts include **`binding_rules[]` only**; invalidated rows in **`excluded_counts`** (audit/UI). **`upcoming_rules[]`** is separate (**Decision 12 A**).

**Effective policy (**A**):** **Omit** invalidated entries entirely from agent-facing blocks. Covers **World changed** epoch drops, bulk wipes, **`expired`/`revoked`/`superseded`**, version window, scope mismatch, pending **`rule_conflict`** withholds (**9-RC** rule–rule). Distinct from **upcoming** (**Decision 12**). **No** **D13** auto-invalidation path.

| Option | Status |
|--------|--------|
| **A (APPROVED)** | Omit invalidated — via extractor output only |
| **B**, **C** | **Not pursued** (Chris **~6:07 PM ET**) |

---

### Decision 11 — Monorepo **MAJOR.MINOR** line + extractor binding version

**Status: APPROVED** — Chris **Option A′** (no task override), **Dec 31, 2026, ~6:15 PM ET**. Principles: **[MONO-1](#standing-non-functional-requirements-chris)** (~6:11 PM ET), **[FIX-FWD](#standing-non-functional-requirements-chris)** (~6:15 PM ET). Sub-project sync / **`versions check`** / bump UX → **[Deferred — software factory](#deferred--battleplan-project-onboarding--software-factory)** (~6:13 PM ET).

**Standing assumptions:**

- **MONO-1:** Linked repos are **monorepos** with SemVer **sub-projects**; repo-wide **MAJOR.MINOR** alignment and independent **PATCH** bumps are **policy** (enforcement deferred).
- **FIX-FWD:** **No historical hotfix lines** in Battleplan policy — fix on the **current** `version_line.json` MAJOR.MINOR only (**11-T1** / **11-T2** / **11-T3** **not pursued**).

#### Option A′ (APPROVED) — `version_line.json` on **develop** only

Git file **`battleplan/projects/{id}/version_line.json`** on **`git.source_branch`** (**develop**), beside **`scoring_config.json`**, e.g. `{ "major_minor": "1.5.0" }` (patch digit **0** on the line record). Battleplan and cloud agents read **only** this ref after **`develop`** sync / refresh-from-develop — not working-branch copies for binding.

| Piece | Behavior |
|-------|----------|
| **`binding_major_minor`** | Parsed from **`version_line.json`** at **develop** tip |
| **`rules`/`applicable` context** | Includes **`binding_major_minor`**; major/minor compare for **F′** / **D12** |
| **Rule gates** | `effective_*_major_minor` vs **`binding_major_minor`**; **ignore patch** |
| **API** | `resolveBindingMajorMinor(versionLineFromDevelop)` |

**Superseded:** **D11** legacy **A** (`decision_binding_version` local-only); **B/C/D**; **11-T1** per-task override (rejected with **FIX-FWD**).

---

### Decision 12 — **Upcoming** (not-yet-effective) version-gated decisions in dispatch?

**Status: APPROVED** — Chris selected **Option A**, **Dec 31, 2026, ~6:16 PM ET**. **Settled by [Decision 9 F′](#decision-9--temporal-ledger-rule-types-world-has-changed-semver-windows)** **`rules`/`applicable` extractor** — same split as **approved Decision 10 A** for invalidated rows.

**`upcoming_rules[]`:** rows with `effective_from_major_minor` &gt; **`binding_major_minor`** (**D11 A′**), still `active` under **F′** gates. Emitted in CLI JSON for **Battleplan UI only** — project **Decisions** tab (**23-B**) **Upcoming** badge / version window text; task Analyze may list them for humans. **Not** included in Execute, feedback, re-execute, or cloud-agent prompts. No *“Upcoming decisions…”* prompt block.

| Option | Status |
|--------|--------|
| **A (APPROVED)** | Omit upcoming from all agent prompts; UI reads **`upcoming_rules[]`** |
| **B**, **C** | **Declined** (Chris **~6:16 PM ET**) |

---

### Decision 13 — Agent-reported policy clashes (folded into 9-RC) {#decision-13--agent-reported-decision-invalidation-folded-into-9-rc}

**Status: APPROVED** — Chris **Dec 31, 2026, ~6:19 PM ET**. **Folded into the [9-RC conflict gate](#decision-9--temporal-ledger-rule-types-world-has-changed-semver-windows)** (same review sub-branch + **Conflicts** drawer flow as rule–rule conflicts).

After **`develop`** sync and **`rules`/`applicable`**, if the agent’s **planned task work** would violate **any** rule in the active binding set **or** binding rules contradict each other, the agent **STOPS immediately**, reports **`BATTLEPLAN_RULE_CONFLICT`**, and commits its **proposed resolution** (**revoke** / **supersede** / **narrow**) on a **`--bp-decisions-review-*`** sub-branch with **`REVIEW_BRANCH:`** and **`CONFLICT:`** lines (rule–rule or **`… vs task`**). Battleplan surfaces the row in the **Conflicts** tab; **Approve** = merge + refresh signal; **Reject** = delete sub-branch.

**No** agent-side or Battleplan-side **auto-revoke** on the **conflict** path. The existing rule **keeps binding** until Chris approves the merge (task–rule: agent must conform or get ledger change approved; rule–rule pending: withhold listed ids per **9-RC** ~6:05). **No local judge** on this path — cloud agent semantic stop + human **Conflicts** review only.

**Supersedes for policy clashes:** using fenced **`decision-invalidations`** or **13-A..E** auto-revoke **instead of** stopping with **`BATTLEPLAN_RULE_CONFLICT`**. **Gap-closure PR:** no local judge ([**Local scope A**](#local-judge-scope-gap-closure-pr)); **13L** / **20-A′** design → [deferred](#deferred--follow-up-pr-local-agents).

---

#### Superseded conflict contract — `decision-invalidations` as clash report (reference)

Agents **must not** report task–rule or rule–rule policy clashes via this fence; use **9-RC** tokens. Material below still describes **13L** scoring when **`decision-invalidations`** is used for **non–conflict-gate** invalidation reporting (thresholds, shadow, ORI-1).

##### Agent-reported decision invalidation (`decision-invalidations`)

Agents may assert that **prior ledger decisions** are obsolete given work just completed. Battleplan owns **scope-based likelihood thresholds**, **how likelihood is scored** (**Decision 13L**), and **apply rules** — not the executing Cursor agent’s self-rated percentages as policy.

**Assumption on “JEV-style”:** Chris likely meant **TypeSafe [Jev](https://typesafe.ai/blog/introducing-system-one-models-and-jev)** (“System One” **judge / evaluator** with calibrated probabilities), not a **JEPA**-style world model. This plan treats **Jev-like** as: a **separate, cheap decision specialist** that returns a **float probability** for a typed yes/no or choice — not free-form percentages from the task agent.

#### Agent contract (output)

Optional fenced block in any assistant message (Execute, feedback, gap-audit host, DONE transcript):

````markdown
```decision-invalidations
{
  "invalidations": [
    {
      "decision_id": "dec-…",
      "rationale": "Auth module was refactored; 'do not touch auth' no longer applies."
    }
  ]
}
```
````

- **`decision_id`** + **`rationale`** (required). Optional legacy **`likelihood` 0–100** — **ignored for auto-apply** when **Decision 13L** judge path is enabled (informational only).
- Unknown `decision_id` → reject row + trace; no ledger mutation.
- Duplicate rows same message → merge rationale; one judge call per `decision_id`.

Battleplan then computes **`likelihood` 0–100** per row (**Decision 13L** — **local Qwen3.5-4B**, invalidation-only) before threshold compare. Blast-radius tier is **not** scored by this judge (**Decision 1-A**).

##### Local invalidation judge — input discipline (**Chris, Dec 31, 2026**)

Battleplan **pre-distills** evidence programmatically; the model **never** opens files or browses the repo.

| Piece | Rule |
|-------|------|
| **Evidence card** | Structured blob: target **decision** text (`question`, `chosen_option`), **changed fields / diff hunks**, **file paths**, **grep hits** for symbols referenced in the decision, **dependent tasks** summary |
| **Question** | Narrow **yes/no**: “Does this evidence make the decision obsolete?” (one continuation token) |
| **Runtime** | Pinned **`judge_model_id`** / quant hash; **`enable_thinking: false`**; **no sampling** (greedy / temp 0) for logprob readout |
| **Cache** | Hash card bytes → reuse judge result for identical inputs |
| **Rollout** | **Shadow mode** first: log likelihood + telemetry, **no auto-apply** until **ORI-1** shows reliable agreement with Chris; then **promote auto-apply per scope tier** (epoch → graph → project) |

##### Context budget (**Qwen3.5-4B**)

| Limit | Value | Notes |
|-------|--------|--------|
| **Native context** | **262,144** tokens | [Qwen3.5-4B card](https://huggingface.co/Qwen/Qwen3.5-4B) |
| **Trustworthy ceiling (Chris)** | **~100k** input tokens | Config **`invalidation_max_input_tokens`** default **100_000** — hard cap before judge call |
| **Working target** | **Few thousand** tokens | **`invalidation_evidence_target_tokens`** — keeps laptop CPU latency acceptable and reduces small-model long-context accuracy decay (*figures **to-be-measured** in **ORI-1***) |

**ORI-1** should sweep card sizes (**~2k, 8k, 32k, 100k**) for **accuracy** (AUROC/ECE/Brier vs labels) and **latency** (p50/p95) to set the practical default evidence budget.

#### Research — hosted APIs (Cursor / xAI / OpenAI) — Dec 2026

| Provider / surface | Fit for P(invalidate)? | Notes (sourced) |
|--------------------|------------------------|-----------------|
| **Cursor Cloud Agent API** | **No token logprobs** | Task runs return text only ([Cloud REST summary](https://raw.githubusercontent.com/matu6968/opencursor/refs/heads/main/docs/cloud-rest-api.md)). **`logprobs` not applicable** to Cursor models ([cursorpipe SDK limitations](https://abhi5h3k.github.io/cursorpipe/v2/limitations/)) — *secondary mirror of SDK behavior; verify against current Cursor docs if shipping.* |
| **xAI Grok Chat Completions** | **Logprobs ignored on Grok 4.20+** | Official: `logprobs` / `top_logprobs` **silently ignored** on **grok-4.20 and newer** ([xAI Chat Completions](https://docs.x.ai/developers/rest-api-reference/inference/chat-completions), **Oct 20, 2026**). Live notes: accepted but null on grok-4.3 ([doc-api notes](https://git.spboucher.ai/doc-api/blob/main/docs/xai/chat-completions.md), **2026-09-19**). |
| **OpenAI Chat Completions** | **Logprobs supported** | `logprobs` + `top_logprobs` (0–20) on [`POST /v1/chat/completions`](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create/) — **paid credits**; Yes/No logprob → % is **ranking heuristic**, not vendor-calibrated ([Big Iron logprob guide](https://www.bigiron.cc/guides/token-logprobs-from-a-local-model-real-confidence-and-where-it-misleads), **Oct 2, 2026**). |
| **TypeSafe Jev (hosted)** | **Calibrated Noul / Choice** | **Weights not open** ([Jev Hub](https://jevhub.io/is-jev-open-source), **Oct 28, 2026**); API returns calibrated probabilities ([System One](https://docs.typesafe.ai/concepts/system-one)). Benchmark: pooled Choice ECE **0.028** ([arXiv:2609.37647v1](https://arxiv.org/abs/2609.37647v1), **Sep 29, 2026**). **Paid API** — avoids OpenAI if Chris already buys TypeSafe. |

#### Research — open / local judge-style candidates (Dec 2026)

*Several rows cite community pages or single benchmarks — treat **parameter/RAM/latency** as indicative until Battleplan pins a GGUF and measures on a reference laptop.*

| Candidate | Params | Download / RAM (indicative) | Calibration evidence | License | Laptop CPU-only? |
|-----------|--------|----------------------------|----------------------|---------|------------------|
| **TypeSafe Jev** | undisclosed (closed) | API only — no local weights | Strong on System One tasks (vendor + arXiv above) | Proprietary API | N/A (hosted) |
| **[OpenJev `openjev/openjev`](https://huggingface.co/openjev/openjev)** | **~27B** | **~54 GB** BF16; **GGUF Q4_K_M ~16.5 GB** ([HF model card](https://huggingface.co/openjev/openjev), **CC BY-NC 4.0**) | Helper claims calibrated readout; **~80 ms** short text on **H100** (same page); see **[OpenJev reconsidered](#openjev-reconsidered-license-hardware-decision-13l--16)** | **CC BY-NC 4.0** — **no bundle** in installer (**Decision 19A**); commercial redistribution **`support@loopai.com`**; user self-download path | **Optional 24 GB VRAM** judge; **CPU laptop impractical** |
| **OpenJev GGUF (text)** | 27B quant | **16.5–28.6 GB** file per HF | Held-out accuracy vs served model (HF) | CC BY-NC 4.0 | Unlikely on typical 16 GB RAM laptops |
| **JevLite (research)** | **Qwen3-4B** + LoRA readout | Not a single standard HF “one-click” consumer card in this research pass | **ECE ~0.052**, **64.5 ms/decision** on **one consumer GPU** ([arXiv html](https://arxiv.org/html/2609.23959v2), **Oct 24, 2025**) | Follows base model licence — *verify weight artifact before ship* | GPU-oriented recipe |
| **[Prometheus 2 7B](https://huggingface.co/prometheus-eval/prometheus-7b-v2.0)** | **7.2B** | BF16 ~14 GB class; GGUF available | Correlates with human judges ([arXiv:2405.01535v2](https://arxiv.org/html/2405.01535v2), **Dec 4, 2024**); outputs **rubric scores**, not calibrated P(yes) | **Apache 2.0** | Possible with quant + patience; **heavy** for per-invalidation loop |
| **[Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)** + **llama.cpp logprobs** (**approved 20-A′ default**) | **~4B** hybrid **Gated DeltaNet** | **Q4_K_M ~2.9 GB** ([bartowski](https://huggingface.co/bartowski/Qwen_Qwen3.5-4B-GGUF)); **~4 GB** RAM order-of-magnitude | **Not calibrated**; **`enable_thinking: false`**; [ORI-1 gate](#ori-1--battleplan-native-judge-benchmark-remaining-work) before ship | **Apache 2.0** | CPU laptop **feasible**; heavier than 1.5B |
| **[Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B)** (lighter tier) | **~2B** hybrid | **Q4_K_M ~1.3 GB** | Same judge pattern | **Apache 2.0** | **Feasible** CPU laptop |
| **[Qwen2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct)** + logprobs (**fallback**) | **1.54B** | **Q4_K_M ~940 MB** ([bartowski](https://huggingface.co/bartowski/Qwen2.5-1.5B-Instruct-GGUF)); **~2 GB** RAM | Proven dense decoder logprob path | **[Apache 2.0](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct/blob/main/LICENSE)** | **Feasible** CPU laptop |
| **[Qwen2.5-3B-Instruct](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct)** + logprobs (optional quality tier) | **3.09B** | **Q4_K_M ~1.93 GB** ([bartowski GGUF](https://huggingface.co/bartowski/Qwen2.5-3B-Instruct-GGUF)); **~3.1 GB** RAM | Same judge pattern as 1.5B; slightly stronger reasoning | **[Qwen Research License](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct/blob/main/LICENSE)** (NC research/eval; commercial → request license from Alibaba) — **not** Apache ([Qwen2.5 blog table](https://qwenlm.github.io/zh/blog/qwen2.5-llm/), **Sep 19, 2024**) | CPU-feasible but **redistribution risk** if Battleplan bundles weights for **CoinCatcher** use — see **Decision 20** |
| **[Qwen2.5-7B-Instruct](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct)** (optional setting) | **7.61B** | **Q4 ~4.5 GB** class; **128K** context with YaRN ([7B card](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct)) | Better long-context/code than 1.5B | **Apache 2.0** | Heavier CPU; OK with GPU or patience |
| **[finecat-nli-dbv3-m](https://huggingface.co/dleemiller/finecat-nli-dbv3-m)** | **184M** | Small transformer; **512-token** inputs | Claims **temperature-calibrated** entailment probs; CAL **7.2** on OpenNLI table (HF card) | Apache 2.0 | **CPU-feasible** — **~3,200 pairs/s** on GPU per card; CPU slower but tiny weights |
| **`cross-encoder/nli-deberta-v3-base`** | 184M | ~0.7 GB class | **Poor calibration** vs alternatives (CAL **40.7** on same HF leaderboard); needs threshold tuning ([community calibration report](https://github.com/vbcherepanov/total-agent-memory/blob/main/benchmarks/results/nli-calibration-report.md), **2026-04-28**) | Apache 2.0 | CPU OK for short pairs; **weak on code/obsolescence semantics** |

**OpenJev / OpenJEV naming:** Independent **[openjev](https://huggingface.co/openjev)** weights — **not** TypeSafe’s Jev checkpoint ([Made with Jev directory](https://madewithjev.com/open-source-jev), **Oct 15, 2026** — *secondary*). **No official TypeSafe open-weight release** found.

#### OpenJev reconsidered (license, hardware, **Decision 13L** / **16**)

*Not legal advice. Battleplan maintainers should confirm with counsel before **redistributing** weights or claiming **open-source** status for the combined product.*

##### (a) License and redistribution

| Fact | Source |
|------|--------|
| Hugging Face metadata | **`cc-by-nc-4.0`** on [`openjev/openjev`](https://huggingface.co/openjev/openjev) and [`openjev/openjev-GGUF`](https://huggingface.co/openjev/openjev-GGUF) (pages fetched **Dec 2026**). |
| In-repo license text | Full **[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/legalcode.en)** in [`LICENSE`](https://huggingface.co/openjev/openjev/blob/main/LICENSE) on the model repo. |
| Extra commercial terms | Model cards: weights **“CC BY-NC 4.0 for research and other non-commercial use, with attribution”**; **“For a commercial licence, email support@loopai.com”** ([OpenJev card](https://huggingface.co/openjev/openjev), [GGUF card](https://huggingface.co/openjev/openjev-GGUF)). No separate **gated** access or click-through AUP observed on those pages beyond HF’s normal terms. |
| **NonCommercial** means | *“not primarily intended for or directed towards **commercial advantage or monetary compensation**”* ([CC BY-NC 4.0 legal code §1(i)](https://creativecommons.org/licenses/by-nc/4.0/legalcode.en), [deed](https://creativecommons.org/licenses/by-nc/4.0/deed.en)). Interpretation is **intent-based**, not “non-profit org only” ([CC wiki NonCommercial](https://wiki.creativecommons.org/NonCommercial_interpretation), updated **Oct 15, 2017**). |
| Redistribution / bundling | NC license allows **Share** only for **NonCommercial purposes** ([§2(a)(1)](https://creativecommons.org/licenses/by-nc/4.0/legalcode.en)). CC wiki: an NC essay **cannot** be included in a **commercially distributed** collection even as a small part ([NonCommercial explained](https://wiki.creativecommons.org/NonCommercial_interpretation)). **Bundling ~16.5 GB GGUF inside a Battleplan installer** and **redistributing** that installer is **Share** — whether it is NC-permitted depends on whether that distribution is **NonCommercial** (*uncertain* for a **company-affiliated** app). |
| User self-download | Pointing the **user** to HF/`hf download` so **they** fetch weights (Battleplan does not **Ship** the Licensed Material) is a different fact pattern than bundling; still requires **their** NC-compliant use and **attribution** if they Share further — *not legal advice*. |
| Attribution | Must retain creator notice, copyright, reference to CC BY-NC 4.0, and link to Licensed Material when Sharing ([§3(a)](https://creativecommons.org/licenses/by-nc/4.0/legalcode.en)). Plan: **About → third-party models** credits if OpenJev path is enabled. |
| “Open source” status | **CC BY-NC is not an OSI-approved open-source license** (NC conflicts with **OSD #6** — [OSI common rejections](https://opensource.org/licenses/common-reasons-for-rejection-of-licenses), **Feb 29, 2024**; [OSD](https://opensource.org/osd)). NC weights **cannot** be combined into a single **OSI**-style grant for the whole app without a **license boundary** (separate downloaded artefact). |
| **Battleplan repo** | **MIT-0** approved **~10:32 PM ET** ([repo license](#repo-license-mit-0-approved)) — **`LICENSE`** + **`package.json`** in **Phase 1**; Electron **`appId`**: `com.coincatcher.battleplan` — **CoinCatcher**-branded desktop. |
| Chris “not sold” / NC | **Free and not sold ≠ automatically NonCommercial.** NC looks at whether use is **primarily directed toward commercial advantage** ([CC §1(i)](https://creativecommons.org/licenses/by-nc/4.0/legalcode.en)). A **for-profit company** using Battleplan for **internal product development** *could* be argued commercial by some licensors — **others disagree**; **gray area** — *not legal advice*. **Safest engineering posture:** treat OpenJev as **optional user-supplied** weights + **attribution**, **do not** ship GGUF in the installer unless **LoopAI commercial license** (**Decision 19**). |

##### (b) Size, hardware, latency, quantization vs calibration

From **[openjev/openjev-GGUF](https://huggingface.co/openjev/openjev-GGUF)** (HF, **Oct 9** model tree date on card):

| GGUF | Size on disk | Fits (vendor guidance) |
|------|--------------|-------------------------|
| **Q4_K_M** | **16.5 GB** | **24 GB** VRAM cards (e.g. RTX 3090/4090), **32 GB** Macs |
| **Q5_K_M** | **19.2 GB** | 24 GB with **short** context |
| **Q6_K** | **22.1 GB** | **32 GB+** |
| **Q8_0** | **28.6 GB** | **40 GB+** |

**Params:** **27B** ([`openjev/openjev`](https://huggingface.co/openjev/openjev) model card). **BF16** full weights **~54 GB**; serving recipe on GPU documented with vLLM ([same card](https://huggingface.co/openjev/openjev)).

**Latency (sourced):**

- **~80 ms** isolated short **text** decision on **one H100** ([OpenJev main card](https://huggingface.co/openjev/openjev)) — **not** a Windows laptop.
- **GGUF / llama.cpp** validation on **1,789** held-out rows — no per-call laptop latency published on HF (*gap*).
- **Typical 16 GB RAM Windows laptop, CPU-only:** loading **16.5 GB** Q4 is **impractical** for interactive judging; expect **orders of magnitude slower** than Qwen2.5-3B CPU benchmarks — ***uncertain*** until measured.
- **Desktop GPU 24 GB:** `llama-server -m OpenJev-Q4_K_M.gguf -ngl 999` is the documented path ([GGUF card](https://huggingface.co/openjev/openjev-GGUF)); judge latency ***uncertain*** on RTX 4090 class — likely **sub-second to a few seconds** per short prompt *estimate only*.

**Quantization vs calibration (1,789-row GGUF validation on HF):**

| Build | Accuracy | NLL |
|-------|----------|-----|
| 16-bit reference | **83.17%** | **0.4195** |
| **Q4_K_M** | **82.84%** (−0.34 pt vs 16-bit, 95% CI −1.06…+0.39) | **0.4239** |
| **Q8_0** | 82.56% (−0.61 pt) | 0.4207 |

HF states readout uses llama.cpp **`/completion`** top-64 probs, not the production vLLM helper — **small calibration shift possible**; Q4 is **not** shown to destroy the probability readout on that subset ([GGUF card](https://huggingface.co/openjev/openjev-GGUF)).

##### (c) OpenJev vs Apache Qwen + post-hoc calibration

| Dimension | **OpenJev (user-download, 24 GB GPU)** | **Qwen3.5-4B / 2B / 1.5B fallback + logprobs (+ v2 Platt)** |
|-----------|----------------------------------------|--------------------------------------|
| **Cold start (day one)** | **Fixed helper calibration** (`READOUT_T`, etc. on server) — usable thresholds without Battleplan labels ([OpenJev quick start](https://huggingface.co/openjev/openjev)) | **Uncalibrated** logprobs → rely on **conservative scope thresholds** until **v2** labels ([Future path](#future-path-calibrating-the-local-judge)) |
| **Code / decision text** | Trained for **typed decisions** on long state (10k-question benchmarks include policy/legal rows on HF); **no Battleplan-specific** invalidation eval | **3B instruct** — weaker on long diffs; truncation likely |
| **Hardware cost** | **24 GB VRAM** class machine (*~16.5 GB* download) | **~3 GB RAM** CPU laptop feasible |
| **License fit** | **CC BY-NC** + LoopAI commercial option | Default **Apache** (**Qwen3.5-4B** / **2B** / **1.5B** fallback); **3B is Qwen Research (NC)** — do not treat as Apache |

**Revised 13L/16 posture:** keep **Qwen** as **default**; add **OpenJev** as **optional backend** when user provides GGUF + hardware check passes (**Decision 16D**, **19A**).

**Local logprobs:** **Ollama** documents `logprobs` / `top_logprobs` on [`/api/chat`](https://docs.ollama.com/api/chat) (landed **[v0.12.11](https://github.com/ollama/ollama/releases/tag/v0.12.11)** per [issue #2415](https://github.com/ollama/ollama/issues/2415)). **llama.cpp** server exposes OAI-compatible logprobs ([server README](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md), PR [#10783](https://github.com/ggerganov/llama.cpp/pull/10783) merged **Dec 19, 2024**).

#### Packaging with Battleplan (Electron 35, Windows-first)

| Approach | Installer impact | Model delivery | GPU vs CPU | Updates |
|----------|------------------|----------------|------------|---------|
| **Bundled `node-llama-cpp`** (CPU win-x64) | **~33 MB** unpacked runtime alone ([@node-llama-cpp/win-x64](https://www.npmmirror.com/package/@node-llama-cpp/win-x64), npm mirror); example Electron app **~255 MB** Windows x64 ([node-llama-cpp release example](https://github.com/withcatai/node-llama-cpp/releases/tag/v3.22.3), **Nov 5, 2026**) | **First-run download** of **Q4_K_M ~2 GB** GGUF (recommended; keep out of git) | CPU default; CUDA optional **+183–388 MB** if bundled ([blackbox notes](https://github.com/itriedcoding/blackbox)) | Ship binary via Electron auto-update; **model version** via manifest + re-download |
| **External Ollama** | **No model in installer**; require user install | `ollama pull qwen2.5:3b` (~2 GB) | Uses user’s GPU if configured | Battleplan pins **min Ollama version** (≥0.12.11 for logprobs) |
| **Sidecar llama.cpp server** | Ship `llama-server` binary + same GGUF policy | Same as above | Same | Same |

**MCP vs direct IPC (Decision 15):**

| Boundary | Pros | Cons |
|----------|------|------|
| **stdio MCP server** (“decision-judge”) | Consistent with agent tooling; easy to swap backend; testable in isolation | Extra process; MCP schema maintenance; Electron must spawn/lifecycle-manage |
| **localhost HTTP** (`127.0.0.1`, loopback) from main process | Simple `fetch`; matches OpenJev shim pattern; no MCP framing | Not discoverable as MCP; document port / auth token |
| **In-renderer `node-llama-cpp`** | Lowest latency | Blocks risk; memory pressure in UI process — **avoid** |

**Recommendation (packaging):** **Main-process** inference worker + **loopback HTTP** *or* thin **MCP** wrapper around the same judge — **not** in-renderer. **First-run download** of default GGUF; optional **“Use Ollama”** if detected.

#### Config — scope-based thresholds (Decision 8 layering)

**Threshold tier** is derived from the **target entry’s ledger `scope`** (**F′** **`rule_type`** / scope width — distinct from **`rule_type: epoch`** rows, which use epoch gate on World changed, not threshold tier naming).

| Tier | Applies when `entry.scope` is | Meaning | Code default threshold |
|------|------------------------------|---------|--------------------------|
| **Epoch-tier** | `{ kind: 'subtree', … }` **or** `{ kind: 'graph', … }` **and** `decided_by` ∈ `{ agent, system }` | Policy captured for a **branch / graph slice** during the current **ledger epoch**; narrowest blast radius; dies on scoped epoch bump anyway | **60** |
| **Graph-tier** | `{ kind: 'graph', … }` **and** `decided_by === 'human'` **or** human-confirmed extract | **Graph-wide** human policy on this `graph_id` | **70** |
| **Project-tier** | `{ kind: 'project' }` **or** `{ kind: 'cross_graph' }` | **Widest** binding — affects multiple graphs / whole project | **80** |

- **Epoch vs graph (Decision 9):** **Ledger epoch** (`ledger_epoch`, `ledger_epoch_at_creation`) decides *whether the row is still in the current policy generation*. **Epoch-tier** here is a **threshold class name** for **narrow, agent/system graph or subtree** entries — not “one epoch counter per row.”
- **Graph-tier** = human (or promoted) **graph** scope. **Project-tier** = `project` / `cross_graph`.

**Thresholds in config (**Decision 8-A′′′**):** `scoring_config.json` → `agent_invalidation_thresholds: { epoch: 60, graph: 70, project: 80 }` (and related judge keys). **Supersedes** local `project_config.json` / per-run `gap_audit` overrides for scoring tunables.

Agent prompts describe the **fence** and that Battleplan scores likelihood; they **do not** embed threshold numbers.

#### Decision 13L — How is `likelihood` (0–100) produced?

*Sources above are partly **secondary** (community guides, mirrors, single-machine benchmarks). **Verify** on a reference Windows laptop + pinned GGUF before locking thresholds.*

| # | Option | Description | Pros | Cons | Rough cost / resources |
|---|--------|-------------|------|------|-------------------------|
| **1** | **Local invalidation judge** (default path) — **[Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)** (**`enable_thinking: false`**) on **evidence cards** only (**not** blast radius); or **finecat-nli** for narrow pairs via **`node-llama-cpp`** / **llama.cpp** / **Ollama**; **1-token Yes/No** + **logprobs** → 0–100 — see **[plain-language judge](#how-the-local-judge-model-works-plain-language)** | **No OpenAI credits**; **Apache 2.0**; narrow yes/no fits 4B; evidence card + cap discipline | Logprobs **not calibrated**; **shadow → promote** per scope; [ORI-1](#ori-1--battleplan-native-judge-benchmark-remaining-work); optional **2B / 1.5B fallback** (**Decision 16**, **20**) | **$0**; **~4 GB** RAM class for 4B Q4 |
| **2** | **OpenAI** `gpt-4o-mini` (or similar) **Yes/No + logprobs** | Best-documented API; strong on messy code context | **Requires credits** Chris wants to avoid; same calibration caveats as local logprobs; **privacy** (decision text + diff sent to OpenAI) | **~$0.0001–0.001**/call order-of-magnitude (tiny prompts) — *estimate, verify pricing* |
| **3 (recommended)** | **Tiered hybrid** — **Qwen (1)** default on all machines; if user configures **`openjev` GGUF path** + **VRAM/RAM gate** passes → use **OpenJev readout** for invalidation judge; optional **escalation** to **(2) OpenAI** or **hosted TypeSafe Jev** in gray band; fence self-`likelihood` **ignored** | **No OpenAI** by default; **calibrated** path for **24 GB** workstations without waiting for label Platt; Qwen fallback on laptops | Multiple backends; OpenJev **NC** — **never bundle** weights (**Decision 19**); 27B **CPU** impractical | **$0** + user hardware |
| **3b** | Same as **3** but **OpenJev-only** when configured (no Qwen download) | One judge on beefy PCs | No laptop fallback unless separate install | |
| **4** | **Fixed signals only** — path overlap, brief field touches, status transitions; no judge model | Free, deterministic, fast | Misses semantic obsolescence (“auth refactor” without path hit) | None |

**Comparison vs prior L4-only OpenAI recommendation:**

| Dimension | **(1) Local logprobs** | **(2) OpenAI logprobs** |
|-----------|------------------------|-------------------------|
| **Calibration** | Ranking only unless fit on Battleplan fixtures | Same — heuristic |
| **Code-context reasoning** | Weaker at 1.5B–3B; may need truncated diff + decision text | Generally stronger mini models |
| **Privacy** | Ledger + diffs stay local | Sends context to OpenAI |
| **Offline** | Yes after model cached | No |
| **Maintenance** | GGUF updates, CPU perf testing | API deprecations ([OpenAI model notes](https://developers.openai.com/api/reference/python/resources/chat/subresources/completions/methods/create)) |
| **Credits** | None | Per-token billing |

**Also available (config hooks, not default):**

- **Hosted TypeSafe Jev Noul** — best **calibrated** P(yes) if Chris pays TypeSafe instead of OpenAI (**L5** legacy slot).
- **xAI structured JSON judge** — possible but **uncalibrated** and **no logprobs** on Grok 4.x.
- **Task-agent self-reported %** — **audit-only** (never auto-apply).

**Recommendation:** **(3) Tiered hybrid** — default **[Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)** (Apache, thinking off) for **invalidation only** on laptops/CPU (**approved 20-A′**); **Qwen3.5-2B** lighter tier; **Qwen2.5-1.5B** fallback; **gap-audit blast radius** uses **approved Decision 1-A** (cloud), not the local judge; optional **Qwen4-35B-A3B** workstation / **7B** / **MoE** in settings; **optional OpenJev GGUF** when user downloads **Q4_K_M** (~16.5 GB) and **≥24 GB** VRAM. **OpenAI (2)** / **TypeSafe Jev API** opt-in escalation only. See **[How the local judge works](#how-the-local-judge-model-works-plain-language)**, **[OpenJev reconsidered](#openjev-reconsidered-license-hardware-decision-13l--16)**, **Decision 19**.

*Status:* **13L not approved** — hybrid shape above aligns with **approved 20-A′** until Chris votes on **13L** explicitly.

**API design note:** Return `{ likelihood, likelihood_source, logprob_yes, logprob_no, raw_p_yes, scope_tier, evidence_card_hash, input_token_count, shadow_mode, judge_model_id, judge_model_version, judge_model_quant_hash, judge_prompt_template_version, judged_at, escalation_tier? }` from `decision-invalidation-score.ts` (see [approved judge telemetry](#approved-requirement--judge-call-telemetry-calibration-v1)) so UI and audit survive backend swaps without changing **Decision 13** threshold tables.

**Future calibration:** See **[Future path: calibrating the local judge](#future-path-calibrating-the-local-judge)** (linked from **Decision 16**). v1 ships **uncalibrated** logprob scores + conservative scope thresholds.

#### Apply pipeline (client-side)

On assistant persist (all tasks) and on **gap-audit reconcile** (**Gap 2** §4): `recordAgentDecisionInvalidationsFromAssistant` → for each row:

1. Resolve target entry; skip if already non-binding.
2. Build **evidence card** + compute **`likelihood`** (**Decision 13L**); respect **`invalidation_max_input_tokens`** cap.
3. Resolve **scope tier** → **required threshold** (config table above).
4. Run **guardrails** (**Decision 13G**).
5. Always append **`agent_invalidation_audit[]`** with telemetry (`shadow_mode` when auto-apply disabled).
6. If **not shadow** and `likelihood >= effective_threshold` → **auto-apply** (**13-E**) + audit (`who` = agent task, `when`, **likelihood**, **likelihood_source**, rationale, message id).
7. If below threshold or **shadow** → informational only (labels still collected for **ORI-1**).

All auto-applied actions are **revertible** (**Decision 13R**).

#### OPEN QUESTION — Auto-apply mechanism when threshold met

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **13-A** | **`revoked`** — same as human revoke; audit fields `invalidated_by: 'agent'`, `agent_invalidation_likelihood`, `agent_invalidation_rationale` | Reuses status + `isBindingDecision`; clear “no longer binding” | Semantically “revoked” may imply human intent |
| **13-B** | **`expired`** with `invalidation_source: 'agent'` | Distinguishes from human revoke in UI | Overloads `expired` (also used for bulk/TTL) |
| **13-C** | **`pending_agent_invalidation`** — stays **`active`/binding** until Chris confirms | Safest | Defeats purpose of high-confidence auto; agents still blocked incorrectly |
| **13-D** | **Supersede** — requires inline **`replacement_chosen_option`** in fence | New active row with explicit successor policy | Agents rarely know the “right” new answer; conflicts with **Decision 3** flow when they do |
| **13-E (recommended)** | **`revoked`** (or **`expired`**) **immediately** when threshold + guardrails pass; parallel **`agent_invalidation_events[]`** on document for reversibility; **Revert** in project **Decisions** tab / **drawer** (**23-B**) creates a **new active** entry (supersede chain) copying prior `chosen_option` if Chris disagrees (**Decision 13R**) | Binding drops on next dispatch; full audit; no bogus replacement text | Two parallel audit structures unless folded into `invalidation_events[]` |

**Recommendation:** **13-E** — treat auto-invalidation as **revoke** (preferred label) or **expired** if Chris wants UI color distinct from human revoke; store agent metadata on the entry + event log.

#### Decision 13G — Guardrails (reconciled with scope thresholds)

| Guardrail | Options | Recommendation |
|-----------|---------|----------------|
| **Per-message cap** | Max **N** auto-applies per assistant message | **N = 3**; additional rows informational |
| **Unknown id / already non-binding** | Never auto | **Yes** |
| **Human `decided_by`** | **H-fold-A:** use scope table only (graph human → 70%) | **H-fold-B:** `effective_threshold = max(scope_threshold, 90)` | **H-fold-C:** never auto human |
| **Project / cross_graph** | **P-fold-A:** project-tier **80%** only | **P-fold-B:** keep extra **min 90%** on top of 80% | **P-fold-C:** never auto — human confirm only |

**Recommendation:** **H-fold-B** + **P-fold-A** — scope table is primary (**60 / 70 / 80**); any **`decided_by: human`** entry also requires **`likelihood >= 90`** regardless of tier (folds old **H2** into one rule). **Drop** separate **G1** “never auto project” in favor of **80% + human min 90%** on project-tier human rows; **project-tier agent/system** entries still auto at **80%**. Optional **P-fold-B** if Chris wants project-tier agent invalidations held to **90%** too (**Decision 14**).

#### Gap-audit reconciliation

When `onOrchestrationGapAuditReply` processes the host message, run invalidation ingest **after** loading ledger appendix and **before** applying `auto-amendments` (so classify/dispatch sees updated binding). Idempotent per `source_message_id`. Does not replace gap-audit’s own `decision` extract — additive.

#### Epoch / semver (**Decision 9 F′**)

Auto-invalidation (**D13**) changes **row status** only; does **not** bump `ledger_epoch` (unlike **World changed**). **Epoch rules** invalidated by World changed via epoch bump, not D13 tier naming. **Upcoming** semver-gated rows: rare invalidation; revert restores status + version window.

#### Schema additions (`decision_ledger.json` v2)

Document: `agent_invalidation_audit[]` with `likelihood`, `likelihood_source` (`openai_logprob` \| `xai_judge` \| `jev_noul` \| `agent_self_report` \| `deterministic` \| `local_logprob`), **`raw_score`** (= **`raw_p_yes`** × 100 when stored as 0–100), **`scope_tier`**, **`judge_model_id`**, **`judge_model_version`**, **`judge_model_quant_hash`**, **`judge_prompt_template_version`**, **`judged_at`**, **`logprob_yes`**, **`logprob_no`**, **`raw_p_yes`**, legacy **`judge_prompt_hash`** (hash of rendered prompt instance if distinct from template version); extend `invalidation_events[]` for applied agent events. Entry: `agent_invalidation_likelihood`, `agent_invalidation_rationale`, `invalidated_by` add **`agent`**. **Required** per [approved judge telemetry](#approved-requirement--judge-call-telemetry-calibration-v1).

**Calibration / training labels (capture in v2 — cheap now, use in v2/v3):**

- `invalidation_label_records[]` on document (or nested in each audit row): `{ record_id, decision_id, source_task_id, source_message_id, scope_tier, logprob_yes?, logprob_no?, raw_p_yes, calibrated_p_yes?, judge_model_id, judge_model_quant_hash?, judge_prompt_template_version?, judged_at?, label?: 'invalidated' | 'still_binding', label_source: 'human_revert' | 'human_confirm' | 'human_dismiss' | 'dispatch_implicit' | 'synthetic' | 'conflict_resolution', labeled_at, labeled_by, export_opt_in }`.
- `project_config.calibration`: `{ enabled, calibrator_version?, temperature?, platt_a?, platt_b?, last_fit_at?, label_count_at_fit? }` (optional; local only).
- Do **not** store full repo diffs in git ledger by default — store **hashes** + truncated excerpts; full text stays local IDB unless user opts into export (**Decision 18**).

**Commit plan:** Core scoring in Gap 3 commit **7** — **gap-closure PR only** (conflict queue + **9-RC**). `tools/decision-judge/` → [local agents PR](#deferred--follow-up-pr-local-agents).

---

### Decision 13R — Revert agent auto-invalidation?

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | **Reinstate** — new `active` entry via supersede chain (same `chosen_option` unless Chris edits in modal) | Restores binding for downstream | Must re-stamp epoch (`ledger_epoch_at_creation` = current) |
| **B** | Flip status `active` on same row | Simple | Breaks audit-immutable history |
| **C** | Revert disallowed; manual re-grill only | Safest | Friction |

**Recommendation:** **A**.

---

### Decision 14 — Project-tier **agent/system** invalidations: cap at 80% or min 90%?

When `entry.scope` is `project` / `cross_graph` and `decided_by` is **not** human:

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | Use **project-tier 80%** only | Consistent table | Broader auto on project agent captures |
| **B** | Require **`max(80, 90) = 90%`** for all project/cross_graph | Safer for wide policy | Negates 80% default for project-tier |

**Recommendation:** **A** unless Chris enables **P-fold-B** in **Decision 13G**.

---

### Decision 15 — Local judge integration boundary (MCP vs loopback HTTP)?

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A** | **Loopback HTTP** judge service spawned by Electron main | Minimal deps; easy `fetch` from `decision-invalidation-score.ts` | Custom port lifecycle |
| **B (recommended with 13L-3)** | **stdio MCP** `decision-judge` wrapping same backend | Aligns with MCP ecosystem; swappable tools | Spawn + schema versioning |
| **C** | **In-process `node-llama-cpp`** in main only (no MCP) | Fewest moving parts | Memory spikes; harder to kill hung inference |

**Recommendation:** **B** or **A** — same binary underneath; pick **B** if Battleplan already ships MCP servers for other features, else **A** for v1 simplicity.

---

## How the local judge model works (plain language)

*Explains **Decision 13L** / **16** scoring. Not legal advice on model licenses — see **Decision 20** and the [Qwen2.5 license matrix](https://openweightlicenses.com/family/qwen) (third-party summary, verify `LICENSE` on HF).*

Battleplan’s **local** judge is **[Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)** (hybrid **Gated DeltaNet**, **`enable_thinking: false`**) for **decision invalidation only** (**Decision 13 / 13L**, **20-A′**). It does **not** rate gap-audit **blast radius** — that uses deterministic signals + **cloud** follow-up (**approved Decision 1-A**). **Qwen3.5-2B** is the lighter tier; **Qwen2.5-1.5B-Instruct** is the fallback if **ORI-1** fails or on low-RAM machines.

Battleplan builds a structured **evidence card** (decision text, diffs, paths, grep hits, dependents) and asks a **narrow yes/no** question; the model **never** opens files. Results are **cached** by card hash; **shadow mode** logs scores without auto-apply until **ORI-1** supports promotion per scope tier. The app turns the answer into **0–100 likelihood** via **logprobs** (below). Input caps: **100k** token hard ceiling (default), **few-k** working target — see **Context budget** under [Decision 13](#decision-13--agent-reported-decision-invalidation-decision-invalidations). **llama.cpp** already exposes **logprobs**; **ORI-1** confirms well-formed **Yes/No** mass on the pinned build.

### 1. What is Qwen2.5 (and how is it different from MoE / encoders)?

**Qwen2.5** is a family of **dense decoder-only transformer** language models from Alibaba’s Qwen team — the same architectural class as GPT/Llama: they **predict the next token** left-to-right and can **generate** full replies ([Qwen2.5 blog](https://qwenlm.github.io/blog/qwen2.5/), **Sep 18, 2024**; [Qwen2 technical report](https://arxiv.org/abs/2407.10671), **Jul 15, 2024**).

| Variant | Meaning |
|---------|---------|
| **Base** | Pretrained only — continues text; no chat template baked in |
| **Instruct** | Base + **post-training** (SFT / alignment) so it follows chat instructions ([3B-Instruct card](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct)) |

**Qwen2.5-3B-Instruct (example dense model)** — not MoE:

| Property | Value (official card) |
|----------|------------------------|
| Parameters | **3.09B** (**2.77B** non-embedding) |
| Layers | **36** |
| Attention | **GQA** — **16** Q heads, **2** KV heads |
| Context | **32,768** tokens in; up to **8,192** tokens generated |
| Type | **Causal language model** |

**Contrast — mixture-of-experts (MoE):** Newer **Qwen3** MoE models keep a **large total parameter count** but only **activate a subset per token**. Example: **Qwen3-30B-A3B** has **~30B total** parameters but **~3B activated** per forward pass, with **128** routed experts and **8** active per token ([Qwen3 announcement](https://qwenlm.github.io/blog/qwen3/), **Apr 29, 2025**)). That can give **7B-class quality** with **smaller active compute**, but routing adds runtime complexity and MoE GGUF support varies — fine as an **optional** judge setting, not the default laptop path.

**Contrast — encoder / NLI models:** Models like **BERT** or **DeBERTa** (e.g. `cross-encoder/nli-deberta-v3-base` in the research table) are **encoder-only**: they read **both** premise and hypothesis and output a **classification score**, not an open-ended generation. **finecat-nli** is in that entailment family — good for **short** sentence pairs, not for open “read this diff and decide” generation. The Qwen path is a **generative** judge: one prompt, one continuation token.

### 2. Logprobs in plain terms

At each generation step the model outputs a **distribution over the vocabulary** (“what word comes next?”). **Logprobs** are the **natural logarithm** of those probabilities. Runtimes like **llama.cpp** can return logprobs for candidate next tokens without a separate “confidence model” ([Big Iron logprob guide](https://www.bigiron.cc/guides/token-logprobs-from-a-local-model-real-confidence-and-where-it-misleads), **Oct 2, 2026** — *secondary*).

**Yes/no scoring (Battleplan v1 pattern):**

1. Build a prompt that ends with a direct question (“Is this decision obsolete? Answer with one word:”).
2. Ask the runtime for the **next-token** distribution.
3. Read masses for token ids matching **`Yes`** / **`No`** (case per tokenizer).
4. Normalize: e.g. \(P(\text{yes}) = \frac{e^{\ell_{\text{yes}}}}{e^{\ell_{\text{yes}}} + e^{\ell_{\text{no}}}}\); multiply by 100 for **likelihood**.

That number is a **relative preference** for “Yes” vs “No” under the prompt — **not** guaranteed to be a true probability until **[calibration](#future-path-calibrating-the-local-judge)** (Platt / labels).

### 3. Why ~4B default (Qwen3.5-4B), with lighter / fallback / MoE tiers?

| Size | Role on **Windows laptop CPU** | License note |
|------|--------------------------------|--------------|
| **Qwen3.5-4B** (**20-A′ default**) | Best published **IFEval / MMLU-Pro** among Apache laptop judges in this plan; **~2.9 GB** Q4 | **Apache 2.0** ([Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)) |
| **Qwen3.5-2B** | Lighter default alternate (**~1.3 GB** Q4) | **Apache 2.0** |
| **0.5B–1.5B** | **1.5B fallback** — fastest; smallest RAM | **Apache 2.0** (Qwen2.5) |
| **3B** | Sweet spot for quality vs **~2 GB** Q4 file | **Qwen Research** — **non-commercial research/eval only** unless Alibaba grants commercial license ([LICENSE](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct/blob/main/LICENSE), **Sep 19, 2024**) |
| **7B / 14B / 32B** | Better reasoning; **slower** and **more RAM** on CPU | **Apache 2.0** (7B–32B) |
| **72B** | Workstation / GPU | Separate **Qwen License** (100M+ MAU threshold) |
| **Qwen3 MoE** (e.g. **30B-A3B**) | **~3B active** compute; needs capable GPU for comfort | Verify per checkpoint; **Qwen3 dense 0.6B–32B** announced **Apache 2.0** ([Qwen3 blog](https://qwenlm.github.io/blog/qwen3/), **Apr 29, 2025**)) |

Battleplan should expose **`project_config.local_ai.judge_model_id`** (or registry entry) so Chris can pin **7B**, **Qwen3-4B**, or **MoE** when hardware allows — without changing threshold tables (**Decision 13**).

### 4. Instruct vs base for yes/no logprobs

| Choice | Pros | Cons |
|--------|------|------|
| **Instruct (recommended)** | Chat template + instruction tuning put probability mass on **well-formed** `Yes`/`No` answers | **RLHF / alignment often hurts probability calibration** on fixed tasks |
| **Base + few-shot** | Sometimes **better raw calibration** before instruction tuning | Harder prompt engineering; model may ramble instead of one token |

**Calibration evidence:** OpenAI’s **GPT-4** technical report shows the **pre-trained** model is **well calibrated** on MMLU confidence bins, but **post-training (RLHF) reduces calibration** substantially ([GPT-4 report](https://arxiv.org/pdf/2303.08774.pdf) **Figure 8**, published **Mar 23, 2023**). Same pattern motivates Battleplan **v2 Platt scaling** on held-out invalidation labels even when using **Instruct** weights ([Guo et al., ICML 2017](https://proceedings.mlr.press/v70/guo17a/guo17a.pdf)).

**Recommendation:** Ship **Instruct** for reliable **one-token** answers; use **v2 calibration** (not base-model few-shot) to fix score drift.

### 5. Qwen2.5-3B license verification (*not legal advice*)

Chris’s suspicion is **correct** for checkpoints checked **Dec 2026**:

| Checkpoint | HF `LICENSE` | Commercial redistribution in Battleplan installer? |
|------------|--------------|---------------------------------------------------|
| **Qwen2.5-3B** / **3B-Instruct** | **[Qwen RESEARCH LICENSE](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct/blob/main/LICENSE)** — use **“FOR NON-COMMERCIAL PURPOSES ONLY”**; commercial use **request license from Alibaba** (§2) | **Risky** to bundle as part of **CoinCatcher** desktop without a grant — treat like OpenJev: **user download** or pick **Apache** size |
| **Qwen3.5-4B / 2B**; **Qwen2.5-1.5B / 7B / …** (except 3B & 72B base policy) | **Apache 2.0** | Aligns with redistributable bundled judge tiers |
| **Qwen2.5-72B** | **[Qwen LICENSE](https://huggingface.co/Qwen/Qwen2.5-72B-Instruct/blob/main/LICENSE)** — commercial OK; **>100M MAU** needs separate grant | N/A for laptop judge |

Official family summary: all open Qwen2.5 sizes are dense decoders; **except 3B and 72B**, licenses are **Apache 2.0** ([Qwen2.5-LLM blog table](https://qwenlm.github.io/zh/blog/qwen2.5-llm/), **Sep 19, 2024**). Community matrix: [openweightlicenses.com Qwen2.5](https://openweightlicenses.com/family/qwen).

**GGUF mirrors** (e.g. [bartowski/Qwen2.5-3B-Instruct-GGUF](https://huggingface.co/bartowski/Qwen2.5-3B-Instruct-GGUF)) list `license: other` because weights inherit the **upstream Qwen license**, not Apache.

---

### Decision 16 — Default local model artefact?

**Status:** **Not approved** as a standalone vote. **Shipped default** is **locked by [approved Decision 20-A′](#approved-decisions)** — **F** bundled **[Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)** Q4_K_M (**`enable_thinking: false`**); **F0** **Qwen2.5-1.5B-Instruct** fallback / low-RAM; **G-lite** **Qwen3.5-2B**; optional **G** (**7B**, **Qwen3-4B** dense); **G2-high** **Qwen4-35B-A3B** workstation; **Qwen2.5-3B** user-download only; **Qwen3 MoE** (e.g. **30B-A3B**) separate optional tier; **D** OpenJev user path; **20-D** / **20-E** remain alternatives.

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A** | **Qwen2.5-3B-Instruct Q4_K_M** bundled download | Good quality/size tradeoff | **Qwen Research** — **do not** default bundled weights for commercial/product use (**Decision 20**) |
| **B** | **finecat-nli-dbv3-m** only | Fast, smaller, calibrated entailment | 512-token cap; awkward for full diffs |
| **C** | **OpenJev GGUF Q4_K_M** as **default** for everyone | Best out-of-box calibration | **Impractical** on laptops; **CC BY-NC** |
| **D (recommended add-on)** | **OpenJev Q4_K_M** — **user-downloaded** optional judge; path in `project_config.local_ai.openjev_gguf` | Calibrated readout on **24 GB** rigs; no OpenAI | **NC** + attribution; not CPU-only |
| **E** | **OpenJev + Apache Qwen tiered** | Matches **Decision 13L-3** | Multiple backends |
| **F (binding default — 20-A′)** | **[Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B) Q4_K_M** first-run download | **Apache 2.0**; card **IFEval 89.8** / **MMLU-Pro 79.1** (non-thinking); hybrid Gated DeltaNet | **~2.9 GB** artefact; **ORI-1** ship gate on Yes/No logprob mass |
| **F0 (fallback)** | **Qwen2.5-1.5B-Instruct Q4_K_M** | **Apache 2.0**; **~940 MB** Q4; proven dense path | Weaker proxies; use if ORI-1 fails or low RAM |
| **G-lite** | **Qwen3.5-2B** bundled or settings | **~1.3 GB** Q4; lighter laptops | Lower card scores than 4B |
| **G (optional upgrades)** | **Qwen2.5-7B-Instruct** or **Qwen3-4B-Instruct** (dense) in settings / user download | Apache; better context/reasoning | Slower CPU; larger download |
| **G2-high** | **[Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B)** — workstation optional tier | MoE quality class; **not** laptop default | **~31 GB+** Q4; **≥24 GB** VRAM class |
| **G2** | **Qwen3 MoE** (e.g. **Qwen3-30B-A3B-Instruct**) — **separate optional tier**, not bundled default | ~3B active params per token ([Qwen3 blog](https://qwenlm.github.io/blog/qwen3/), **Apr 29, 2025**)) | Routing + GPU; reasoning/thinking modes complicate logprob judge — see [open research](#open-research-items) |
| **F3** | **Qwen2.5-3B-Instruct** — **user download only** (not installer bundle) | Quality/size | **Qwen Research** license |
| **H** | **Llama 3.2 3B-Instruct** | Meta **commercial-allowed** community license ([card](https://huggingface.co/meta-llama/Llama-3.2-3B-Instruct), **Sep 25, 2024**)) | Custom license + AUP; not Qwen ecosystem |
| **I** | **Phi-3-mini-4k-instruct** | **MIT** ([HF card](https://huggingface.co/microsoft/Phi-3-mini-4k-instruct)) | 3.8B; Microsoft lineage |
| **J** | **Gemma 2 2B-it** | Small | **Gemma Terms of Use** (not OSI Apache) — review before bundle |

**Recommendation:** **E** implemented as **F** (default bundled **Qwen3.5-4B**) + **F0** / **G-lite** / **G** / **G2** / **G2-high** / **F3** (optional) + **D** (OpenJev path). **Not A or C**. **Chris approved 20-A′** — treat **F** as binding; read **[How the local judge works](#how-the-local-judge-model-works-plain-language)** before changing defaults.

**Calibration roadmap:** **[Future path: calibrating the local judge](#future-path-calibrating-the-local-judge)** (Qwen path; OpenJev may reduce need for **v2** on workstations).

---

## Future path: calibrating the local judge

*Post–gap-closure evolution for **Decision 13L** / **16**. Figures below mix **primary papers** and **secondary guides** — treat ranges as **uncertain** until Battleplan fits on real invalidation labels.*

### 1. Post-hoc calibration (fit first)

Apply a mapping from raw **P(yes)** (logprob-normalized or Noul-style) → **calibrated** probability using a **held-out labeled set** disjoint from the fit used for any later LoRA.

| Method | Parameters | Typical labeled **n** (literature / guides) | Effect on discrimination | Sources |
|--------|------------|-------------------------------------------|--------------------------|---------|
| **Temperature scaling** | 1 scalar **T** on logits | **~100–500** often cited as enough; empirical post: **500 ≈ 5000** for fitting **T** ([measured blog](https://b1ackjack12.github.io/posts/temperature-scaling-measured/), **Oct 6, 2026**); survey table **100–500** ([CASRAI guide](https://casrai.org/guides/calibration-curve-machine-learning), **Nov 9, 2026**) | **Unchanged** — argmax / ranking preserved ([Guo et al., ICML 2017](https://proceedings.mlr.press/v70/guo17a/guo17a.pdf), **Jun 2017**) | Fixes **calibration**, not **AUROC** |
| **Platt / logistic** | 2 scalars **A, B** on score | **~200–1,000** common rule ([CASRAI](https://casrai.org/guides/calibration-curve-machine-learning)); older work warns **1,000–2,000+** for stable non-parametric paths ([Niculescu-Mizil survey via arXiv:2002.10199v2](https://arxiv.org/html/2002.10199v2), **2002**) | Binary: monotone map; **AUROC unchanged** if fit on validation only | Good when distortion is sigmoid-shaped |
| **Isotonic** | non-parametric steps | **1,000–5,000+** often recommended ([CASRAI](https://casrai.org/guides/calibration-curve-machine-learning); [Inferensys glossary](https://inferensys.com/glossary/evaluation-driven-development/model-calibration-techniques/calibration-set)) | Monotone; can overfit small **n** | Use only after **hundreds+** labels per scope tier |

**Measuring ECE reliably:** detecting **~2%** miscalibration may need **>10,000** samples; with **<500** labels, apparent ECE can swing unless miscalibration is **>~10%** ([Kumar et al. / ECE measurement, arXiv:2012.08668v3](https://arxiv.org/html/2012.08668v3) — **uncertainty:** paper is image-classification focused; transfer to sparse invalidation events is **unknown**).

**Battleplan default path:** **Platt (logistic) on scalar P(yes)** per **scope tier** once **≥200** human-derived labels exist for that tier; else **global** Platt; optionally **temperature** on the two logit masses (yes/no) when only raw logprobs are stored.

### 2. Fine-tuning for discrimination (LoRA / QLoRA)

When calibration cannot fix **wrong** invalidations (low AUROC), train a **low-rank adapter** on the **same Instruct checkpoint as Decision 16** (default **Qwen/Qwen3.5-4B** or user-pinned **7B** / fallback **1.5B**), then **merge → GGUF** for `node-llama-cpp` / Ollama.

| Topic | Indicative figures | Uncertainty |
|-------|-------------------|-------------|
| **Tools** | [Hugging Face PEFT](https://huggingface.co/docs/peft), [TRL `SFTTrainer`](https://huggingface.co/docs/trl), [Unsloth](https://github.com/unslothai/unsloth), [Axolotl](https://github.com/axolotl-ai-cloud/axolotl); export via **llama.cpp** `convert_hf_to_gguf.py` ([llama.cpp repo](https://github.com/ggml-org/llama.cpp)) | Pin versions per training run |
| **VRAM (3B QLoRA)** | **~3.5 GB** floor; **~4.5 GB** practical rank-16 batch-1 ([InsiderLLM PDF](https://insiderllm.com/pdfs/lora-training-consumer-hardware.pdf); [Atlabyte/Unsloth table](https://atlabyte.com/en/news/how-to-fine-tune-your-own-ai-model-lora-and-qlora-with-unsloth-axolotl-and-trl-data-prep-and-evaluation), **Dec 14, 2026**) | +30–60% without Unsloth opts (same PDF) |
| **Wall time** | **~15–60 min** for **~1.5k** examples × 3 epochs on consumer GPUs ([blog](https://muhammadamal.my.id/blog/lora-fine-tuning-small-language-model/), **Jan 16, 2026**); **~47–50 min** for **5k** on RTX 4060 ([InSkillML](https://en.inskillml.com/docs/premium/28-slm/cheap-finetuning-small-model/), **Sep 6, 2026**) | CPU-only training **not** recommended |
| **Dataset size** | **200–500** rows: format/small domain ([InsiderLLM PDF](https://insiderllm.com/pdfs/lora-training-consumer-hardware.pdf)); **1k–5k** strong for many tasks (same); **10k+** diminishing returns | Invalidation may need **more edge cases** than ticket-classification demos |

**Example training row (JSONL chat):**

```json
{
  "messages": [
    { "role": "system", "content": "Answer with one word: yes or no. Question: does this completed work make the decision obsolete?" },
    { "role": "user", "content": "DECISION:\n{question}\n{chosen_option}\n\nCONTEXT:\n{brief_excerpt}\n{diff_summary}\n{agent_rationale}" },
    { "role": "assistant", "content": "yes" }
  ]
}
```

Label **`yes`** = should invalidate (obsolete); **`no`** = still binding. Keep **single-token** assistant tail for compatibility with logprob inference at runtime (same template as v1 judge).

### 3. Evaluation

Report on **held-out** human-labeled invalidation examples, **stratified by scope tier** (epoch / graph / project — same thresholds as **Decision 13**):

| Metric | Role |
|--------|------|
| **AUROC / PR-AUC** | **Discrimination** — separates true invalidations from false |
| **Brier score** | Proper scoring rule; penalizes both calibration and accuracy |
| **ECE / reliability diagrams** | **Calibration** — bucket predicted **P(yes)** vs empirical frequency ([Guo et al. 2017](https://proceedings.mlr.press/v70/guo17a/guo17a.pdf)) |
| **Per-tier ECE** | Separate curves for **60 / 70 / 80** threshold regimes — a global calibrator may lie on one tier |

Compare **pre/post** Platt and **pre/post** LoRA on the **same** label set. **Do not** tune scope thresholds and calibrator on the same slice.

### 4. Feedback loop from Battleplan ledger

| Event | Suggested label | Notes |
|-------|-----------------|-------|
| **Human Revert** on agent auto-invalidation (**13R**) | **negative** (`still_binding`) | Strong signal; decision was wrongly revoked |
| **No revert** after auto-invalidate + **≥N** downstream dispatches (e.g. **N=3**) without conflict | **weak positive** | Noisy — agents may not re-test the decision |
| **Chris confirms** informational audit row (below threshold) as “should have applied” | **positive** | UI action on `agent_invalidation_audit` |
| **Chris dismisses** informational row as noise | **negative** | |
| **`BATTLEPLAN_RULE_CONFLICT`** resolved (merge approved) | **positive** for targeted `decision_id` | Align with **Decision 3** / **D3** |
| **Human manual revoke** of binding entry (non-agent) | **not** automatically a training label | Different generative process |

**Privacy:** Labels and excerpts **local by default**; **opt-in export** for training bundles (**Decision 18**). Git-synced `decision_ledger.json` carries **hashes** / short excerpts, not full monorepo diffs.

**Label noise:** Reverts are high precision; dispatch-implicit positives are low precision — down-weight or delay until **N** dispatches.

**Cold start:** (a) **Synthetic** pairs from a stronger **opt-in** teacher (hosted Jev / large model) on redacted fixtures; (b) **Bootstrap** positives from **deterministic signal** hits (path overlap) with human audit; (c) ship **v1** with **high** effective thresholds only.

**Drift:** Refit calibrator when `label_count_at_fit` grows by **Δ** (e.g. **+100**) or quarterly; **LoRA** refresh only when AUROC stalls after recalibration.

**Per-project vs global:** See **Decision 17**.

### 5. Staged roadmap

| Stage | Deliverable | Depends on |
|-------|-------------|------------|
| **v1** (gap closure) | Uncalibrated local **P(yes)** + scope thresholds **60/70/80** + conservative human **90%**; **shadow mode** then per-tier promotion; log full [judge telemetry](#approved-requirement--judge-call-telemetry-calibration-v1); **`enable_thinking: false`**; evidence card + **100k** cap | **Approved 20-A′** (invalidation) + **1-A** (blast radius cloud); **13L** hybrid (13L not yet approved); **ORI-1** before shipping **4B** bundle |
| **v2** | **Platt / temperature** calibrator per **Decision 17**; UI “export labels” opt-in; reliability report in Analyze tab | **≥200** labels/tier (target; **uncertain**) |
| **v3** | **QLoRA** adapter on **Decision 16** judge base → merged **GGUF**; versioned `judge_model_id`; optional A/B vs base | **≥1k–2k** clean labels (target per guides above) |

---

### Decision 17 — Calibrator scope (per-project vs global)?

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | **Global default** calibrator shipped with Battleplan; **per-project override** when `project_config.calibration.label_count ≥ 200` | Works at cold start | Small projects share bias |
| **B** | Per-project only | Tailored | No cold start |
| **C** | Global only | Simplest | Ignores project-specific decision language |

**Recommendation:** **A** — global **v2** Platt, project override when enough local labels.

---

### Decision 18 — Opt-in for using ledger labels in training/export?

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | **Off by default**; project setting `calibration.allow_label_export` + per-event `export_opt_in` | Privacy-safe | Slower label accumulation |
| **B** | On by default with anonymized excerpts | Faster ML loop | Code/decision text leaves machine if exported |
| **C** | Never export; calibrate only inside app | Maximum privacy | No external LoRA tooling |

**Recommendation:** **A** for commercial desktop.

---

### Decision 19 — OpenJev weights: bundle vs user download vs commercial license?

*Not legal advice.*

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (recommended)** | **Never bundle** OpenJev GGUF in Battleplan installer; **user** downloads from HF; app stores **path + hash** only; show **CC BY-NC attribution** | Avoids redistributing NC material as part of CoinCatcher ship vehicle; aligns with Chris “optional high-end judge” | Extra user setup |
| **B** | Obtain **commercial license** from LoopAI (`support@loopai.com`) then bundle or ship downloader with license grant | Clear for company use | Contract process; may have fees |
| **C** | Bundle GGUF because Battleplan is “free / not sold” | Simplest UX | **NC + OSI** conflict risk; **commercial-advantage** gray area for **CoinCatcher** internal use — *not legal advice* |

**Recommendation:** **A** for gap closure and foreseeable releases; **B** only if Chris wants one-click OpenJev in the installer.

---

### Decision 20 — Default bundled judge after Qwen2.5-3B license check?

**Status: APPROVED** — Chris **amended** to **Option A′**, **Dec 31, 2026, ~4:09 PM ET** (**formally re-confirmed** same day). **Supersedes** prior **Option A** (**20-A**, ~4:01 PM ET).

*Not legal advice. **3B-Instruct** uses **[Qwen Research License](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct/blob/main/LICENSE)** (NC research/eval; commercial requires Alibaba grant). Plan text that said **Apache 2.0 for 3B was wrong**.*

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A′ (APPROVED)** | Bundle **[Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)** GGUF (**~2.9 GB** Q4_K_M); **`enable_thinking: false`**; **Qwen3.5-2B** lighter tier; **Qwen2.5-1.5B** fallback; **Qwen4-35B-A3B** optional workstation tier; **7B** / **Qwen3-4B dense** via settings; **3B** user-download only; **MoE** (e.g. **Qwen3-30B-A3B**) separate optional tier | **Apache 2.0**; strong card **IFEval / MMLU-Pro** | Heavier download than 1.5B; **ORI-1** gate on first-token Yes/No mass before ship |
| **A (superseded 20-A)** | Bundle **Qwen2.5-1.5B-Instruct** only | Smallest artefact | Weaker proxies — now **fallback** tier only |
| **B** | Bundle **Qwen2.5-7B-Instruct** | Apache; stronger judge | **~4.5 GB** Q4; slow on CPU |
| **C** | Bundle **3B** anyway (free app, not sold) | Best 3B-quality/size among Qwen2.5 | **Qwen Research** NC/commercial ambiguity for **CoinCatcher** product development |
| **D (recorded alternative)** | **No bundled weights** — Ollama/HF URL only | Zero redistribution risk | Worst first-run UX |
| **E (recorded alternative)** | Request **Alibaba commercial license** for **3B** in installer | Keeps 3B default legally | Contract / timeline unknown |

**Effective policy:** **A′** + optional **Decision 16** tiers (**F0**, **G-lite**, **G**, **G2**, **G2-high**, **F3**, **D**). **Not B/C** unless re-opened. **Ship:** bundle **Qwen3.5-4B** only after [ORI-1](#ori-1--battleplan-native-judge-benchmark-remaining-work) passes; on failure, ship **1.5B** (**F0**) until remediated.

#### Open research: benchmark comparison (invalidation judge candidates)

*Research passes:* **Dec 31, 2026** (docs only). **Pass 2** adds **Qwen3.5** / **Qwen4** from official HF cards ([API listing](https://huggingface.co/api/models?author=Qwen&sort=createdAt), Chris-verified) plus GGUF sizes from [bartowski](https://huggingface.co/bartowski) / [ggml-org](https://huggingface.co/ggml-org) where listed.

**Did not run** Battleplan ledger fixtures — **ORI-1** ([below](#ori-1--battleplan-native-judge-benchmark-remaining-work)) remains the **deciding** test (**AUROC**, **ECE**, **Brier**, latency, RAM).

##### How to use published benchmarks (proxy vs deciding)

Earlier ranking used **IFEval** as the **only** cross-model column available on many legacy cards. **Revised policy for desk research:**

| Role | Benchmarks | Why |
|------|------------|-----|
| **Primary proxies (official Qwen3.5+ cards)** | **IFEval** + **MMLU-Pro** in **Instruct (Non-Thinking)** rows; add **MMLU-ProX** when listed | Instruction following ≈ yes/no judge adherence; MMLU-Pro ≈ reasoning over messy text; ProX ≈ multilingual robustness ([Qwen3.5-2B README](https://huggingface.co/Qwen/Qwen3.5-2B)) |
| **Legacy / cross-vendor** | **IFEval** + **MMLU-Pro** from older blogs/cards ([Qwen2.5-LLM](https://qwenlm.github.io/blog/qwen2.5-llm/)) | Compare **Qwen2.5-1.5B** (fallback) to **Qwen3.5-4B** (approved default) |
| **Deciding (not run yet)** | **ORI-1** labeled invalidation rows | Leaderboard proxies do not measure **logprob calibration** on ledger excerpts |

**Thinking vs non-thinking:** For **Qwen3.5**, cards split **Non-Thinking** vs **Thinking** tables on the **0.8B/2B** README ([example](https://huggingface.co/Qwen/Qwen3.5-2B)); **4B/9B** main tables report headline **IFEval** / **MMLU-Pro** with API **`chat_template_kwargs: { enable_thinking: false }`** for non-thinking mode ([Qwen3.5-4B README](https://huggingface.co/Qwen/Qwen3.5-4B)). Judge path: **always disable thinking** (`enable_thinking: false` / `reasoning_effort="off"` on Qwen4).

**Logprobs (runtime vs checkpoint):** **llama.cpp** (and Battleplan’s **node-llama-cpp** / server paths) **already return logprobs** on completion APIs, including **OAI-compatible** server modes — that capability is **not** the open question. **Qwen3.5** uses **Gated DeltaNet + Gated Attention** hybrid stacks ([Qwen3.5-2B Model Overview](https://huggingface.co/Qwen/Qwen3.5-2B)); **Qwen4** adds **MoE + n-gram PLE** ([Qwen4-35B-A3B README](https://huggingface.co/Qwen/Qwen4-35B-A3B)). Cards claim **llama.cpp / Ollama / Unsloth** weight support ([Qwen4 HF blog](https://huggingface.co/blog/qwen4), **Dec 2026**). **Open verification ([ORI-1](#ori-1--battleplan-native-judge-benchmark-remaining-work)):** whether **Qwen3.5-4B** weights (hybrid Gated DeltaNet, **`enable_thinking: false`**, **chat template applied**) produce **well-formed single-token Yes/No** first tokens with **sensible probability mass** in Battleplan’s **pinned** build — plus **AUROC / ECE / Brier**, latency, RAM vs **1.5B** and **2B**. **If gate fails → fallback 1.5B**.

##### Qwen3.5 & Qwen4 — verified card facts (Dec 31, 2026)

| Model | Created (HF API) | License | Arch (*verified* README) | Context | Q4_K_M GGUF (*verified* HF tree) | IFEval | MMLU-Pro | MMLU-ProX | Mode for judge numbers |
|-------|------------------|---------|--------------------------|---------|----------------------------------|--------|----------|-----------|-------------------------|
| **[Qwen3.5-0.8B](https://huggingface.co/Qwen/Qwen3.5-0.8B)** | **2026-02-28** | **Apache 2.0** | Hybrid **Gated DeltaNet**; **0.87B** weights (API); marketing cites sparse MoE — **no** `num_experts` in `config` | **262,144** | **552 MB** [bartowski](https://huggingface.co/bartowski/Qwen_Qwen3.5-0.8B-GGUF) | **52.1** | **29.7** | **34.6** (Thinking multilingual table on [2B README](https://huggingface.co/Qwen/Qwen3.5-2B)) | **Non-Thinking** rows on [0.8B/2B card](https://huggingface.co/Qwen/Qwen3.5-2B) |
| **[Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B)** | **2026-02-28** | **Apache 2.0** | **2B** LM params; layout **Gated DeltaNet → FFN** blocks — **not** separate total/active MoE like Qwen4 | **262,144** | **1331 MB** [bartowski](https://huggingface.co/bartowski/Qwen_Qwen3.5-2B-GGUF) | **61.2** / **78.6** think | **55.3** / **66.5** think | **52.3** think | **Non-Thinking** / Thinking per [README table](https://huggingface.co/Qwen/Qwen3.5-2B) |
| **[Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)** | **2026-02-27** | **Apache 2.0** | **4B** LM params; same hybrid family | **262k** native (up to **1.01M** YaRN per card) | **2873 MB** [bartowski](https://huggingface.co/bartowski/Qwen_Qwen3.5-4B-GGUF) | **89.8** | **79.1** | **71.5** | Card [Instruction Following table](https://huggingface.co/Qwen/Qwen3.5-4B); use **`enable_thinking: false`** for judge |
| **[Qwen3.5-9B](https://huggingface.co/Qwen/Qwen3.5-9B)** | **2026-02-27** | **Apache 2.0** | **9B** hybrid | **262k+** | **5883 MB** [bartowski](https://huggingface.co/bartowski/Qwen_Qwen3.5-9B-GGUF) | **91.5** | **82.5** | **76.3** | Same table family as 4B ([README](https://huggingface.co/Qwen/Qwen3.5-9B)) |
| **[Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B)** | **2026-12-03** | **Apache 2.0** | **MoE:** **35B** total / **3B** activated + **20B** n-gram embedding + **2B** MTP; 256 experts, **8+1** active ([README](https://huggingface.co/Qwen/Qwen4-35B-A3B)) | **1,048,576** | **~31.4 GB** Q4_K_M sum of 3 shards ([ggml-org](https://huggingface.co/ggml-org/Qwen4-35B-A3B-GGUF)); **~35.6 GB** single-file [bartowski](https://huggingface.co/bartowski/Qwen4-35B-A3B-GGUF) | *Image/scorecard only* on card | *Image/scorecard* | — | **`reasoning_effort="off"`** or **`enable_thinking=False`** ([README](https://huggingface.co/Qwen/Qwen4-35B-A3B)); **not** laptop CPU |

**Qwen3.5 “MoE at 2B/4B”?** Cards describe an **efficient hybrid** with “sparse Mixture-of-Experts” in **marketing**, but **Model Overview** lists fixed **2B / 4B** language-model parameter counts and **Gated DeltaNet → FFN** layer recipes — **not** Qwen4-style **routed expert counts**. Treat **2B/4B as ~2B/4B hybrid VLMs**, not **3B-active MoE** (*verified* [Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B) vs [Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B)).

**Other Qwen families on HF (not shortlist detail):** **Qwen3.6** (Apr 2026), **Qwen3.8** / **Flash-Next** (Aug 2026) — Chris API spot-check; no smaller **Qwen4** open weights yet ([Qwen4 README](https://huggingface.co/Qwen/Qwen4-35B-A3B): “open model series on its way”). **Smaller Qwen4** TBD.

**Qwen4-35B-A3B hardware (*secondary*):** **~31–36 GB** on-disk Q4; **VRAM** likely **≥24 GB** class for GPU offload, **not** practical for **16 GB RAM laptop CPU** (*estimate*; blog shows **H100** recipes — [Qwen4 blog](https://huggingface.co/blog/qwen4)). Optional **high-end** tier only.

##### Prior-generation & alternates (abbreviated; pass 1 retained)

| Model | Q4_K_M | IFEval (non-think proxy) | MMLU-Pro (proxy) | License |
|-------|--------|--------------------------|------------------|---------|
| **Qwen2.5-1.5B-Instruct** (**fallback F0**) | **940 MB** | **42.5** | **28.5** | Apache 2.0 |
| Qwen3-1.7B-Instruct | *no bartowski Q4 pinned* | **74.0** (SmolLM3 compare) | — | Apache 2.0 |
| Qwen2.5-7B-Instruct | **4466 MB** | **71.2** | **56.3** | Apache 2.0 |
| SmolLM2-1.7B / Phi-4-mini / Llama 3.2 / Gemma / Inkling | per pass 1 | per pass 1 | per pass 1 | mixed |

Full pass-1 rows remain valid for non-Qwen candidates; **Inkling** still **excluded** (laptop-infeasible MoE multimodal).

**Calibration:** No invalidation logprob studies on these checkpoints ([GPT-4 calibration](https://arxiv.org/pdf/2303.08774.pdf) Fig. 8 — *verified primary* for RLHF hurting calibration only).

##### Effective bundle tiers (**20-A′** approved)

| Tier | Model | Non-thinking IFEval / MMLU-Pro (*primary card*) | Posture |
|------|-------|--------------------------------------------------|---------|
| **Default** | **[Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)** | **89.8** / **79.1** | **APPROVED 20-A′** — **`enable_thinking: false`**; ship after **ORI-1** gate |
| **Lighter** | **Qwen3.5-2B** | **61.2** / **55.3** | Bundled alternate / settings (**~1.3 GB** Q4) |
| **Fallback** | **Qwen2.5-1.5B-Instruct** | **42.5** / **28.5** | If ORI-1 fails or low-RAM (**~940 MB** Q4) |
| **Optional** | Qwen3.5-0.8B / 9B | per card | Settings |
| **Workstation** | **Qwen4-35B-A3B** | Scorecard image | **G2-high**; **not** laptop |

*History:* Prior **20-A** (**1.5B** default, ~4:01 PM ET) **superseded** by **20-A′** (~4:09 PM ET + re-confirmation).

**Verified vs secondary:** **Verified primary** = scores and architecture bullets copied from [Qwen3.5-0.8B/2B/4B/9B](https://huggingface.co/Qwen) README HTML tables, [Qwen4-35B-A3B README](https://huggingface.co/Qwen/Qwen4-35B-A3B), HF API `license`/`createdAt`, bartowski/ggml-org **file sizes**; Chris approval timestamps. **Secondary** = CPU tokens/s, laptop RAM fit for Qwen4, interpreting 4B table as non-thinking-equivalent without separate row; **ORI-1** outcomes on Yes/No token mass.

---

### Decision 21 — Local model runtime: Docker container-per-model?

**Status:** **Not approved** — architecture requirement from Chris (owner), **Dec 31, 2026, ~4:27 PM ET**.

**PR placement:** **Follow-up** after the current gap-closure PR — **not** in scope for the four-gap PR. Rationale: invalidation judge stays **shadow-only** until **ORI-1**; gap plan may ship a **minimal** judge path (**Decision 15** loopback / `node-llama-cpp`) first. **D21** is the target runtime for the **fleet** once Chris approves.

#### Requirement (Chris, paraphrased)

Local models — starting with **[Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)** for **invalidation** (**20-A′**), later more **specialized** models — run in **Docker**, **one specialized model per container**. Battleplan must:

1. **Ensure Docker is available** — detect **Docker Desktop** / Engine; guide or install with **explicit user consent** if missing.
2. **Control Docker programmatically** — create/start/stop containers, **health** monitoring, surface status in the app so the user can **manually turn individual local models on or off**.

**Chris dev reference:** **Windows** host + **WSL2** + **Ubuntu 24**; shipping surface **Electron 35** desktop.

#### Target architecture (container-per-model)

| Layer | Design |
|-------|--------|
| **One container = one model role** | e.g. `battleplan-judge-invalidation-qwen35-4b`, future `battleplan-assistant-openscad-…` — **not** one mega-container with every GGUF |
| **Image** | **Pinned** `llama.cpp` **server** image (digest in registry) matching **ORI-1** / Battleplan’s validated build; env vars for chat template / `enable_thinking` policy |
| **Weights** | **Bind-mount or named volume** `battleplan-models-cache` → container `models/` (GGUF from first-run download or registry URI); **SHA-256** in app registry |
| **Network** | **`127.0.0.1` only** — publish `llama-server` port to loopback (e.g. `127.0.0.1:18xxx` per container); **no** LAN exposure by default |
| **Resources** | `mem_limit` / CPU quota per container; optional **`--gpus all`** (or device request API) when GPU judge enabled |
| **API to Battleplan** | **Loopback HTTP** (`/completion` logprobs) — aligns with **Decision 15-A**; optional thin **MCP** wrapper **outside** the container talks HTTP inward (**15-B**) |
| **Sidecar** | Gap-plan **`decision-judge`** becomes **orchestration client** + HTTP to container(s), not necessarily the process hosting weights |

**Lifecycle (main process owns):**

```text
pull image (if stale) → create container (registry spec) → start → wait health → route traffic
  → user off / idle timeout → stop (optional remove) → restart policy on crash (unless user disabled)
```

| Phase | Behavior |
|-------|----------|
| **Pull** | On registry `image_digest` change or missing local image |
| **Create** | Fixed name prefix `battleplan-local-*`; labels `battleplan.model_id`, `battleplan.role` |
| **Health** | HTTP `GET /health` or lightweight completion probe; mark **degraded** if RAM thrash / OOM |
| **Idle shutdown** | Configurable minutes without judge calls → **stop** container (weights stay on volume) |
| **User toggle** | **Off** = stop + do not auto-start on next invalidation until user turns **On** |

**GPU (Windows / WSL2):** Docker Desktop **WSL2 backend** + [GPU support in WSL](https://docs.docker.com/desktop/features/gpu/) — typically **NVIDIA** drivers on Windows, **WSL2 distro** sees GPU when Desktop passes it through. **CPU-only** path remains default for laptops. Treat GPU availability as **runtime probe** (`nvidia-smi` in container or llama.cpp GPU build flag), not assumed.

**Model / container registry (app config):**

```json
{
  "local_model_registry": [
    {
      "registry_id": "invalidation-judge-default",
      "role": "invalidation_judge",
      "judge_model_id": "Qwen/Qwen3.5-4B",
      "container_image": "ghcr.io/coincatcher/battleplan-llamacpp-server:…",
      "image_digest_pin": "sha256:…",
      "gguf_volume": "battleplan-models-cache",
      "gguf_path_in_volume": "Qwen3.5-4B-Q4_K_M.gguf",
      "loopback_host": "127.0.0.1",
      "loopback_port": 18041,
      "enabled": true,
      "user_stopped": false,
      "resource_limits": { "memory_mb": 6144, "cpus": 4 },
      "gpu": "optional",
      "idle_stop_minutes": 30
    }
  ]
}
```

Merge **per-project** overrides into `project_config.local_ai_fleet[]` (**roadmap** below) — same schema + `pinned_in_repo` adapters later.

#### Docker detection and install

| Detection | Mechanism |
|-----------|-----------|
| **CLI** | `docker version` / `docker info` (exit 0, Server section present) from Electron **main** |
| **Engine API** | `//./pipe/docker_engine` (Windows named pipe) or `unix:///var/run/docker.sock` (Linux/WSL2) — same check **dockerode** uses |
| **Desktop vs Engine-only** | Parse `docker info` for **Docker Desktop** context vs raw **docker-ce** on Linux |

**Install / enable paths (user consent required — Battleplan must not silently install without approval):**

| OS | Options (*verify URLs/commands at implementation time*) |
|----|-----------------------------------------------------------|
| **Windows** | **winget install Docker.DockerDesktop**; or open [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/) installer; ensure **WSL2** feature + backend enabled |
| **macOS** | **brew install --cask docker**; or Docker Desktop `.dmg` |
| **Linux** | Distro **apt** `docker.io` / Docker’s [apt repo](https://docs.docker.com/engine/install/ubuntu/); or [get.docker.com](https://get.docker.com/) script — Chris **Ubuntu 24** in WSL may use Engine inside distro while Desktop owns integration |

**Licensing (*verify primary*):** [Docker Subscription Service Agreement](https://www.docker.com/legal/docker-subscription-service-agreement/) — **Docker Desktop** may require a **paid subscription** for **large enterprises** (historically **>250 employees** or **>$10M** revenue thresholds; terms change — **re-check** before shipping an installer flow). **Docker Engine** (CLI-only on Linux) has different terms. Document in UI: “Docker is a third-party product; your org may need a license.”

**Fallback when Docker unavailable:**

| Fallback | Behavior |
|----------|----------|
| **F1** | **Native** pinned **`llama-server`** / **`node-llama-cpp`** in main (current gap-plan path) |
| **F2** | **Judge disabled** — invalidation fence ingest **audit-only**; **shadow off**; prompt user to install Docker or enable native path |
| **F3** | **Ollama** external (user-managed) if detected — reuse **Decision 16** optional path |

#### Programmatic control — options

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **21-A** | **[dockerode](https://github.com/apocas/dockerode)** in Electron **main** — create/start/stop/inspect/logs via **Engine API** | Typed API; streams logs; health via `inspect.State`; no shell parsing | Must handle **Windows pipe** vs Unix socket; version skew with Engine |
| **21-B** | **Shell `docker` CLI** from main (`execFile`) | Matches admin docs; easy bootstrap | Fragile parsing; quoting; harder log streaming; security footguns |
| **21-C** | **`docker compose`** per fleet file checked into repo or generated in app data | Declarative multi-service; good for dev | **Compose v2** lifecycle less granular for **per-model on/off** toggles; file sync |
| **21-D** | **Hybrid** — **compose** (or templated YAML) defines **image + volumes**; **dockerode** for **start/stop/health/toggle** per container name | Reproducible specs + fine UI control | Two code paths to test |

**Recommendation:** **21-A** for v1 fleet control (matches Chris “spin up, monitor, list, on/off”); optionally generate compose from registry for **power users** (**21-D** later). **Avoid 21-B** except one-shot `docker version` smoke test. **Image definitions** may live as Battleplan-maintained Dockerfiles (pinned llama.cpp commit).

#### UI — options

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **21-UI-A** | **Settings → Local models** — master list: name, role, on/off, health, CPU/RAM, last use, **View logs** | Discoverable; matches Docker Desktop mental model | Another settings surface |
| **21-UI-B** | **Orchestration / Analyze tab** strip — only models relevant to gap-audit + invalidation | Contextual | Easy to miss install Docker CTA |
| **21-UI-C (recommended)** | **Settings → Local models** (full registry + install Docker wizard) **+** compact **status chips** on project **Orchestration** tab when a run needs a stopped model | Balance discovery and context; distinct from **23-B** Decisions tab |

**Per-row controls:** toggle **Enabled**, **Start now / Stop**, link to **Docker install status**, show **pinned image digest**, **GGUF hash**, **loopback URL** (read-only), **last health check**.

#### Decision summary

| Sub-decision | Recommendation |
|--------------|----------------|
| Runtime topology | **Container-per-model** + shared **model volume** |
| Battleplan ↔ inference | **Loopback HTTP** to `llama-server` (**Decision 15-A**); MCP optional wrapper |
| Control plane | **dockerode** (**21-A**) |
| Docker missing | Detect → consent-based install → else **F1** native or **F2** disabled |
| UI | **21-UI-C** |
| This PR | **Follow-up** — not gap-closure scope |

**Open verification:** Docker Desktop **silent install** enterprise policies; **Electron packaged** app invoking **winget**; **WSL2** distro binding when Battleplan runs on Windows but Engine is in Ubuntu.

---

### Decision 22 — Decision blast radius for auto-inferred ledger rows?

**Status: APPROVED** — Chris **Option 22-A**, **Dec 31, 2026, ~4:49 PM ET**; confirm token **`BATTLEPLAN_DECISION_CONFIRM_REQUEST`** **~10:22 PM ET**. Implements **[approved Decision 2-B](#decision-2--done-fallback-auto-activate-extracted-entries)** for system-inferred rows. **22-D** deferred **~10:21 PM ET** → [local agents](#deferred--follow-up-pr-local-agents).

#### Problem (Chris)

Users mix **voice** and **typing**; **after-the-fact** DONE scanners can misread casual chat. A live agent would clarify ambiguity; the risk is **transcript replay** inferring a binding rule from stale or hedged language (e.g. user says “yes, add Google sign-in”, then ten messages later “actually hold off on Google until after launch” in passing).

**Two clarification modes (agent contract, live task — not only scanner):**

| Mode | Purpose |
|------|---------|
| **(1) Request clarification** | Disambiguate the **user’s ask** before work proceeds |
| **(2) Decision-confirm step** | Agent restates a **suspected new project/delivery rule**: “I think this is a new rule: *X*. Record it?” Human **yes** → formal ledger entry, **`decided_by: human`** — **skips D22 scoring** |

#### Agent contract — `BATTLEPLAN_DECISION_CONFIRM_REQUEST` (APPROVED)

Chris **Dec 31, 2026, ~10:22 PM ET**. **Supersedes** fenced **`decision-confirm-request`** JSON — same plain-line style as **`BATTLEPLAN_RULE_CONFLICT`** / **6-T** tags.

Emit **before** **`BATTLEPLAN_DECISION`** when the agent believes a durable rule was introduced (live **decision-confirm** step). Parser: token on **own line**; following lines **`KEY: value`** (single line each).

```text
BATTLEPLAN_DECISION_CONFIRM_REQUEST
RULE: Do not ship Google sign-in until after public launch.
RULE_TYPE: project
SCOPE: project
EFFECTIVE_FROM:
EFFECTIVE_UNTIL:
RATIONALE: User said hold off on Google SSO until after launch in message …
```

| Line | Required | Values |
|------|----------|--------|
| **`BATTLEPLAN_DECISION_CONFIRM_REQUEST`** | yes | Own line, exact spelling |
| **`RULE:`** | yes | Proposed rule text (human-readable) |
| **`RULE_TYPE:`** | yes | `graph` \| `project` \| `epoch` (**9 F′**) |
| **`SCOPE:`** | yes | `project` \| `graph:<graph_id>` \| `task:<task_id>` (simple string; no JSON) |
| **`EFFECTIVE_FROM:`** | no | `MAJOR.MINOR` (patch **0**) or empty = open |
| **`EFFECTIVE_UNTIL:`** | no | `MAJOR.MINOR` or empty = open |
| **`RATIONALE:`** | no | One-line evidence / source phrasing |

Agent **echoes** **`RULE_TYPE`** + **`SCOPE`** (and version window) so Chris can correct before **Record**. On human **yes** → **`BATTLEPLAN_DECISION`** with **`DECIDED_BY: human`**. **No 22-A score** on that path.

**D22 scoring applies only to `decided_by: system`** rows from: DONE fallback scan, grilling Q&A pairing, free-text inference — not **`BATTLEPLAN_DECISION`** or human-confirmed rules.

#### Deterministic signal table (starting weights — configurable)

Reuse **[Gap 1](#gap-1--llm-blast-radius-tier-client-side-gate--on-demand-llm)** engine shape: per-signal **`weight`**, **`cap`**, optional **`forcing`** (like `mandatory_llm`), `weighted_sum / max_possible_sum` ratio, merge helpers in **`decision-blast-radius-config.ts`** (new) + **`decision-blast-radius.ts`**.

| Signal `id` | Weight | Cap | Forcing | Fires when (summary) |
|-------------|--------|-----|---------|----------------------|
| `source_formal_token` | **0** | — | no | **`BATTLEPLAN_DECISION`** ingest (route **`active`** — should not reach scorer) |
| `source_clean_qa_match` | **1** | — | no | Grilling question + unambiguous user answer pairing |
| `source_free_text_inference` | **3** | — | no | Inferred rule from free-form chat without confirm fence |
| `input_mode_voice` | **1** | — | no | Source user message `input_mode: voice` (if metadata missing → **`unknown`** + config default treat-as-voice flag) |
| `input_mode_typed` | **0** | — | no | `input_mode: typed` |
| `hedge_lexicon` | **2** | — | no | `maybe`, `I guess`, `for now`, `probably`, `?` in evidence span |
| `later_reversal` | **3** | — | **yes** | Same topic keywords + negation later in transcript (`hold off`, `don't`, `actually`, `scratch that`) |
| `scope_task` | **0** | — | no | Inferred `scope.kind` task-local |
| `scope_graph` | **1** | — | no | Graph scope |
| `scope_project` | **3** | — | **yes** | Project / wide policy |
| `absolute_rule_language` | **2** | — | no | `never`, `always`, `must not`, `only` |
| `downstream_reach` | **3** | **40** | no | Dependent briefs sharing keywords/paths (reuse brief blast-radius grep reach) |
| `high_risk_area` | **3** | — | optional **forcing** | Hit configurable list: auth, payments, schema, deps, licensing, public API |
| `ledger_overlap_contradict_human` | **3** | — | **yes** | Overlaps active entry; **contradicts** `decided_by: human` decision |
| `no_version_window` | **1** | — | no | Project-scope rule with no `effective_until_version` / expiry |

**Schema note:** extend message metadata with **`input_mode?: 'voice' | 'typed' | 'unknown'`** when the host/client can supply it.

**Outcomes by ratio** (defaults — tunable with **Decision 8** layering):

| Ratio of `weighted_sum / max_possible` | Forcing fired? | Ledger status |
|----------------------------------------|----------------|---------------|
| **&lt; 30%** | no | **`active`** (`decided_by: system`) |
| **30–60%** | no | **`active`** + **notice** banner + **one-click revert** to `pending_confirm` / revoke |
| **&gt; 60%** | — | **`pending_confirm`** |
| any | **yes** | **`pending_confirm`** (or immediate **`pending_confirm`** queue row) |

Store breakdown on entry: `decision_blast_radius_score`, `decision_blast_radius_signals[]` for Orchestration trace + project **Decisions** tab (**23-B**).

#### Interaction with **Decision 9** and **Decision 13**

| Mechanism | Interaction |
|-----------|-------------|
| **D9 World changed (F′)** | Default clears **epoch** rules only; **`pending_confirm`** stale-dismiss (**D2**). **Graph/project** rules remain unless danger wipe or **D13** targets them. |
| **D13 invalidation** | Applies to **binding** `active` rows (human or system). A **`pending_confirm`** inferred row is **not binding** until promoted — **D13** does not apply until **active**. Agent **`decision-invalidations`** can still target a wrongly **active** low-score row after the fact. |
| **Human promotion** | User accepts **`pending_confirm`** → `active`, optionally `decided_by: human` on confirm — future changes require normal ledger edit / supersede. |

#### UI and config

| Surface | Content |
|---------|---------|
| **Orchestration tab** | [**Form**](#8-orchestration-tab--scoring_config-form-ux-approved) for **`scoring_config.json`** (**8-A′′′**, ~10:34 PM ET) — not raw JSON |
| **Project Decisions tab** (**23-B**) | Row badge: **Inferred · score 42%** / **Pending confirm** / **Confirmed**; signal breakdown; **Revert** for notice-tier rows; triage copies in drawer **Pending decisions** tab |
| **Fallback defaults** | Scorer npm package + `brief-blast-radius-config.ts` / `decision-blast-radius-config.ts` when repo file absent |

#### Tests (when implemented)

- Unit: **later_reversal** — “add Google sign-in” then “hold off on Google until launch” → forcing → `pending_confirm`.
- Unit: **hedge + voice** — raises ratio into **notice** band without forcing.
- Unit: **formal block** path bypasses scorer (handed to D2 human/active).
- Unit: **ledger_overlap_contradict_human** → forcing.
- Integration: DONE scan → scored row → dispatch omits `pending_confirm`; notice-tier row shows revert affordance.

#### Options

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **22-A (APPROVED)** | Full **signal table** + **tiered outcomes** + **`BATTLEPLAN_DECISION_CONFIRM_REQUEST`** | Matches Chris risk model; configurable; reuse Gap 1 engine patterns | More UI + config; tune weights on real transcripts |
| **22-B** | **Binary** — ratio above single threshold → `pending_confirm`, else `active` | Simple to explain | Loses “active with notice” middle tier; more false binds or more friction |
| **22-C** | **No scoring** — all system-inferred → `pending_confirm` | Safest | Same as **Decision 2-C**; adoption friction |
| **22-D (deferred — local agents PR)** | **22-A** + local **Qwen3.5-4B** **shadow** pass: “is this transcript span actually a decision?” (logprobs); **never** changes status | Research for ORI-style tuning | **Not** gap-closure scope (~10:21 PM ET Chris) |

**Concrete scenarios (per option):**

- **22-A:** DONE scan infers project rule “only PostgreSQL in prod” from typed grilling Q&A with no hedge — ratio **~15%** → **`active`**. Same project, voice “maybe we should use Postgres only?” with later “scratch that, SQLite is fine for now” → **later_reversal** forcing → **`pending_confirm`** without binding dispatch.
- **22-B:** Identical reversal transcript — if ratio **&gt; 50%** gate, **`pending_confirm`**; if scorer weights reversal lower than **22-A**, might wrongly stay **`active`** (no notice tier).
- **22-C:** Every DONE grilling extraction → **`pending_confirm`** even for crisp fenced-adjacent Q&A — user must click confirm on “use MIT license for new deps” despite explicit typed yes/no.
- **22-D:** **22-A** routes reversal to **`pending_confirm`**; shadow judge logs **`P(is_decision)=0.12`** on a casual joke message that falsely triggered `source_free_text_inference` — telemetry for tightening lexicon, **status unchanged**.

**Recommendation:** **22-A** (**approved** for gap-closure PR). **22-D** preserved for [local agents follow-up](#deferred--follow-up-pr-local-agents) only. **Binding with approved D2-B:** confirmed/formal → **active**; inferred → **22-A**.

**PR placement:** **22-A** with **Gap 2** ledger extract (**D2-B**). **No 22-D** in this PR.

---

### Decision 23 — Where do decisions surface in the app UI?

**Status: APPROVED** — Chris selected **Option B**, **Dec 31, 2026, ~4:52 PM ET**; **amended** **~4:56 PM ET** (tabbed **Needs attention** drawer). Binds **[Gap 3](#gap-3--ledger-ui-edit--revoke--supersede--decision_conflict-queue)** and **[Gap 1](#gap-1--llm-blast-radius-tier-client-side-gate--on-demand-llm)** approval UI (**4-A′**).

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **23-A** | Keep **everything** on **task Analyze tab → Decisions** (extend current read-only list) | Least new chrome; smallest diff | Project-wide rules buried inside a task; poor home for conflict queue and bulk reset |
| **23-B (APPROVED, amended)** | Same three layers; drawer tabs **Approvals** \| **Conflicts** (**`BATTLEPLAN_RULE_CONFLICT`**) \| **Pending decisions** | Single inbox entry point | Tab routing + three queue implementations in one shell |
| **23-C** | **Global modal only** — single overlay for all decision work | One entry point | Modal overload; hard to browse full ledger history |

**Amendment rationale (~4:56 PM ET):** one badge and one drawer avoid splitting attention across multiple counters; tabs preserve separate mental models (orchestration approvals vs ledger conflicts vs inferred decisions).

**Concrete scenarios (per option):**

- **23-A:** Chris opens task **“Add OAuth”** Analyze tab to find the project rule “no Google until launch” — it is mixed with task-only grilling noise; he never sees **`pending_confirm`** from another task’s DONE scan.
- **23-B:** Agent emits **`BATTLEPLAN_RULE_CONFLICT`** on “use PostgreSQL only” + **`REVIEW_BRANCH:`**; **Needs attention** **1** → **Conflicts** → merge review branch. Gap-audit rewrite → **Approvals** (**4-A′**).
- **23-C:** Chris needs to edit a ledger row and resolve a conflict — same fullscreen modal stacks both flows; loses graph context.

**Tab counts (layer 3):**

| Tab | Rows |
|-----|------|
| **Approvals** | Held **brief** / **structural** gap-audit changes past threshold (**4-A′**) |
| **Conflicts** | Pending **`rule_conflict`** from **`BATTLEPLAN_RULE_CONFLICT`** (**3-A** / **D3**) |
| **Pending decisions** | **`pending_confirm`** (**22-A**), agent invalidations awaiting review (**13**), notice-tier revertible rows |

**`needsAttentionCount`** = sum of tab counts (dedupe shared ids). **Not** separate badges per tab.

**Recommendation:** **23-B** (**approved**, amended). Implement in **Gap 3** (+ **Gap 1** Approvals data) per [commit breakdown](#commit-breakdown-gap-3).

---

### Decision 24 — Deterministic UI-level automated test harness?

**Status: APPROVED** — Chris **Option B** (**24-B**), **Dec 31, 2026, ~5:02 PM ET** (lean); **CI cadence on `develop`**, **~10:00–10:02 PM ET** (**supersedes** open “when approved” / **24-P-B** as the **`develop`** merge gate — see [CI section](#d24-b-ci--develop-gate-approved)). **[Decision 5-A](#decision-5--e2e-test-seam-on-localengine)** remains in-memory engine proof. **Reject 24-C** (WDIO).

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **24-A** | **Playwright `_electron.launch`** under **`xvfb`** in CI | Real `IpcRepository` + on-disk `FileRepository` | **APPROVED** in **same job** as **24-B** (~10:30 PM ET) — [xvfb](#d24-xvfb-electron-perf-in-ci-approved) |
| **24-B (APPROVED)** | **Playwright against Angular in Chromium** (**browser test mode**, `?battleplanTest=1`) — **mock** all externals; **fail on `pageerror` / console `error`** | Fast, deterministic, reuses `playwright/` + IndexedDB seed; official Playwright container | **Does not** cover real Electron file I/O, native dialogs, or `electron/main.ts` handlers |
| **24-C** | **WebdriverIO + `wdio-electron-service`** | Theoretical first-class Electron hooks | Ecosystem smaller than Playwright here; service maturity / API-mock story **weaker** than rolling 24-B; new stack beside existing `@playwright/test` **1.65** |

**Scenarios (per option):**

- **24-A:** CI launches Battleplan.exe/.AppImage, marks task **A** DONE, waits for native gap-audit host — needs live Cursor or deep main-process mocks anyway.
- **24-B:** Headless Chromium opens `http://127.0.0.1:4200/?battleplanTest=1`, seeded fixture project **A→B**, scripted fake Cursor replies; user clicks **Needs attention → Approvals → Approve**; assert **B** dispatch prompt matches **`rules`/`applicable`** output for fixture context (contains **A**’s binding `decision_id`); zero `pageerror`.
- **24-C:** Same as 24-B but WDIO config — team maintains two browser drivers.

**24-B gap:** Browser-only specs do not execute real **main-process fs** or OS dialogs. **Mitigation:** heuristics + Vitest IPC contracts **and** **24-A** Electron specs under **`xvfb`** in the **same** CI job (~10:30 PM ET).

#### Repo investigation (renderer bridge, persistence, externals)

**Electron bridge (desktop):** `electron/preload.ts` exposes generic `window.battleplan`:

| Surface | Role |
|---------|------|
| `isElectron: true`, `platform` | Feature gating (`isElectronApp()` in `src/app/data/electron-bridge.ts`) |
| `invoke(channel, …args)` | All privileged I/O |
| `on(channel, listener)` | Main → renderer push (`update:*`, `menu:*`) |

**IPC channels to mock if faking desktop** (from `electron/main.ts` + renderer callers): all `repo:*` (mirror `IpcRepository`), `config:read` / `config:write`, `project:export` / `project:import` (dialogs), `update:install` / `update:check`, `shell:openExternal`, `agent:testConnection`, `agent:listModels`, `agent:fetchStatistics`, `menu:sync-state`, `menu:rebuild`; push channels `update:available`, `update:status`, `update:progress`, `menu:action`, `menu:open-project`, `menu:theme`.

**Persistence abstraction:** `BattleplanRepository` (`src/app/data/repository.ts`) — shared by **`LocalEngine`**. Implementations:

| Implementation | When | Notes |
|----------------|------|-------|
| **`IpcRepository`** | `window.battleplan` present | Delegates every method to `repo:*` IPC; main uses `electron/file-repository.ts` on disk under Battleplan workspace |
| **`IdbRepository`** | Plain browser (`createBattleplanRepository()` in `repository-factory.ts`) | **Still maintained** — IndexedDB `battleplan` DB + per-project blobs; `gitMirror` in-memory `Map` for `readGitMirrorFile` / `writeGitMirrorFile`; embeds `task_graphs_document` / `decision_ledger_document` on project row |
| **`MemoryRepository`** | **Vitest only** today | Defined in `src/app/data/local-engine.test.ts` (Gap 4 plans extract to `memory-repository.ts`) — in-memory maps; implements full interface including ledger + git mirror stubs |

**App preferences:** Electron → `config:read` / `config:write`; browser → `localStorage` keys (`battleplan-cursor-api-key`, `battleplan-github-pat`, `battleplan-current-project`, etc.) via `app-preferences.service.ts`.

**`BattleplanApi`** (`battleplan-api.service.ts`) constructs `LocalEngine(createBattleplanRepository(), new BrowserCursor(…))` — no injectable seam yet; UI tests need **test bootstrap** or **route mocks** for Cursor.

**Repository methods the harness must seed / observe** (load-save path):

- Projects: `saveProject`, `getProject`, `listProjects`, `deleteProject`
- Tasks: `saveTask`, `saveTasks`, `getTask`, `listTasks`, `deleteTask`
- Messages: `listProjectMessages`, `listTaskMessages`, `saveMessage`
- Outputs: `getCodeOutput` / `saveCodeOutput` / `clearCodeOutput`, research variants
- Agents / usage: `listProjectAgents`, `saveProjectAgents`, `getAgentUsageLedger`, `saveAgentUsageLedger`
- UI state: `getProjectUiState`, `saveProjectUiState`
- Pending: `listPendingChanges`, `savePendingChanges`
- Artifacts: `listArtifacts`, `saveArtifact`
- Graphs / ledger: `readTaskGraphsDocument`, `writeTaskGraphsDocument`, `taskGraphsFileExists`, `readDecisionLedgerDocument`, `writeDecisionLedgerDocument`
- Git mirror (browser: RAM): `writeGitMirrorFile`, `readGitMirrorFile`, `ensureLocalWorkspaceLayout`, `stageUpstreamInputsForTask`

**External inputs to mock for deterministic UI runs:**

| Kind | Source | Mock strategy (24-B) |
|------|--------|----------------------|
| **Cursor Cloud** | `BrowserCursor` → `fetch('https://api.cursor.com/v1/…')` | `page.route` state machine: `createAgent`, `createRun`, `getRun`, `streamRun*`, `listRuns`, artifacts — replay fixture JSON; capture `prompt.text` for assertions |
| **GitHub REST** | `LocalEngine` git-backed sync (when project has `repo_url` + PAT) | Route `https://api.github.com/**` or use fixture projects **without** live sync in v1 UI test |
| **Agent connection probes** | `AgentConnectionService` → IPC or `runAgentConnectionTest` | Return canned `ok` in test mode; skip LocalLLM desktop-only paths |
| **Desktop-only** | Update check (`api.github.com` releases), `dialog.showOpenDialog`, `shell.openExternal` | N/A in 24-B (browser path) |
| **Time / ids** | `LocalEngine` ctor `now()`, `newId()` defaults `Date` / `crypto.randomUUID` | Test providers: fixed clock + monotonic ids |
| **Timers** | Cursor run polling / `scheduleCursorGetRun` | Fake client returns terminal runs immediately; optional `page.clock` for UI timers |

#### 24-B design — full mock boundary (recommended)

**Recommendation:** **Hybrid** already aligned with repo conventions:

1. **`?battleplanTest=1`** (or `environment.e2e`) read in `main.ts` / `app.config.ts` to register **test providers**: `ScriptedCursorClient` (implements `CursorClient`), optional `now` / `newId` overrides if `BattleplanApi` is refactored to accept factory (small DI change in follow-up PR).
2. **IndexedDB + localStorage seed** — extend `playwright/helpers/seed-mindmap.ts` / `e2e/seed-indexeddb.ts` with orchestration fixture (`project`, tasks **A**/**B**, `graph_orchestration`, messages, `decision_ledger_document`, agents).
3. **`page.route('https://api.cursor.com/**')`** — backup / default until DI lands; script multi-step gap-audit (host reply with `auto-amendments` + High hold, then optional `blast-radius-llm-ratings`).
4. **Do not** fake `window.battleplan` in 24-B — use native **`IdbRepository`** path (simpler than emulating 30+ IPC channels).

**Assertions:**

- Selectors: add **`data-testid`** on **Needs attention** badge, drawer tabs, approval rows, primary actions (mindmap today uses classes like `.map-node[data-node-id]` — gap-audit test should introduce testids per **4-A′** / **23-B** UI).
- **Fail on** `page.on('pageerror')` and on `console` `error` (allowlist known benign warnings if any).
- Optional **`window.__BATTLEPLAN_TEST_EVENTS__`** queue fed by engine/trace (`graphOrchestrationTraceLog` or thin test hook) for “B dispatched with decision id X” without scraping Cursor mocks.
- **Artifacts:** `trace: 'on-first-retry'`, screenshot on failure (existing Playwright config pattern).

**First UI test scenario (target spec):**

1. Seed fixture: orchestration scope tasks **A** (DONE) → **B**; ledger contains binding decision on **A**; `startGraphOrchestration` state `gap_audit.in_flight`.
2. Play scripted Cursor: gap-audit host message with **Low** timebox `patch_node` on **B** + **High** goal patch (matches Gap 4 integration fixture).
3. UI: **Needs attention** badge **1** → drawer **Approvals** → collapsed row summary → **Approve**.
4. Assert: **B** receives dispatch (`ScriptedCursorClient` last `createAgent` / `createRun` prompt contains decision id); no console errors.

#### D24-B CI — `develop` gate (APPROVED) {#d24-b-ci--develop-gate-approved}

Chris **Dec 31, 2026, ~10:00–10:02 PM ET**. Runs on **every** update to **`develop`** (**push** to `develop`, including direct commits and **merged PRs**). **Supersedes** earlier doc that kept **`npm run verify`** as the only gate and treated **24-P-B** / **24-A** Electron as undecided PR cadence — for **`develop`**, this workflow **is** the approved merge gate (lint + heuristics + unit + **24-B** Playwright).

| Piece | Rule |
|-------|------|
| **Workflow file** | **New** `.github/workflows/test-develop.yml` (repo today: `release-desktop.yml`, `release-desktop-reusable.yml`, `tag-desktop-release.yml` only) |
| **Trigger** | **`push` to branch `develop` only** — **after merge** (direct commits + merged PRs). **No** `pull_request` workflow (Chris **~10:02 PM ET**) |
| **Runner** | `ubuntu-latest` |
| **Container** | **`mcr.microsoft.com/playwright:v1.65.1-noble`** (pin **with** `@playwright/test` **1.65.x** in `package.json` — bump image tag and devDependency together) |
| **Steps** | `actions/checkout` → `setup-node` → **`npm ci`** → **lint** + **[Electron heuristics](#electron-responsiveness-heuristics)** + **unit** → **`xvfb-run` + Playwright** (browser **24-B** **and** **24-A**-style **`_electron.launch`** perf/NFR-1 specs — [xvfb policy](#d24-xvfb-electron-perf-in-ci-approved)) → upload Playwright **HTML report** + **traces** |
| **Secrets / network** | **Test job:** no secrets (mocked **24-B**). **Failure dispatch job:** GitHub Actions secret **`CURSOR_API_KEY`** (proposed name) — Cursor Cloud Agent API key; repo **Settings → Secrets and variables → Actions**; workflow reads secret only in `if: failure()` step/job |
| **`test-branch.yml`** | **Identical test job** (including **`xvfb` Electron perf**) on **`push` → `cursor/ci-fix-*`** per [**b2**](#d24-b-test-branch-gate-approved) |

**Local / agent:** **`npm run verify`** (build + `test:local` + coverage) remains the Battleplan agent commit gate per **`AGENTS.md`**; **`develop`** additionally requires the GitHub workflow green after merge.

#### D24 — xvfb Electron perf in CI (APPROVED) {#d24-xvfb-electron-perf-in-ci-approved}

Chris **Dec 31, 2026, ~10:30 PM ET**. **Closes** open question: separate nightly vs same job.

| Rule | Detail |
|------|--------|
| **Where** | **Same CI job** as lint/unit/browser Playwright in **`test-develop.yml`** and **`test-branch.yml`** — **not** a separate nightly workflow |
| **How** | Playwright container (**`mcr.microsoft.com/playwright:v1.65.1-noble`**) + **`xvfb-run`** (or equivalent) to run **24-A**-style Electron specs (`_electron.launch`, real main process / IPC where configured) |
| **Scope** | NFR-1 / **H1–H16** perf and responsiveness checks that require Electron — **blocking** on **`develop`** and **`cursor/ci-fix-*`** like the rest of the suite |
| **Supersedes** | Prior “optional / nightly / not blocking develop” wording in this plan |

#### D24-B CI failure — AUTO-DISPATCH (APPROVED) {#d24-b-ci-failure--auto-dispatch-approved}

Chris **Dec 31, 2026, ~10:05 PM ET** (merge/gate policy **~10:07 PM ET**). When **`test-develop.yml`** fails (lint, heuristics, unit, or Playwright), a **follow-up step or job** with **`if: failure()`** calls the **Cursor Cloud Agent API** to launch a **fix agent**.

| Piece | Rule |
|-------|------|
| **Base ref** | Branch from **`develop`** at the **failing commit SHA** (`github.sha` on the failed run) |
| **Prompt payload** | Failing step name(s), failed test names (Vitest/Playwright), **log excerpt** (size-capped), link to GitHub Actions run, links to uploaded **Playwright HTML report + traces** artifacts |
| **Setup** | Document in repo (e.g. `docs/CI_DEVELOP.md` or README): create Cursor API key, add **`CURSOR_API_KEY`** to Actions secrets; workflow must not log the secret |
| **Loop guard** | **Max 2** automatic fix dispatches per **failure lineage** — track via git commit trailer **`Battleplan-Fix-Attempt: <n>`** (and/or label) plus stable **`Battleplan-Failing-Sha: <sha>`** on fix commits; at **`n ≥ 2`**, workflow **does not** dispatch again |
| **Battleplan UI** | **Needs attention** drawer row **“develop is red”** — status: **fix agent running** \| **attempts exhausted — needs you** \| (clears when **`develop` CI** green). Links to failing run, artifacts, and active fix agent session when known. Extends **23-B** badge/drawer (new queue or dedicated row kind — implementation detail) |
| **In-flight policy** | **c1 (APPROVED ~10:07 PM ET):** no second fix **dispatch** while a fix agent is **in flight**; drawer shows **newest `develop` SHA**; new failure lineage starts only **after** current fix **finishes** and **`develop` is still red**, or after **attempts exhausted** then a **new** failure |
| **Merge to `develop`** | **a2 (APPROVED ~10:07 PM ET):** when fix branch **`test-branch.yml`** is **green**, GitHub Actions **auto-merges** into **`develop`** (no human step). If branch CI **not** green or attempts **exhausted**, drawer **Merge fix** / **needs you** (human or Battleplan git). Agents still **never open PRs**; merge is **workflow**-performed — [scoped `AGENTS.md` exception](../../AGENTS.md) |

#### D24 CI fix — approved policy (Chris ~10:07 PM ET) {#d24-ci-fix--approved-policy}

**Binding choices** (options retained below for rationale).

##### (a) **a2 — workflow AUTO-MERGE** (APPROVED)

When the fix agent’s branch (pattern **`cursor/ci-fix-*`**) passes [**`test-branch.yml`**](#d24-b-test-branch-gate-approved), a workflow step **merges to `develop`** automatically. If CI stays red, merge conflicts, or loop guard exhausted (**≥ 2** attempts), stop auto-merge; **Needs attention** **develop is red** → **Merge fix** / **attempts exhausted — needs you**.

**`AGENTS.md`:** agents do **not** open PRs or perform merge; this is a **deliberate, scoped exception** — only **`develop` CI recovery** may use **Actions** to merge a green **`cursor/ci-fix-*`** branch.

| Option | Outcome |
|--------|---------|
| **a1** drawer one-click | Fallback when **a2** cannot run |
| **a2 (chosen)** | Green **`test-branch`** → workflow merge |
| **a3** agent PR | **Rejected** — policy stays no agent PRs |

##### (b) **b2 — `test-branch.yml`** (APPROVED) {#d24-b-test-branch-gate-approved}

**New** `.github/workflows/test-branch.yml` — **same suite** as **`test-develop.yml`** (lint, heuristics, unit, Playwright, artifacts). **Trigger:** **`push`** to branches matching **`cursor/ci-fix-*` only**. **`test-develop.yml`** remains **`push` → `develop` only** (**~10:02 PM ET**). **`test-branch`** success **gates** **a2** auto-merge; drawer shows fix-branch CI status.

##### (c) **c1 — single in-flight fix** (APPROVED)

While a fix agent is **running** for the current lineage: **do not** dispatch another. Additional **`develop`** pushes may still fail CI; drawer **updates to the newest failing `develop` SHA** with note **fix in progress**. After the agent **ends** (success or fail): if **`develop` still red**, start a **new** lineage (respect 2-attempt guard); if attempts were **exhausted**, the **next** failure may dispatch attempt **1** of a **new** lineage.

#### Relationship to Decision 5

| Track | Scope | Role |
|-------|--------|------|
| **D5-A (APPROVED)** | **Gap-closure PR** — Vitest `local-engine.orchestration-gap-audit.test.ts` with **`MemoryRepository`** + `completeOrchestrationGapAuditReply` | Proves engine/orchestration logic without browser |
| **D24-B (APPROVED)** | **Phase 1** — CI gate + perf harness; **Phase 2** — feature Playwright (**4-A′** / **23-B**) | **`test-develop.yml`** / **`test-branch.yml`** + contracts in Phase 1 per **S1** |

**Shared fixtures (gap-closure / Phase 3):** `gap-audit-ab-orchestration.json`; **`version_line.json`** + **`applicable-rules-*`** CLI goldens (**D11**, **9 F′**); **`rule-conflict-agent-reply.txt`** (**9-RC**); Playwright IndexedDB seed (orchestration **A→B**, ledger, **Needs attention** flows). **Not this PR:** **`monorepo-version-fixture/`** (factory) or invalidation judge evidence cards (**local agents**). Vitest **`MemoryRepository`** for Gap 4.

#### D24 — Performance testing (NFR-1)

**Status: APPROVED for `develop` gate** (~10:00 PM ET) + **[NFR-1 Option A](#nfr-1-enforcement--option-a-approved)** (~10:09 PM ET) — **lint + full H1–H16 + unit + Playwright** in [**CI gate**](#d24-b-ci--develop-gate-approved). **Requirement:** perf covers instrumented interactions (mindmap, tabs, **drawer**, ledger, orchestration), not only gap-audit; **long task > 200 ms** fails (**H10**).

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **24-P-A** | **Heuristics + browser checks + required Electron pass** — lint/contract/Playwright long-task + click budgets on **S/L** fixtures **and** mandatory **`_electron.launch`** IPC/lag job | Measures real fs latency | Heavy CI; Electron Playwright experimental; duplicates contract value |
| **24-P-B (APPROVED — ~10:00 PM ET)** | **`test-develop.yml`** / **`test-branch.yml`** — browser Playwright + Vitest/heuristics | Fast Angular/signal coverage | Browser-only specs alone cannot prove disk/IPC |
| **24-P-A + xvfb (APPROVED — ~10:30 PM ET)** | **Same job** — **`xvfb`** + **`_electron.launch`** perf specs ([policy](#d24-xvfb-electron-perf-in-ci-approved)) | Real Electron on every **`develop`** / fix-branch push | Heavier job time — accepted |
| **24-P-C** | **Electron pass only** for func + perf | Real main process | Slow/flaky; misses fast Angular signal |

**Scenarios:**

- **24-P-A:** PR job blocks on Electron cold-open **L** fixture 2.1s — pass with headroom — but merge already delayed 20 min.
- **24-P-B + xvfb:** PR fails on **`H9`** in browser job; Electron job under **`xvfb`** catches IPC/fs regressions on **Linux CI** — still not Windows AV or GPU.

**What CI still cannot catch:** **Windows AV** lock contention, **GPU** jank on all OSes, some **native menu/dialog** paths without headed/manual tests.

**Playwright (24-B):** `__BATTLEPLAN_PERF_LOG__`, long-task observer, `data-testid` feedback ≤ 1s; fixtures **S** + **L** (200+ tasks, large ledger); baseline regression ±25% with absolute 1s SLA.

**Effective policy:** **24-P-B** + **xvfb 24-P-A** in the **same** **`test-develop.yml`** / **`test-branch.yml`** job — [xvfb](#d24-xvfb-electron-perf-in-ci-approved).

*Detailed hot-spot → rule mapping lives in [Known hot spots](#known-hot-spots--rule--fix).*

---

## Roadmap note: per-project local AI fleet (vision only)

*Not a feature plan, **no** commit scope, **no** timeline — design north star only. **Runtime direction:** [Decision 21](#decision-21--local-model-runtime-docker-container-per-model) (**Docker container-per-model**, **not approved**).*

Battleplan will act as a **registry and runtime coordinator** for **specialized local models per project**, not only a single invalidation judge. The coordinator **owns Docker lifecycle** (pull/create/start/stop/health) for each registered model and exposes **on/off** toggles in the app (**D21**).

| Role | Examples (Chris / ecosystem) | Container posture (future) |
|------|------------------------------|----------------------------|
| **Invalidation judge** | **Qwen3.5-4B** (**20-A′**) | First fleet member — `invalidation_judge` role |
| **General local LLM** | Qwen / Llama-class chat for summaries | Separate container when added |
| **Coding agents** | Cursor cloud default; optional local helpers | Optional container |
| **JEV-style numeric judges** | OpenJev optional path; Qwen + calibration | Likely **user GPU** container or native — **NC** weights not bundled |
| **Domain specialists** | **OpenSCAD / 3D**, **PCB** / KiCad-style models | **One specialist = one container** |

**Per-project pinning:** `project_config.local_ai_fleet[]` (future) extends with **D21** fields, e.g. `{ registry_id, role, base_model_id, container_image, image_digest_pin?, gguf_path_or_uri, loopback_port, enabled, user_stopped, adapter_lora_id, adapter_sha256, calibrated_platt?, pinned_in_repo?: true }` — **QLoRA adapters** versioned **with the project repo** (hash recorded so clones reproduce the same judge/assistant).

**Phasing:**

1. **Gap-closure PR** — **no** local judge / **no 22-D** (**~10:21 PM ET**); deterministic **22-A** + cloud paths only.
2. **Follow-up (D21)** — Docker detection/install UX, **dockerode** control plane, **Settings → Local models** UI, first container **`invalidation-judge-default`**.
3. **Later** — additional specialists per project; shared **models cache** volume; fleet entries in `local_ai_fleet[]`.

---

### Decision 4 — High blast-radius brief patches in structural approval UI?

**Status: APPROVED** — Chris selected **Option A′** (new), **Dec 31, 2026, ~4:56 PM ET**. Options **A**, **B**, and **C** remain documented as **rejected alternatives** (not approved).

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (rejected)** | Denormalize **`highTierBriefPatches`** into **structural modal** rows: field diff + score + LLM rationale + **per-field checkbox** | Matches early spec “field-level diff summary” | Separate modal splits attention from decision inbox (**23-B**); partial approve complexity |
| **B (rejected)** | Keep single `patch_node` op row only | Already partially works | Harder to review goal/scope edits |
| **C (rejected)** | Split High patches into separate synthetic `patch_node` ops per field in proposal | No UI change | Mutates proposal; awkward apply |
| **A′ (APPROVED)** | Review High blast-radius / structural holds in **Needs attention** drawer **Approvals** tab (**23-B** amended). **One collapsed row per whole change** — **Approve** or **Reject** only (**no** per-field partial approval). **Collapsed:** where (task name + fields touched), what (one-line summary), consequence (tier, score %, top fired signals, count of downstream dependent tasks). **Expanded:** per-field diffs (before/after), cloud LLM rationale, signal breakdown, dependent task list. **Reject** accepts optional note returned to agent / gap-audit thread. | Same attention surface as conflicts and pending decisions; fast approve-from-summary; aligns with whole-op apply semantics | No mixed approve-one-field reject-another on a single proposal |

**Scenario (A′):** Gap audit rewrites **Auth** task **goal** + **acceptance** (adds Google sign-in). **Needs attention** badge shows **1**. Collapsed row reads *“Auth task: adds Google sign-in — High, 72%, scope signal, 4 dependents”*. Chris taps **Approve** without expanding, or expands to read per-field diffs and LLM rationale first. **Reject** with note *“OAuth only; no Google until launch decision”* → gap-audit/agent receives feedback.

**Recommendation:** **A′** (**approved**). Implement with **`needs-attention-drawer`** (**Gap 3** commit 4 / optional **Gap 1** commit 4); remove standalone structural approval modal.

---

### Decision 5 — E2E test seam on `LocalEngine`?

**Status: APPROVED** — Chris selected **Option A**, **Dec 31, 2026, ~5:06 PM ET**.

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (APPROVED)** | Public `completeOrchestrationGapAuditReply(projectId, replyText)` documented for tests (thin wrapper over private handler) | Stable test; no reflection | One extra public method |
| **B (rejected)** | Test invokes full agent sync path with mocked `CursorClient` only | Most realistic | Heavy setup; flaky |
| **C** | Extract `orchestration-gap-audit-engine.ts` pure module | Clean architecture | Larger refactor; **optional later** per Chris |

**Recommendation:** **A** — implement in **[Gap 4](#gap-4--end-to-end-orchestration-gap-audit-test)** for this PR. **C** deferred.

**Relationship to [Decision 24](#decision-24--deterministic-ui-level-automated-test-harness):** **D5-A** = in-memory engine proof (**approved**); **D24-B** + **`develop` CI** (**approved** ~10:00 PM ET); shared fixtures.

---

### Decision 6 — Commit granularity?

**Status: APPROVED** — Chris selected **Option A′′**, **Dec 31, 2026, ~5:16 PM ET** (rejects prior **6-A** ~15–17 SHAs on the app repo, **Dec 31, ~5:14 PM ET**).

Applies to **(a)** commits Cursor coding agents make in the **user’s linked code repository** under Battleplan orchestration, and **(b)** how we describe/commit work on the **Battleplan app repo** (map categories analogously: e.g. `docs/specs` decision records vs feature code).

#### Commit taxonomy (A′′ core — Chris, ~5:14 PM ET)

**Never mix categories in one commit.**

| Order | Category | Contents | Count per task |
|-------|----------|----------|----------------|
| **1** | **Decision commit** | **`decision_ledger.json`** only — new / supersede / revoke / expire / epoch bump / invalidation events ([D9](#gap-3--ledger-ui-edit--revoke--supersede--decision_conflict-queue), [D13](#decision-13--agent-reported-decision-invalidation-decision-invalidations), human confirm) | **≤ 1** if needed |
| **2** | **Battleplan config commit** | Task / graph / project **Battleplan** surface only — **`task_graphs.json`** (edges, coords, node briefs), gap-audit / analyze-graph **brief amendments** on any task, other git-synced paths under `battleplan/projects/…` that are **planning metadata** (not application source) | **≤ 1** if needed |
| **3…n** | **Code commits** | Everything else (`src/`, `faas/`, etc.) — **as many as the agent judges**, lumpy OK, any order | Unbounded |

**Local vs git today:** `project_config.json` / `task_config.json` are **local-only** ([`BATTLEPLAN_STORAGE_V2.md`](../../BATTLEPLAN_STORAGE_V2.md)); graph/ledger/briefs sync via **`task_graphs.json`** / **`decision_ledger.json`**. **Direction (~10:16–10:18 PM ET):** split project metadata vs secrets — [project storage](#managed-repo-battleplan-layout--project-storage). Category **2** commits **git-synced** `battleplan/**` planning files only.

#### Repo investigation — where files live & sync today (Dec 2026)

| Layer | Location | Git? |
|-------|----------|------|
| **User code repo** (project `repo_url`) | Git-relative `battleplan/projects/{projectId}/task_graphs.json`, `…/decision_ledger.json`, `…/tasks/{taskId}/outputs/…` | **Yes** — same repo as product code (`battleplan/` prefix), **not** a separate Battleplan-only remote |
| **Local workspace** (`FileRepository` / `userData`) | `{BATTLEPLAN_ROOT}/projects/{id}/project_config.json`, `task_graphs.json`, `decision_ledger.json`, `tasks/{id}/task_config.json` | Local mirrors; git mirror under `{BATTLEPLAN_ROOT}/battleplan/…` via `writeGitMirrorFile` |
| **Browser dev** | `IdbRepository` + in-memory `gitMirror` Map | No real git; paths simulated |
| **Git tab “Sync & push task graphs”** | `LocalEngine.syncTaskGraphsToGitMirror` → `pushTaskGraphsDocumentToSourceBranch` ([`task-graphs-github.ts`](../../src/app/core/task-graphs-github.ts)) | Pushes **`task_graphs.json` only** today (message `Battleplan: update {path}`) |
| **Decision ledger** | `persistDecisionLedgerEntries` → `writeDecisionLedgerDocument`; mirror updated on sync | **Gap (to close):** ledger mirrored locally but **never pushed** — `pushTaskGraphsDocumentToSourceBranch` updates **`task_graphs.json` only**; **A′′** adds `pushDecisionLedgerDocumentToBranch` + atomic multi-file option |

**IPC:** Renderer → `IpcRepository` → main `FileRepository` for persistence; GitHub via **Contents API** (`upsertGithubRepositoryFile`), not `git` CLI in app.

#### How Battleplan knows **when** to commit and **which branch** (Chris clarification)

**Investigation — Cursor launch today (`local-engine.ts`, `cursor-browser.ts`):**

| Topic | Today |
|-------|--------|
| **createAgent body** | `POST /v1/agents`: `prompt`, `repos: [{ url, startingRef }]`, `autoCreatePR: false`, `workOnCurrentBranch: false` ([`CURSOR_AGENT_DISABLE_PLATFORM_PRS`](../../src/app/data/cursor-browser.ts)) |
| **Explicit API branch** | Battleplan does **not** send `branchName` (v1 docs list it; community reports validation errors if sent — **verify at implement time**; prefer post-run `run.git.branches`) |
| **startingRef** | Task **source / sync base** via `agentSyncBaseBranch(project)` → `task_graphs.json` **`git.source_branch`** or `develop` — **not** the task working branch |
| **Working branch (intent)** | Prompt-only via `agentBranchPolicyLines({ baseBranch, agentBranch })` where `agentBranch` = `currentWorkingBranchTask` → `task.brief.git.working_branch` or default `cursor/<slug>-<taskId[0:8]>` ([`git-branch-policy.ts`](../../src/app/core/git-branch-policy.ts)) |
| **Stored per task** | `cursor_agent_id`, `latest_run_id`, `cursor_chat_link`; branch in `task.brief.git.working_branch` + `TaskCodeOutput.branch` after run completes |
| **Agent reply / run poll** | `applyTaskRun` / `importReferencedRuns`: `getRun` → `run.git.branches[]` with `{ repoUrl, branch, prUrl }`; `pickTaskAgentBranch` + `saveCodeOutput` / `syncTaskBriefWorkingBranch` when run **FINISHED** |
| **Git tab push branch** | `resolveProjectSourceBranch(project)` = **Source branch** (`develop`), **not** task agent branch — mismatch vs where agents push code |

**Does Battleplan need info back from the cloud agent?** **Yes, for branch truth:** the API launch does not persist a guaranteed branch name on the task until **run completion** (unless **B1** pre-assigns and agent obeys prompt). Planning commits must target the **resolved working branch**, not Source branch.

##### (a) Planning-change **triggers** (**6-T Option E**)

**Invariant (Chris):** a **threshold violation must never be auto-applied** to the **working branch**; scoring is **mechanical** (shared CLI, not prompt rules).

| Lane | When | Git | Battleplan trigger |
|------|------|-----|-------------------|
| **E-auto** | Scorer: no change `needs_impact_analysis` | Agent **syncs source branch** per **[extended sync](#8-extended-sync-rule-approved)** before `score`; commits **decision** / **battleplan** on **working branch** per **A′′**; **code** on working only | **`BATTLEPLAN_DECISIONS_UPDATED`** / **`BATTLEPLAN_GRAPH_UPDATED`** → Battleplan refresh + **re-score**; scorer mismatch → **revert** planning SHA(s) + drawer (not drift warning) |
| **E-review** | Any change `needs_impact_analysis: true` (ratio or **`mandatory_review`**) | Agent **must not** commit planning to working branch; **impact analysis** on review sub-branches only | **`BATTLEPLAN_REVIEW_REQUIRED`** + branch name lines → drawer **4-A′** bundle; approve → **`git merge`**; reject → delete branch |
| **E-human** | Chris / drawer / **D9** / **4-A′** (UI) | **Battleplan** commits on working (**R1**) or **P1** (**source branch**) for project-scope | **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`** steer ( **`createRun` `delivery: 'steer'`** ) |

**E-human queue** (unchanged intent): drawer supersede/revoke/**13R**/**D23**, Decisions tab, **D9**, **4-A′** gap-audit approve, mindmap pin → **`PendingPlanningCommit`** → **R1** flush.

##### (b) **Branch** for planning commits — options

| Option | Mechanics | Pros | Cons |
|--------|------------|------|------|
| **B1** | Battleplan sets branch at launch: persist `task.brief.git.working_branch` (pattern `cursor/<slug>-<id>`) **before** `createAgent`; prompt + future API `branchName` when supported | Deterministic tip; no wait for FINISHED | Agent may still push a different branch if prompt ignored |
| **B2** | Read `run.git.branches` only after **FINISHED**; planning commits use last picked branch | Matches actual agent behavior today | Ledger/config during run lack git target until done |
| **B3 (APPROVED ~10:12 PM ET)** | **Assign + store** working branch at dispatch (**B1**); on **FINISHED** verify **`run.git.branches`** vs stored working branch; **track** review sub-branches (**`BATTLEPLAN_REVIEW_REQUIRED`** or `*--bp-*-review-*`); **unexpected** refs → drawer | Safety + early branch id | Extra UI on mismatch |
| **B2 (not chosen)** | Branch truth only after **FINISHED** | Matches old behavior | No early assign |
| **B1** | (folded into **B3**) | | |

**Scenario (B3):** Working branch `cursor/auth-a1b2c3d4`; agent also pushes `cursor/auth-a1b2c3d4--bp-graph-review-1` → API lists both; Battleplan binds review branch to pending approval row.

##### Race / consistency — same branch as agent

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **R1 (APPROVED ~10:12 PM ET, amended)** | Flush Battleplan planning commits only when agent **FINISHED** or **idle**; **two separate commits** per **6-A′′** — one **decision** commit (`decision_ledger.json` only), one **battleplan config** commit (`task_graphs.json` only); **never** one mixed commit touching both; each via **`pushPlanningFilesToBranch`**; **409** → re-read head + **exponential backoff** retry | Taxonomy-clean revert; avoids fighting active agent push | Slight delay before git reflects ledger |
| **R2** | Always push planning to **Source branch** | Simple | Collides with agent workflow; wrong revert surface |
| **R3** | Separate `battleplan/planning` branch + PR into task branch | Clean isolation | Extra merge burden |

**Scenario (R1):** Agent **FINISHED**; Battleplan flushes pending **decision** queue → `decisions(…)` SHA on working; then pending **battleplan** queue → `battleplan(…)` SHA — two pushes, agent idle — no 409.

##### Project-scope planning (no task branch) — e.g. **D9** epoch from Decisions tab

| Option | Branch | Scenario |
|--------|--------|----------|
| **P1 (APPROVED ~10:12 PM ET)** | **`git.source_branch`** (project Source / **`develop`**) | Project-wide ledger epoch; **`scoring_config.json`** / **8-A′′′** |
| **P2** | Dedicated `battleplan/planning` | Long-lived planning lane |
| **P3** | Current task’s working branch if tab context has task; else **P1** | Mixed |

**Scenario (P1):** Chris **World changed** on project → single **decision** commit on `develop` at `battleplan/projects/{id}/decision_ledger.json`; coding agents on feature branches merge Source later.

##### 6 git mechanics (APPROVED ~10:12 PM ET) {#6-git-mechanics-approved}

Chris adopts **B3**, amended **R1**, **P1**, and **`pushPlanningFilesToBranch`** — closes ledger push gap (**A′′**).

| ID | Rule |
|----|------|
| **B3** | Assign + store **working branch** at dispatch; on **FINISHED** verify **`run.git.branches`**; track **`--bp-*-review-*`** sub-branches; unexpected refs → **drawer** |
| **R1** | Flush **E-human** / queued planning only when run **FINISHED** or **idle**; **two commits** per flush cycle when both categories due — **decision** file only, then **battleplan** file only; **no** mixed paths; **409** retry with re-read + backoff |
| **P1** | Project-scope planning → **`git.source_branch`** / **`develop`** |
| **`pushPlanningFilesToBranch`** | **Approved name/shape:** `pushPlanningFilesToBranch(project, branch, { decisionLedgerUtf8?, taskGraphsUtf8? }, message, trailers)` — **one category per call** (pass only the file for that commit); replaces manual ledger sync |

**Still open:** scorer CLI package name/path only ([6-T](#decision-6-t--planning-mixture-approved-in-principle)).

##### Reference — existing `NO_HUMAN_REVIEW` sentinel (orchestration / REVIEW gate)

Template for **6-T** (today’s code):

| Piece | Location / behavior |
|-------|---------------------|
| **Token** | `NO_HUMAN_REVIEW_NEEDED` ([`NO_HUMAN_REVIEW_NEEDED_SENTINEL`](../../src/app/core/agent-run-response.ts)); alias `NO_HUMAN_REVIEW_REQUIRED` |
| **Prompt** | `NO_HUMAN_REVIEW_GRILLING_INSTRUCTION` appended in `launchWithFirstMessage` ([`local-engine.ts`](../../src/app/data/local-engine.ts) ~4660) and `buildOrchestrationReExecuteMessage` ([`agent-run-response.ts`](../../src/app/core/agent-run-response.ts)) — asks agent to put the **exact token on its own line at the end** when grilling choices are clear |
| **Parser** | `agentDeclaresNoHumanReviewNeeded(content)` — substring match on merged `run.result` + assistant body via `mergeAgentTurnText` |
| **Workflow** | `isWorkflowTerminalAgentReply` treats sentinel (or `run.git.branches`) as terminal; `applyTaskRun` → DOING→**REVIEW** |
| **Orchestration trigger** | `tryOrchestrationAutoApproveFromReview` / `tryAutoApproveAfterAgentRun`: when task is **REVIEW**, orchestration **running**, sentinel present → `executeApproveMerge` or **DONE** if branch matches Source with zero ahead (`no_human_review_branch_on_source`) |
| **Run pick** | `pickOrchestrationAdvanceMessage` prefers latest run whose content includes sentinel ([`orchestration-task-advance.ts`](../../src/app/core/orchestration-task-advance.ts)) |

**Not** used for ledger/git pushes today — only human-review bypass and merge automation.

#### Decision 6-T — Option E: scorer + review sub-branches (**APPROVED**) {#decision-6-t--planning-mixture-approved-in-principle}

**Status: APPROVED** — Chris **Dec 31, 2026, ~5:34 PM ET** (flow enumerated in [decision register](#decision-register)). Earlier draft **~5:29–5:33 PM ET** preserved below as implementation spec; **supersedes** **~5:25 PM** no-sub-branch mixture, **~5:23 PM** tokens-without-scorer, **6-H** fence (**rejected**).

**Sub-details (APPROVED ~10:11 PM ET):** [binding table](#6-t-option-e-sub-details-approved). **Git mechanics (~10:12 PM ET):** [B3 / R1 / P1 / push API](#6-git-mechanics-approved). **Still open:** scorer package name/path.

**Plain-line tokens:** **`BATTLEPLAN_RULE_CONFLICT`** (**9-RC**, ~6:05 PM ET) + **`REVIEW_BRANCH:`** / **`CONFLICT:`** lines; planning tags below (**6-T**, ~10:11 PM ET). Agent runs **`rules`/`applicable`** after **`develop`** sync before binding policy or semantic conflict check.

##### 6-T Option E — sub-details (APPROVED) {#6-t-option-e-sub-details-approved}

Chris **Dec 31, 2026, ~10:11 PM ET** — adopts prior recommendations as **binding** for gap-closure implementation.

| # | Topic | Approved rule |
|---|--------|----------------|
| **1** | **Review sub-branch naming** | `{working-branch}--bp-graph-review-{n}` and `{working-branch}--bp-decisions-review-{n}` (`{n}` monotonic per working branch + kind; valid git ref names) |
| **2** | **Plain-line tokens** | **`BATTLEPLAN_DECISIONS_UPDATED`**, **`BATTLEPLAN_GRAPH_UPDATED`**, **`BATTLEPLAN_REVIEW_REQUIRED`** (plus **lines listing each review branch name**), **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`** (Battleplan → agent steer); plus **`BATTLEPLAN_RULE_CONFLICT`** for **9-RC** |
| **3** | **Approve merge** | **`git merge`** review sub-branch → working — **one merge commit per sub-branch**; **not** cherry-pick |
| **4** | **Metadata** | Git **commit trailers** only — e.g. **`Battleplan-Change-Id`**, **`Battleplan-Base-Hash`**, **`Battleplan-Group-Id`**, **`Battleplan-Task`**, … — **no** `reviews/*.json` sidecar |
| **5** | **M1 stale review** | Drawer **“stale — re-propose”**; agent **rebase**; **no** auto 3-way JSON merge |
| **6** | **U1 merge conflict** at approve | **Fail** + re-propose; Battleplan JSON merge tool (**U2**) **later** |
| **7** | **A1 abandoned branches** | Delete review branches when task **DONE** / **ABANDONED** or **7 days** idle |
| **8** | **Pending review caps** | **Max one** pending **graph** review and **one** pending **decisions** review **per task**; a **new** proposal **updates** the existing pending review (same slot), not a second parallel branch |

**Retained guardrails:** **S1**, **V1**, **C1**, **F1** under Option E; **S2**/**S3**/**F2** superseded.

##### 0 — Shared deterministic CLI (required for E + **9 F′**)

**Source:** TypeScript package in the **Battleplan app repo** (e.g. **`packages/battleplan-cli/`** — path when implemented). **Distribution:** single **self-contained** bundle committed into each **managed code repo** under **`/battleplan/`** ([managed CLI](#managed-cli-distribution-approved), ~10:16 PM ET). Agents invoke with plain **`node battleplan/bin/battleplan-cli.mjs <subcommand>`** — **no** `npm install` on the agent VM. Upgrades = Battleplan **battleplan(** **)** commit to **`develop`** + **[extended sync](#8-extended-sync-rule-approved)**.

| Subcommand | **Decision** | **Inputs** | **Output** |
|------------|--------------|------------|------------|
| **`score`** (required for **E**) | **1-A**, **D22**, **8-A′′′** | Change set JSON; `task_graphs.json` + `decision_ledger.json`; `scoring_config.json` | Per-change: `score`, `tier`, `fired_signals[]`, `needs_impact_analysis`, `scorer_version` |
| **`rules`** / **`applicable`** (**9 F′**) | **D9–D12** | `decision_ledger.json` + context (`binding_major_minor`, …) | `binding_rules[]`, `upcoming_rules[]` (UI), `excluded_counts`; `--prompt-block` = binding only (**D12 A**) |

Shared library exports (app repo tests): **`isBindingDecision`**, **MAJOR.MINOR** helpers, **PR-2** precedence. **`versions check`** **deferred**. Built-in defaults when **`scoring_config.json`** absent.

Keeps **Decision 1-A** intact. Agent **standing order:** **[extended sync](#8-extended-sync-rule-approved)** → **`rules`/`applicable`** → **9-RC** → **`score`** before **E-auto** vs **E-review**.

##### E-auto — under threshold

1. Agent runs scorer → all targeted changes pass (no `needs_impact_analysis`).
2. Agent commits on **working branch** only: separate **decision** / **battleplan** commits per **A′′**; **code** commits separate; never mixed paths.
3. After push, final lines: **`BATTLEPLAN_DECISIONS_UPDATED`** and/or **`BATTLEPLAN_GRAPH_UPDATED`** (**approved ~10:11 PM ET**).
4. Battleplan **`refreshPlanningFromWorkingBranch`** + runs **same CLI** on imported state; if re-score disagrees with agent’s claimed pass → **`git revert`** planning SHA(s) on working branch (or Battleplan revert commit) + **drawer** item — **never** leave violating state binding.

**Scenario (E-auto):** Low-tier ledger append → agent `decisions(…)` SHA + `BATTLEPLAN_DECISIONS_UPDATED` → refresh + verify passes → dispatch rebinding.

##### E-review — over threshold or needs cloud rating

Agent **must not** write planning files on **working branch**. For decision vs graph intents, optional **two** review refs branched from **current working tip**:

| Kind | Branch pattern (**approved ~10:11 PM ET**) | Example |
|------|-------------------------|---------|
| Decisions | `{working}--bp-decisions-review-{n}` | `cursor/auth-a1b2c3d4--bp-decisions-review-1` |
| Graph/config | `{working}--bp-graph-review-{n}` | `cursor/auth-a1b2c3d4--bp-graph-review-1` |

`{n}` monotonic per working branch + kind. **At most one pending per kind per task** — new proposal **replaces/updates** the open review branch ([cap **#8**](#6-t-option-e-sub-details-approved)).

1. Agent commits planning changes **only** on the review branch(es) with **A′′** messages + metadata (below).
2. Agent ends reply with **`BATTLEPLAN_REVIEW_REQUIRED`** and lines listing each review branch name (and optional one-line summary).
3. Battleplan diffs review tip vs **working** (merge-base), runs scorer CLI on proposed delta, builds **4-A′** drawer rows (collapsed where/what/consequence; expanded diff, scorer output, rationale from commit message + **trailers**).
4. **Approve (~10:11 PM ET):** **`git merge`** review → working (**one merge commit per sub-branch**); then **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`** steer to agent. **Merge conflict** → **U1** (fail + re-propose).
5. **Reject:** delete remote review branch; optional reject note via steer; drawer closed.

**Code changes:** always on **working branch**, never on review sub-branches.

**Scenario (E-review):** High-tier **goal** edit → agent pushes only `…--bp-graph-review-1` + `BATTLEPLAN_REVIEW_REQUIRED` → Chris approves in **Approvals** → merge → steer refresh → agent continues code on working.

##### E-human — Battleplan commits (UI / gap-audit)

Chris approves in UI or gap-audit **4-A′** (not agent self-serve): Battleplan updates local state → **`pushPlanningFilesToBranch`** + **R1** on **working** or **P1** branch → **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`** + SHAs via steer / next prompt. Does **not** use review sub-branches. **Gap-audit host** stays **E-human–like** (Battleplan parses fences, human approves, Battleplan owns git).

**Scenario (E-human):** Drawer supersede → Battleplan `decisions(…)` on working → steer tells agent to pull before next edit.

##### Change metadata (required per logical change)

Each scored unit carries (**proposed** field names):

| Field | Purpose |
|-------|---------|
| `change_id` | Stable id for drawer + merge |
| `kind` | `decision` \| `graph_brief` \| `graph_structural` \| … |
| `target_ids` | `task_id`, `decision_id`, `graph_id`, field paths |
| `base_hash` | Content hash of target file slice **at working tip when proposed** (stale detection) |
| `operation` | `add` \| `patch` \| `revoke` \| … |
| `before` / `after` | Snippets or JSON pointers |
| `rationale`, `evidence`, `likelihood_pct` | UI + audit |
| `group_id` | Tie multi-field edits one **4-A′** row |

**Where stored (APPROVED ~10:11 PM ET):** Git **commit trailers** only — **`Battleplan-Change-Id`**, **`Battleplan-Base-Hash`**, **`Battleplan-Group-Id`**, **`Battleplan-Task`**, … on review / **E-auto** commits. **No** `reviews/*.json` sidecar.

##### Mechanics (approved ~10:11 PM ET)

| Topic | Approved behavior | Scenario |
|-------|-------------------|----------|
| **Stale review** (**M1**) | Drawer **“stale — re-propose”**; agent **rebase**; **no** auto 3-way merge | **E-auto** lands on working while `…-review-1` open → `base_hash` mismatch → stale row |
| **Pending caps** | **One** pending graph + **one** pending decisions review **per task**; new proposal **updates** existing | Second graph proposal reuses slot — not two parallel `…-review-1` and `…-review-2` rows |
| **Abandoned branches** (**A1**) | Delete review branches on task **DONE** / **ABANDONED** or **7 days** idle | Task closed without merge → branch pruned |
| **Merge conflicts** (**U1**) | Approve **fails** + re-propose; **U2** JSON merge tool **later** | Concurrent brief field edit at merge time |
| **Token without diff / diff without token** | See table below (**unchanged intent**, applies to **E-auto** tags) | Warnings + one-click refresh / revert | Tag fired but no new planning SHA |

| Condition | Behavior |
|-----------|----------|
| **`BATTLEPLAN_*_UPDATED` without planning diff** on working | Drawer warning |
| **Working planning diff without tag** (poll/FINISHED) | Drawer “planning changes without tag”; one-click refresh |

##### Guardrails (retained / updated)

| ID | Status under Option E |
|----|------------------------|
| **S1** | **Retained** — post-**E-auto** verify; mismatch → **revert** + drawer (not “hold after apply” as primary — **E-review** prevents commit) |
| **S2**, **S3** | **Superseded** as primary policy by **E-review** |
| **V1** | **Retained** — strict schema on refresh/merge import |
| **C1** | **Retained** — **R1** for **E-human**; agent rebase on **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`** |
| **F1** | **Retained** — git authoritative; chat fences optional audit |
| **B3**, **R1**, **P1**, **`pushPlanningFilesToBranch`** | **APPROVED** (~10:12 PM ET) — [6 git mechanics](#6-git-mechanics-approved) |

**Parser (tokens):** `agentDeclaresBattleplanDecisionsUpdated`, `agentDeclaresBattleplanGraphUpdated`, `agentDeclaresBattleplanReviewRequired` on `mergeAgentTurnText` — all task runs; **`NO_HUMAN_REVIEW_NEEDED`** still orchestration-only for merge.

**Prompt bundle:** `BATTLEPLAN_PLANNING_TAG_INSTRUCTION` + scorer CLI usage + schemas + **E-auto** vs **E-review** rules + review branch naming + **[extended sync](#8-extended-sync-rule-approved)**.

#### Proposed mechanics (A′′)

1. **Writers:** **E-auto** / **E-review** agent vs **E-human** Battleplan on **working branch**; review sub-branches hold **pending** planning only; **code** only on working.
2. **Messages:** `decisions(…)` / `battleplan(…)` + change trailers + `Battleplan-Task` / `Battleplan-Run` / `Battleplan-Audit`.
3. **Enforcement:** path classifier (no mixed category); scorer CLI gate; **threshold violation never on working branch** without merge approval.
4. **Impact analysis (**1-A**):** `needs_impact_analysis: true` → **E-review** sub-branch (full follow-on planning set); human merge — no tier-rating fence.

#### Scenarios

- **(a) Revert bad auto-applied brief amendment:** `git revert <battleplan-commit-sha>` only — code untouched.
- **(b) Roll back ledger without code:** `git revert <decisions-commit-sha>` or forward-fix via new **decision commit** (supersede/revoke), not code revert.
- **(c) Bisect code bug:** `git bisect` skipping **`decisions(`** / **`battleplan(`** prefixes (or trailer filters).

#### Interaction with approved ledger features

| Feature | A′′ behavior |
|---------|----------------|
| **D9 epoch / bulk “World changed”** | Emits **decision commit** only (epoch + invalidation events) |
| **D13 agent invalidation** | Auto-revoke → **decision commit**; sub-threshold audit → no git until promoted |
| **13R human disagree** | Drawer **Revert** → new **decision** entry (supersede chain) → **decision commit** — **not** `git revert` of code |
| **D23 drawer** supersede/revoke/confirm | Same — **decision commit** per atomic write batch |
| **Gap-audit apply (4-A′ approve)** | **battleplan config commit** for merged brief/graph ops; separate **decision commit** if audit also records formal decisions |

**Recommendation:** Ship **6-A′′** with GitHub API **multi-file commits per category** (extend beyond single-file `pushTaskGraphsDocumentToSourceBranch`); fix ledger **push gap**; agent + Battleplan enforcement.

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A (rejected)** | ~15–17 pre-planned gap-closure commits on `battleplan` repo | Reviewable | Chris rejected as policy template |
| **B** | 4 commits (one per gap) on app repo | Fewer SHAs | Still mixes concerns vs A′′ |
| **C** | 1 squash | Simple changelog | Unreviewable |
| **A′′ (APPROVED)** | **Taxonomy** + **6-T Option E** + **git mechanics** (~10:12 PM ET) | Revert/bisect; mechanical scorer | Scorer package + review branches + classifier |
| **6-D** | Taxonomy as **guidelines** only (no enforcement) | Lightest | Mixed commits return |

**Scenario (A′′):** **E-auto** ledger on working + verify; **E-review** high brief on `…--bp-graph-review-1` → merge; **E-human** drawer revoke → Battleplan commit + steer; code stays **`src/`**-only on working.

---

### Decision 7 — Impact analysis missing after gate fires?

**Status: APPROVED** — Chris **Option A** (+ optional **C**), **Dec 31, 2026, ~5:41 PM ET**. **Supersedes** prior Decision 7 (`blast-radius-llm-ratings` missing).

Applies when the heuristic gate required **impact analysis** (**6-T E-review** sub-branch + review tag) but none arrived (agent forgot, run errored, malformed, empty sub-branch).

| Option | Description | Status |
|--------|-------------|--------|
| **A (APPROVED)** | **Never auto-apply**; drawer **“impact analysis missing”** with deterministic **score** and **fired signals** (tier hint optional in UI) | **Binding** |
| **B** | Deterministic-only fallback | **Rejected** |
| **C (optional, approved with A)** | **One steer retry** requesting **impact analysis only**, then **A** if still missing | **Binding** when enabled in implementation |

**Scenario:** Gate fires on goal patch; agent ends turn with no review branch → drawer shows score 68% + `dependent_count_tier` → optional steer → still missing → row remains, working branch unchanged.

---

### Decision 8 — Where may Chris tune threshold and mandatory flags?

**Status: APPROVED** — Chris **Option A′′′**, **Dec 31, 2026, ~5:53 PM ET**. **Extended sync** **APPROVED** **~10:14 PM ET**; **scoring config drift drawer rejected**.

#### Option A′′′ (APPROVED) — repo `scoring_config.json` on source branch

| Piece | Rule |
|-------|------|
| **File (proposed path)** | `battleplan/projects/{projectId}/scoring_config.json` in the **linked user repo** — signal tables, weights, caps, **`mandatory_review`**, trigger ratios, **D1** / **D22-A** cutoffs; **`gap_audit_max_new_tasks_per_audit`** (default **10**, [caps](#d2--d22--queue-caps--gap-audit-limits-approved)); optional `agent_invalidation_thresholds` (**13L**) when [local agents](#deferred--follow-up-pr-local-agents) ships — **no** **22-D** / `blast_radius_local_shadow` in gap-closure PR |
| **Readers** | **Shared scorer CLI** (cloud agent VM, local shell, Battleplan) — **same file schema**; package **built-in defaults** only if file **absent** |
| **Writes** | **Orchestration tab** UI → Battleplan commits to **`git.source_branch`** (default **develop**) — project-level **battleplan(** **)** commit per **6-A′′** / **P1** → **[extended sync steer](#8-extended-sync-rule-approved)** to running agents |
| **Agents** | **[Extended sync rule](#8-extended-sync-rule-approved)** — standing instructions in **`agent-branch.ts`** / target **`AGENTS.md`** (see below) |
| **Per-run override** | **Dropped** for v1 (defer optional experiment flag unless needed later) |
| **P1** | Project-scope policy files on **source branch**, not task working branch |

#### 8 — Orchestration tab — `scoring_config` form UX (APPROVED) {#8-orchestration-tab--scoring_config-form-ux-approved}

Chris **Dec 31, 2026, ~10:34 PM ET**. **Closes** former open **8-A′′′** layout row. **Rejected:** what-if / impact **preview** before save (unnecessary).

**Editor:** structured **form**, not a raw JSON textarea. Battleplan serializes to **`battleplan/projects/{id}/scoring_config.json`** on save.

| Section | Fields |
|---------|--------|
| **Brief blast-radius (D1)** | One row per signal — **weight** (number), **`mandatory_review`** (checkbox); section-level **trigger ratio**; tier cutoffs **30%** / **60%** (configurable labels: lower / upper notice vs review bands per implementation schema) |
| **Decision blast-radius (D22-A)** | Same pattern — per-signal **weight**, **`mandatory_review`**; **trigger ratio**; **30%** / **60%** cutoffs |
| **Gap audit** | **`gap_audit_max_new_tasks_per_audit`** (default **10**, [caps](#d2--d22--queue-caps--gap-audit-limits-approved)) |

**Validation (inline, block Save until fixed):**

- Weights **≥ 0** (no negative)
- Ratios and cutoffs in **0–1** where applicable
- **Lower cutoff &lt; upper cutoff** (30% band below 60% band — or schema’s `notice` / `pending_confirm` thresholds)

**Actions:**

| Control | Behavior |
|---------|----------|
| **Save** | Valid form → **P1** **battleplan(** **)** commit on **`git.source_branch`** (`develop`) → **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`** to all running agents on project ([extended sync](#8-extended-sync-rule-approved)) |
| **Reset to defaults** | Reload UI from package built-in defaults (prompt confirm); does **not** commit until **Save** |

**Phase:** **Build Phase 3** (with scorer CLI + **6-T**); schema must match CLI reader.

#### Extended sync rule (APPROVED) {#8-extended-sync-rule-approved}

Chris **Dec 31, 2026, ~10:14 PM ET**. **Supersedes** the recommended **“scoring config drift”** drawer warning — **rejected**.

| Side | Rule |
|------|------|
| **Cloud agents** | Merge/rebase working branch with **`git.source_branch`** (**`develop`**) (1) as the **first** step of the run, (2) **immediately before every** shared CLI **`score`**, **`rules`**, and **`applicable`** invocation, and (3) **immediately before any planning commit** (**decision** / **battleplan** taxonomy on working branch). Do not run scorer or write planning files on a stale merge-base vs source. |
| **Battleplan** | After any **P1** commit to **`develop`** that changes project-scope policy — **`scoring_config.json`**, **ledger epoch** / project **decision** commits, **`version_line.json`** — send **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`** (**steer**, `createRun` **`delivery: 'steer'`**) to **every running agent** on that project so they **pull/merge source immediately**. |
| **E-auto verify** | Battleplan refresh + re-score still **reverts** planning SHAs on verifier mismatch — **not** a separate drift drawer row. |

**Standing instructions (agent prompts / `AGENTS.md` on linked repos):**

1. Source branch = project **Source branch** (default **`develop`**); working branch = task branch only.
2. Before **`battleplan-cli score`**, **`rules`**, or **`applicable`**: sync working ← source if behind.
3. Before any **`decisions(`** / **`battleplan(`** commit message on working branch: sync working ← source if behind.
4. On **`BATTLEPLAN_BRANCH_REFRESH_REQUIRED`** in a steer: sync immediately before continuing.

**Scenario:** Chris edits **`scoring_config.json`** on `develop` → Battleplan **P1** commit → steer all active task agents → each merges `develop` → next **`score`** sees new thresholds; no drawer drift row.

**Implementation note:** Keep `globalAgentSessionPolicyLines()` / `agentBranchPolicyLines()` in [`agent-branch.ts`](../../src/app/core/agent-branch.ts) aligned with this rule when building Phase 3.

#### Alternatives (not approved)

| Option | Description |
|--------|-------------|
| **A** | Code defaults + optional `project_config.json` / per-run `gap_audit` merge |
| **B** | Code defaults only |
| **C** | App-wide `app_config.json` only |

**Invalidation judge runtime keys** (not in `scoring_config.json`): **`invalidation_evidence_target_tokens`**, **`invalidation_max_input_tokens`** (default **100_000**), **`invalidation_shadow_mode`** — may remain in local `project_config.json` until a later decision folds them into repo config.

---

## Build process (approved) {#build-process-approved}

Chris **Dec 31, 2026, ~5:36 PM ET**.

**Checklist (APPROVED ~10:35 PM ET):** [**`docs/specs/auto-analyze-graph-orchestrate-BUILD-CHECKLIST.md`**](auto-analyze-graph-orchestrate-BUILD-CHECKLIST.md) — generated from approved requirements only:

- One line per **buildable** item.
- Tags: **source decision id** (e.g. `1-A`, `6-T`, `23-B`).
- Each line includes **acceptance check** and **proving test** (unit, integration, or named scenario).
- **Exclude** rejected and superseded options.

**Amended ~6:25 PM ET (Chris):** **Three phases only** for this PR. **No** local model bundle, **13L**, or **D21** Docker fleet ([deferred](#deferred--follow-up-pr-local-agents)). **`versions check`** / software factory **not** in Phases 1–3.

**Phase placement (amended ~10:10 PM ET — [NFR-1 S1 APPROVED](#nfr-1-build-sequencing)):** **Phase 1** = perf + CI gate **before** ledger/drawer/extractor/scorer. Harness needed to enforce **H1–H16** and perf regression moves **up** with Phase 1 (not a late bolt-on).

**Phased PRs** (Chris **S1** ~10:10 PM ET; reorder only if a hard dependency requires it — record why):

| Phase | Scope | Typical decision ids |
|-------|--------|----------------------|
| **1** | **Perf + project load/IPC + CI gate + OSS legal baseline** — [NFR-1 baseline](#nfr-1-baseline-measurement) + refactor; **b1** project split + [guardrails](#project-split-b1-approved); [**MIT-0**](#repo-license-mit-0-approved) **`LICENSE`**, **`package.json`** `"license": "MIT-0"`, **`THIRD_PARTY_NOTICES`** (license-checker / package step for Electron ship); **`InteractionTracer`**; **H1–H16**; **24** CI + **xvfb** Electron perf | **NFR-1**, **24**, **b1**, **MIT-0** |
| **2** | **Gap closure + extractor** — Gaps **1–4**, **`rules`/`applicable`**, **`version_line.json`** (**D11 A′**), **9-RC** / **D13**, **23-B** drawer/tabs/ledger (on Phase 1 APIs); **24-B** UI specs for gap-audit / Needs attention flows; **`score`** stub if needed | **1–5**, **9**–**13**, **22**, **23**, **24-B** (feature UI) |
| **3** | **Scorer CLI + sub-branch flow** — **`score`**, **6-T Option E**; [**Orchestration tab form**](#8-orchestration-tab--scoring_config-form-ux-approved) for **`scoring_config.json`**; pin CLI for cloud agents | **6-A′′**, **6-T**, **8** |

**Agent execution rules:**

- Work the checklist **top to bottom**.
- Tick each item (`[x]`) in **`BUILD-CHECKLIST.md` in the same commit** as the implementing code.
- Run **`npm run verify`** before moving to the next item.
- If an item cannot be done **as written**, **stop** and **flag** Chris — do not improvise alternate scope.

**Between phases:** Battleplan bot verifies the phase against the checklist and sends Chris a **summary report** before starting the next phase. Long phases may use a **fresh agent session** seeded with the checklist plus the relevant approved decision excerpts.

**Implementation:** Chris **GO ~10:35 PM ET** — agents execute **Phase 1** first per checklist; **Phase 2+** only after Chris approves phase completion report.

---

## Deferred — Battleplan project onboarding / software factory {#deferred--battleplan-project-onboarding--software-factory}

**Shelved for a later decision / PR** — Chris **Dec 31, 2026, ~6:13 PM ET**. **[MONO-1](#standing-non-functional-requirements-chris)** remains a **standing principle**; items here **do not** ship with the current gap-closure PR or its **build phases** above.

**Theme:** How Battleplan **onboards** a repo into a **software factory** — scaffolding, harnesses, keeping **MAJOR.MINOR** aligned across sub-projects, coordinated line bumps — the operational layer beyond what the **rules extractor** needs to gate ledger policy.

| ID | Deferred item | Notes (from **D11** draft) |
|----|----------------|---------------------------|
| **Factory-V** | **`versions check`** CLI subcommand | Discover manifests (`package.json`, `pyproject.toml`, `Cargo.toml`, `.csproj`, …); compare **MAJOR.MINOR** to **`version_line.json`**; deterministic JSON report |
| **11-M1** | Mismatch → **block agent commit** (+ CI fail) | Recommended when **Factory-V** returns |
| **11-M2** | Mismatch → **Needs attention** warning only | Alternative |
| **11-M3** | Auto-fix via review sub-branch | Alternative |
| **11-B1** | Coordinated **battleplan** + **code** commits bump line + all manifests | Taxonomy **6-A′′** |
| **11-B2** | Orchestration UI edits **`version_line.json`** (like **scoring_config**) → **P1** commit; agents sync manifests | Chris’s preferred bump UX when factory ships |
| **11-B3** | Manifest-only MAJOR.MINOR bump without `version_line.json` | Rejected pattern |
| **11-T1–T3** | Per-task / graph **MAJOR.MINOR** override | **Dropped** — **FIX-FWD** (~6:15 PM ET) |
| *(bucket)* | Scaffolding, project templates, factory harnesses | Not specified in this plan — future onboarding decision |

**D24 / fixtures:** **`monorepo-version-fixture/`** (factory / **`versions check`**) stays deferred. **Phase 3** uses orchestration / ledger / **9-RC** Playwright + CLI goldens per [Decision 24](#decision-24--deterministic-ui-level-automated-test-harness) — **not** manifest-sync fixtures.

**When revived:** separate decision + **`BUILD-CHECKLIST.md`** section; do not block extractor **`binding_major_minor`** work.

---

## Local judge scope — gap-closure PR (Chris ~6:22–6:25 PM ET) {#local-judge-scope-gap-closure-pr}

**Policy clashes** use **9-RC** only (cloud semantic check → **`BATTLEPLAN_RULE_CONFLICT`** → review sub-branch → **Conflicts** tab → human merge/reject). **Chris Option A (~6:25 PM ET):** this PR ships **no** local model — no GGUF bundle, no **node-llama-cpp** / sidecar, no invalidation judge runtime, **no 22-D** Qwen decision-detection shadow (**~10:21 PM ET**).

---

## Deferred — follow-up PR: local agents {#deferred--follow-up-pr-local-agents}

**Shelved from gap-closure PR** — Chris **Option A**, **Dec 31, 2026, ~6:25 PM ET**; **22-D** **~10:21 PM ET**; **D9 epoch-tier tuning** **~10:22 PM ET**. Full decision prose stays in this plan for reference; **purpose and phase plan to be re-defined** when Chris picks up the follow-up PR.

| Item | Prior status (preserved) | Notes |
|------|--------------------------|-------|
| **22-D** | Design in [Decision 22](#decision-22--decision-blast-radius-for-auto-inferred-ledger-rows) | Local **Qwen3.5-4B** **shadow**: “is this transcript span actually a decision?” — logprobs telemetry only; **never** changes ledger status; optional config when local stack ships |
| **20-A′** | **APPROVED** (~4:09 PM ET) | Bundle **Qwen3.5-4B** default; **ORI-1** ship gate; tiering **F0** / **2B** / **MoE** per **Decision 20** |
| **Judge call telemetry** | **Approved requirement** | [Calibration v1 table](#approved-requirement--judge-call-telemetry-calibration-v1) |
| **13L** | **Not approved** (hybrid recommended; aligns with **20-A′**) | Local logprob likelihood |
| **13G**, **13R** | **Not approved** / recommendations | Guardrails; revert auto-invalidation |
| **14** | **Not approved** | Project-tier **80%** vs **90%** floors |
| **15** | **Not approved** | MCP vs loopback HTTP transport |
| **16** | **Not approved** standalone — default locked by **20-A′** | Model artefact tiers |
| **17**, **18** | **Not approved** | Calibrator scope; label export |
| **19** | **Not approved** (**A** recommended) | OpenJev user-download vs commercial |
| **Invalidation shadow mode** | Policy in **13** rollout + **`invalidation_shadow_mode`** | Distinct from **22-D** |
| **ORI-1** | Open research / ship gate | [ORI-1 section](#ori-1--battleplan-native-judge-benchmark-remaining-work) |
| **`decision-invalidations`** + **13-A..E** pipeline | Design reference | Not for policy clashes (**9-RC**); purpose TBD at pickup |
| **D21** | **Not approved** (Chris architecture req ~4:27 PM ET) | Docker **container-per-model** fleet (former **Build Phase 4**) |
| **`agent_invalidation_thresholds`** in **`scoring_config.json`** | Documented under **8-A′′′** | Optional in user repos until local PR ships |
| **D9 tuning** | Open item moved **~10:22 PM ET** | **Epoch-tier** invalidation scope: auto-invalidate **all** `graph` **`decided_by: agent`** decisions vs **subtree-only** when **`agent_invalidation_thresholds`** feel too aggressive — tune with **13L** / local judge PR, not gap-closure |

---

## Managed repo `/battleplan/` layout & project storage {#managed-repo-battleplan-layout--project-storage}

Chris **Dec 31, 2026, ~10:16–10:18 PM ET**. Inventory from code: [`electron/document-types.ts`](../../electron/document-types.ts), [`models.ts`](../../src/app/core/models.ts), [`file-repository.ts`](../../electron/file-repository.ts), [`task-graphs-document.ts`](../../src/app/core/task-graphs-document.ts) (Jan 2027).

**Chris model:** Task graph JSON (**nodes, edges, coords, briefs**) and collateral under **`battleplan/projects/…`** live in the **code repo** (and local mirrors). **`project_config.json`** is today the only **whole-project** file with **no** repo copy because it mixes **secrets** with metadata. **Direction:** split by sensitivity — **no** two committed versions of the same logical file.

### Managed CLI distribution (APPROVED) {#managed-cli-distribution-approved}

| Piece | Rule |
|-------|------|
| **Build** | App repo package (e.g. **`packages/battleplan-cli/`**) → **one** bundled **`battleplan-cli.mjs`** (esbuild / similar), self-contained for Node ≥ Battleplan’s engine |
| **Commit path (proposed)** | **`battleplan/bin/battleplan-cli.mjs`** + **`battleplan/bin/battleplan-cli.version.json`** `{ "cli_version", "battleplan_app_sha", "built_at" }` |
| **Invoke** | `node battleplan/bin/battleplan-cli.mjs score …` / `rules` / `applicable` from repo root |
| **Upgrade** | Battleplan desktop commits new bundle to **`develop`** (**P1** / **battleplan** taxonomy) → **[extended sync](#8-extended-sync-rule-approved)** + steer for in-flight agents |
| **Reject** | Per-repo **`npm install @coin-catcher/battleplan-cli`** or vendoring full package tree in user repos |

### (a) Field inventory — `project_config.json` (`ProjectDocument`)

**Path:** `{BATTLEPLAN_ROOT}/projects/{project_id}/project_config.json` ([`file-repository.ts`](../../electron/file-repository.ts) `PROJECT_FILE`). **Not** pushed to git today.

**Classification:** **S** = sensitive (secret/token); **R** = non-sensitive (candidate repo metadata); **L** = machine-local (chat, UI, runtime); **G** = canonical in git elsewhere (**duplicate** in `project` today).

| Field / block | Type | Class | Notes |
|---------------|------|-------|-------|
| **`project`** | `Project` | mixed | Stripped subgraph on save ([`stripGraphFieldsFromProject`](../../src/app/core/task-graphs-document.ts)); see table below |
| **`messages`** | `ChatMessage[]` | **L** | Project chat; never git |
| **`artifacts`** | `StoredArtifact[]` | **L** | Chat attachments + `local_file` paths |
| **`pending_changes`** | `PendingChange[]` | **L** | Merge/PR tracking UI |
| **`agents`** | `ProjectAgent[]` | **S** + **L** | Library configs; **`api_key`**, **`admin_api_key`** = **S**; rest **R**/refs |
| **`agent_usage_ledger`** | map | **L** | Usage counters |
| **`ui`** | `ProjectUiState` | **L** | Pane width, mindmap zoom/origin |

#### `project` object (`Project` interface) — fields still in `project_config` after graph split

| Field | Class | Notes |
|-------|-------|-------|
| `project_id` | **R** | Stable id |
| `title`, `initial_prompt`, `dar` | **R** | Project metadata / standing context |
| `github_pat` | **S** | Project GitHub PAT |
| `cursor_chat_link` | **S** | Often embeds session/access material |
| `cursor_agent_id`, `latest_run_id` | **L** | Active Cursor session |
| `cursor_use_plan_mode` | **R** | Preference |
| `repo_url`, `release_post_merge_prompt` | **R** | Also in **`task_graphs.json` `git`** when upgraded (**G** duplicate) |
| `starting_ref`, `release_source_ref`, `release_target_ref`, `release_version_branch` | **G** | Legacy mirror; canonical **`task_graphs.json` `git.*`** |
| `map_*`, `mindmap_theme`, `mindmap_placement_*` | **G** / **L** | Canvas in **`task_graphs.json` `mindmap`** (**G**); `mindmap_placement_pending_revert` = **L** |
| `status`, `pending_action` | **L** | Runtime / merge UI |
| `parent_project_id`, `parent_task_id`, `subproject_ids` | **R** | Hierarchy |
| `default_research_agent_id`, `default_code_agent_id`, `default_hermes_connector_id` | **R** | Pointers into **`agents[]`** |
| `prompts` | **G** | Canonical **`task_graphs.json` `prompts`** |
| `task_graph_edges`, `graph_discovery_index`, `task_graph_excluded_task_ids` | **G** | Canonical **`task_graphs.json`** (stripped on save when format ≥ 1) |
| `graph_recovery_session`, `graph_recovery_completed_at`, `task_graph_validation_issue`, `task_graph_allow_accidental_cycles` | **L** | Recovery UI state |
| `mnemosyne_base_path` | **L** | Absolute/local memory store path |
| `task_templates`, `workflows`, `template_instance_run` | **R** / **G** | Templates also under git mirror `battleplan/projects/…/task_templates/` when synced |
| `graph_orchestration`, `gap_audit_history_by_graph` (see [caps](#d2--d22--queue-caps--gap-audit-limits-approved)), `discovery_session` | **L** | Orchestration / audit runtime |
| `agent_library_version`, `graph_of_agents_version`, `task_graphs_format_version`, `battleplan_storage_version` | **L** | Migration markers |
| `created_at`, `updated_at` | **R** | Metadata |

### (a) Field inventory — `task_config.json` (`TaskDocument`)

**Path:** `{BATTLEPLAN_ROOT}/projects/{id}/tasks/{task_id}/task_config.json`. **Not** git-synced.

| Field / block | Class | Notes |
|---------------|------|-------|
| **`task`** | `ProjectTask` | **Not** the brief source of truth — merged with **`task_graphs.json`** in [`listTasks`](../../electron/file-repository.ts) via **`applyTaskGraphsDocument`** |
| **`messages`**, **`artifacts`** | **L** | Per-task chat |
| **`code_output`**, **`research_output`** | **L** | Branch, PR link, paths — runtime after Execute/Review |
| **`task.*` graph fields** (`title`, `brief`, `map_x`, `dependencies`, `brief`, …) | **G** duplicate | Canonical graph row: **`task_graphs.json` `nodes[]`** (+ git **`task-brief.json`**) |
| **`task.cursor_*`, `handoff`, `last_dispatch_decision_ids`, `backend_*`** | **L** | Dispatch / connector runtime |
| **`task.execute_config`**, **`add_workflow_config`** | **L** | n8n wiring (no secrets in schema today) |

**Summary:** **`task_config.json`** = **local task workspace** (chat + outputs + hydrated **`ProjectTask`**). Planning briefs and graph shape belong in **`task_graphs.json`** / repo **`battleplan/`** tree, not a second committed **`task_config`**.

### (b) Split options — repo metadata vs local secrets {#project-split-b1-approved}

Chris **Dec 31, 2026, ~10:22 PM ET** — **b1 APPROVED** in **gap-closure PR**, **Build Phase 1** (with perf / project loading & IPC refactor). **b2** → [deferred safeStorage](#deferred--project-secrets-safestorage-b2).

| Option | Repo | Local secrets | Status |
|--------|------|---------------|--------|
| **b1 (APPROVED)** | **`battleplan/projects/{id}/project.json`** — non-sensitive **`ProjectDocument`** slice (**R** fields; no PAT/keys/links) | **`{userData}/projects/{id}/project.secrets.json`** — gitignored — **`github_pat`**, **`agents[].api_key`** / **`admin_api_key`**, **`cursor_chat_link`**, other **S** keys | **Phase 1** — one-time migration off monolithic **`project_config.json`** |
| **b2** | Same **`project.json`** | Electron **`safeStorage`** / OS keychain | **Deferred** follow-up PR |
| **b3** | Monolithic **`project_config.json`** | — | **Rejected** |

**Still local only (unchanged):** **`messages`**, **`artifacts`**, **`ui`**, **`pending_changes`**, **`agent_usage_ledger`**, orchestration/chat runtime, **`task_config.json`**, machine paths — Phase 1 split does **not** move these to git.

**Repo `battleplan/` tree (non-sensitive):** `projects/{id}/project.json`, **`task_graphs.json`**, **`decision_ledger.json`**, **`scoring_config.json`**, **`version_line.json`**, **`bin/battleplan-cli.mjs`**.

### (c) Guardrails

| Guardrail | Rule |
|-----------|------|
| **Secret-key denylist** | Block keys matching `*_pat`, `*_api_key`, `api_key`, `admin_api_key`, `token`, `password`, `secret` in committed **`battleplan/**` JSON (ESLint/json-schema + **`test-develop`** grep) |
| **CI** | Fail if repo **`project.json`** (or any `battleplan/**/*.json`) matches secret-like values or denylisted keys |
| **`.gitignore`** | **`project.secrets.json`** under userData (and any local secrets path); never in managed repo |
| **Migration** | **Phase 1:** desktop reads legacy **`project_config.json`** → writes git **`project.json`** + local **`project.secrets.json`**; optional transitional read of legacy file |

### (d) Phase placement (amended ~10:22 PM ET)

| Work | Phase |
|------|-------|
| **b1** split + migration + guardrails | **Phase 1** (with perf / **`FileRepository`** / IPC work) |
| **Secret-key denylist + CI on `battleplan/**/*.json`** | **Phase 1** (`test-develop` / verify) |
| **`battleplan/bin/battleplan-cli.mjs`** | **Phase 3** |
| **b2** **`safeStorage`** / keychain | [Deferred](#deferred--project-secrets-safestorage-b2) |

---

## Repo license — MIT-0 (APPROVED) {#repo-license-mit-0-approved}

Chris **Dec 31, 2026, ~10:32 PM ET**. Battleplan (**`coin-catcher/battleplan`**) will be **open source** under **[MIT-0](https://opensource.org/license/mit-0/)** (MIT No Attribution — no restrictions, **no attribution required** for the project’s own code).

**Build Phase 1 deliverables:**

| Item | Rule |
|------|------|
| **`LICENSE`** | Root file with **standard MIT-0** legal text; **APPROVED ~10:33 PM ET:** `Copyright (c) 2026 CoinCatcher` (update year at release as needed) |
| **`package.json`** | `"license": "MIT-0"` (SPDX id) |
| **Electron packages** | **Still** ship **third-party dependency** license notices — e.g. generated **`THIRD_PARTY_NOTICES`** (or equivalent) via **`license-checker`** / **`license-checker-rseidelsohn`** (or project-standard tool) in **`build:electron`** / release pipeline; MIT-0 on Battleplan does **not** replace notices for bundled Apache/GPL/etc. deps |
| **Verify** | Release/desktop artifact includes notices file; CI or `npm run verify` step fails if notices generation missing when deps change (implementation detail) |

**Distinction:** **MIT-0** applies to **Battleplan application source** in this repo; [local model / OpenJev / Qwen tiers](#decision-20--default-bundled-judge-after-qwen25-3b-license-check) remain separate redistribution questions for **weights**, not this repo license.

---

## Deferred — project secrets encryption (b2) {#deferred--project-secrets-safestorage-b2}

Chris **~10:22 PM ET**. Replace plaintext **`project.secrets.json`** with Electron **`safeStorage`** / OS keychain per secret — **not** gap-closure PR (depends on desktop encryption UX). **b1** ships plaintext local secrets file with **`.gitignore`**.

---

## D2 / D22 — Queue caps & gap-audit limits (APPROVED) {#d2--d22--queue-caps--gap-audit-limits-approved}

**Status: APPROVED** — Chris **Dec 31, 2026, ~10:29 PM ET** (all three caps). Drafted ~10:27–10:28 PM ET; closes former **50 vs 500** open row.

#### Code verification — `gap_audit_history` (Jan 2027 checkout)

| Question | Finding |
|----------|---------|
| **Where written?** | `LocalEngine.appendGapAuditHistory` only — appends summary row after each gap-audit completes ([`local-engine.ts`](../../src/app/data/local-engine.ts) ~5189–5192). |
| **Current cap** | **500** project-wide (`history.slice(-cap)`). |
| **Any reads for behavior?** | **No** — repo-wide grep shows **zero** consumers besides append + `Project.gap_audit_history` type on [`models.ts`](../../src/app/core/models.ts). Not used for dispatch, dedupe, scorer, badges, or idempotency. |
| **What actually holds operational state?** | **`project.graph_orchestration.gap_audit`**: `in_flight` (blocks dispatch via [`orchestrationGapAuditBlocksDispatch`](../../src/app/core/orchestration-gap-audit.ts)), `pending_structural` (structural hold → **4-A′** / **Approvals**), `amendment_log` (last **100** entries — **revert** UI uses this via `revertOrchestrationGapAuditAmendment`, exposed in store as `gap_audit.amendment_log`). |
| **Retrospective-only?** | **Yes** today — `GapAuditHistoryEntry` is audit_id, counts, trigger_task_ids, timestamp; suitable for a **trimmed per-graph log**, not for correctness. |

#### (1) `gap_audit_history` — 50 per task graph (**APPROVED ~10:29 PM ET**)

Replace flat **`project.gap_audit_history[]`** with **`gap_audit_history_by_graph: Record<graph_id, GapAuditHistoryEntry[]>`** (or equivalent), **50 entries per graph**, prune oldest on append.

**Verification (Jan 2027):** nothing reads this array for behavior — **no split required** beyond keeping **`graph_orchestration.gap_audit`** as the operational home for **`in_flight`**, **`pending_structural`**, and **`amendment_log`** (revert). The per-graph log remains **retrospective-only**. Optional UI: recent audits per graph.

#### (2) `decision_conflicts_pending` — 50 per project (**APPROVED ~10:29 PM ET**)

| Rule | Detail |
|------|--------|
| **Cap** | **50** pending rows (`status: 'pending'`) project-wide |
| **Eviction** | **Never** silently drop — at cap, **refuse** new conflict ingest with explicit error/trace |
| **Dispatch** | When **≥ 50** pending, **pause `autoDispatchReadyTasks`** for that project until Chris resolves/dismisses enough rows (**same spirit** as `orchestrationGapAuditBlocksDispatch`) |
| **UI** | **Conflicts** tab count reflects full queue; badge drives triage |

Engine: extend dispatch gate (or project-level `dispatchBlockedReasons`) alongside gap-audit / rule-conflict withholds.

#### (3) Per-audit new-task cap — default 10 (**APPROVED ~10:29 PM ET**)

| Rule | Detail |
|------|--------|
| **Config** | **`scoring_config.json`** → e.g. `gap_audit_max_new_tasks_per_audit` (default **10**) |
| **Count** | In one gap-audit reply, count structural **`add_node`** + **`graduate_fog`** ops across **auto + structural** proposals before applying (**[`GraphDeltaOp`](../../src/app/core/graph-delta.ts)**) |
| **If over N** | **Do not** auto-apply any part of that audit’s graph delta — route **whole change** to **E-review** / **Needs attention → Approvals** (**4-A′**), same as high blast-radius structural hold |
| **Rationale** | Large graph sprawl from a single audit needs human review, not silent auto-add |

---

## Gap-closure PR — decisions and sub-details still open {#gap-closure-pr--decisions-and-sub-details-still-open}

**Policy decisions:** closed for gap-closure (**~10:35 PM ET**). **Implementation** tracks [**BUILD-CHECKLIST**](auto-analyze-graph-orchestrate-BUILD-CHECKLIST.md).

**Not gap-closure blockers:** **D11 / factory** (`versions check`) — [deferred factory](#deferred--battleplan-project-onboarding--software-factory); optional target-repo **`AGENTS.md`** for **6-T** impact-analysis tags (follow-up doc).

---

## Post-gap PR checklist (human)

- [ ] Chris approves this plan.
- [ ] Implementation on `cursor/auto-analyze-graph-orchestrate-61b3`.
- [ ] `npm run verify` green.
- [ ] `REPORT.md` updated.
- [ ] **Chris or Battleplan** opens PR to `develop` (not the agent).

---

## Open research items

### ORI-1 — Battleplan-native judge benchmark (remaining work)

**Deferred** — not in gap-closure PR ([local agents](#deferred--follow-up-pr-local-agents)).

**Desk research completed** **Dec 31, 2026** → [Open research: benchmark comparison](#open-research-benchmark-comparison-invalidation-judge-candidates) under **Decision 20**.

**Gate before shipping the approved default (`Qwen3.5-4B` bundle)** for **invalidation** (not blast radius): On Battleplan’s **pinned** **llama.cpp** / **node-llama-cpp** build, confirm **`Qwen/Qwen3.5-4B`** with **`enable_thinking: false`** and the **Battleplan yes/no chat template** on **evidence cards** yields **well-formed single-token `Yes` / `No`** with **sensible logprob mass** (runtime logprobs are assumed — **Chris**). Run labelled **invalidation** fixtures for **`Qwen2.5-1.5B`**, **`Qwen3.5-2B`**, **`Qwen3.5-4B`** — report **AUROC**, **ECE**, **Brier**, **p50/p95 latency**, **peak RAM** at card sizes **~2k, 8k, 32k, 100k** input tokens (*accuracy/latency targets **to-be-measured***). **Pass** → ship **20-A′** bundle + begin **per-scope-tier** shadow→promote. **Fail** → **fallback bundle `Qwen2.5-1.5B`** (**F0**) until remediated.

---

## Open questions (non-blocking)

**This PR:** see consolidated table [Gap-closure PR — still open](#gap-closure-pr--decisions-and-sub-details-still-open).

**Local agents follow-up PR:** **13L**, **13-E** label, **D14–D19**, **ORI-1**, shadow promotion, **D21** Docker UX, TypeSafe Jev escalation, **20-E** commercial **3B** — tracked under [deferred local agents](#deferred--follow-up-pr-local-agents).

*Plan author: implementation agent. **Gap-closure PR (binding):** full register through **MIT-0**, **D3**, **D2/D22 caps**, **D24 xvfb**, **8 form UX** (~10:34 PM ET). **Still open for this PR:** [BUILD-CHECKLIST generation](#gap-closure-pr--decisions-and-sub-details-still-open) only. **Deferred:** **20-A′**, judge stack, **D21**, factory **D11**.*