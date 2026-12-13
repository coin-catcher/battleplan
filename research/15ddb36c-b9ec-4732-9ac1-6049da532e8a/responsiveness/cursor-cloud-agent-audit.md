# Audit — Battleplan ↔ Cursor Cloud Agents (v1 API)

**Symptoms reported (2026-12-13):**

- Chat stuck on **“Waiting for Cursor…”** with no further updates.
- **First assistant message** appears (e.g. grilling: “multiple decisions we need to make”), then **no follow-up** text.
- **Premature DOING → REVIEW** before the agent’s true completion turn.

**Integration surface:** `BrowserCursor` → `https://api.cursor.com/v1/agents/*` (not the TS SDK in-app; direct REST + SSE stream). **AgentService** = `AgentCommunicationsService` (background polls). **Foreground** still uses `BattleplanStore.watchTask` / `poll` + global `pendingReply` for “Waiting for Cursor…”.

---

## Architecture (today)

```mermaid
flowchart LR
  UI[Task / Project chat UI]
  Store[BattleplanStore]
  AgentSvc[AgentService]
  Engine[LocalEngine]
  Cursor[BrowserCursor REST + SSE]

  UI -->|Send / Execute| Store
  Store -->|createRun / listTaskMessages| Engine
  AgentSvc -->|poll listTaskMessages| Engine
  Engine --> Cursor
  Store -->|foreground watchTask poll| Engine
```

| Component | Role |
| --- | --- |
| `BrowserCursor` | `createAgent`, `createRun`, `listRuns`, `getRun`, `streamRunText` (SSE) |
| `LocalEngine.importFinishedRuns` | Only processes runs in `TERMINAL_RUN` (`FINISHED`, `ERROR`, …) |
| `LocalEngine.importActiveRunTranscript` | **Added:** in-flight runs via `getRun` + `streamRunText` |
| `isWorkflowTerminalAgentReply` | Gates chat “answered” + `applyTaskRun` → REVIEW |
| `AgentService` | 3s poll, `registerPendingReply`, broadcast to store |

---

## Root causes (code + API behavior)

### 1. No in-flight transcript import (fixed)

`importFinishedRuns` **skipped** `RUNNING` / `WAITING_FOR_BACKGROUND_WORK` runs. Cursor only puts full **`result` on terminal runs**; live text is on **`GET …/runs/{runId}/stream`** (assistant deltas). Battleplan polled `listTaskMessages` but never pulled stream text until the run ended → **empty chat + eternal “Waiting for Cursor…”**.

### 2. `FINISHED` ≠ workflow complete (fixed)

`isWorkflowTerminalAgentReply` previously returned **`true` for any terminal run status**, so a **grilling** message with `status: FINISHED` triggered `applyTaskRun` → **REVIEW** and stopped DOING watches, even while the human still owed answers.

**Fix:** Terminal status requires substantive completion heuristics; **`looksLikeGrillingAwaitingHuman`** blocks premature workflow transition.

### 3. Stale assistant text (mitigated)

`shouldReplaceAssistantText` only replaced empty/placeholder text, so **stream growth** did not update chat. **Fix:** replace when new text extends or lengthens previous.

### 4. Cursor API evolution (document / follow-up)

Public Cloud Agents API (beta):

- New active status **`WAITING_FOR_BACKGROUND_WORK`** (not in `TERMINAL_RUN` — OK).
- **One active run per agent**; follow-up without `delivery: "steer"` → **409 agent_busy** — Battleplan queues the user message, shows **Cursor Busy...waiting**, and uses **`delivery: "steer"`** for approve/build follow-ups while busy.
- Coordinator agents may emit **multiple assistant segments per run** (`turn-ended` / `interaction_update`) — polling + stream per tick is minimum; ideal: long-lived **agent-level stream** (SDK).

### 5. Duplicate polling (open)

`AgentService` and `BattleplanStore.watchTask` both call `listTaskMessages` with full sync when panel focused. `stopWatch()` resets `pendingReply` — confusing UX. **Recommendation:** route all sync through **AgentService**; UI binds to store + `observeTask` only.

---

## Recommended fixes (priority)

| P | Item | Status on branch |
| --- | --- | --- |
| P0 | Import active run transcript on sync (`importActiveRunTranscript`) | **Implemented** |
| P0 | Tighten `isWorkflowTerminalAgentReply` (no FINISHED blanket; grilling guard) | **Implemented** |
| P1 | Grow assistant text in cache (`shouldReplaceAssistantText`) | **Implemented** |
| P1 | Handle **409 agent_busy** — queue user message, show **Cursor Busy...waiting** | **Implemented** |
| P2 | Consolidate foreground watch into AgentService; `chatAgentWaitMode` | **Implemented** |
| P2 | Subscribe to agent-level SSE for coordinator multi-turn | **Not implemented** |
| P1 | Surface grilling / build-spec in Battleplan (`agent-interaction-prompt`, Approve build) | **Implemented** |
| P3 | Provider matrix doc (Cursor shipped, others via same AgentService API) | Research pending |

---

## How to verify

1. Send on a code task with Cursor agent → see assistant text **while run is RUNNING** (stream import).
2. Grilling reply → task stays **DOING** or moves to **REVIEW** only when not classified as grilling; no REVIEW on interim ack alone.
3. Switch to another task → AgentService continues poll; reopen first task → transcript persisted.
4. When run truly completes (branch pushed or `NO_HUMAN_REVIEW_NEEDED`), **REVIEW** + terminal reply detection.