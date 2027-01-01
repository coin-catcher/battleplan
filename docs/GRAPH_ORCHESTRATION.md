# Task graph orchestration

Battleplan persists an orchestration run on each `Project` as `graph_orchestration`. The run interprets `task_graph_edges` (tree, ordering, fork, join, cycle) — the same dependency plan stored with each task’s brief in `task_graphs.json` — builds the list of tasks that **can execute** (prerequisites met, dispatchable kind, complete saved brief, not paused), picks **one** task per advance via `orchestrationDispatchBatch` sorted by `order` then `title` (serial Cursor agent interaction), records transitions, and recovers in-flight agent runs after reload.

## Ownership

**The orchestrator owns all automatic graph execution.** When a task reaches `DONE` (after the `ANALYZE` gap-audit phase completes), the next wave is dispatched only while `graph_orchestration.status === 'running'`. Merge / no-human-review paths enter **`ANALYZE`** first (dependents still blocked); see `TASK_STATUS_TRANSITIONS.md`. There is no legacy auto-dispatch outside an active run. Single-task **Execute** is still explicit; chained graph progress requires **Run task graph** / **Run subgraph** (or **Execute Children**, which starts a descendants-only subgraph run).

**REVIEW** is the human-review gate when the agent needs grilling or merge cannot proceed automatically. Task agents are instructed to append `NO_HUMAN_REVIEW_NEEDED` when grilling decisions are clear; Battleplan reads the token from the assistant transcript and/or Cursor `run.result`, then auto-approves (PR create/merge → **`ANALYZE`**). When the task branch is already identical to Source (no commits left to merge) but the agent still sends `NO_HUMAN_REVIEW_NEEDED`, Battleplan enters **`ANALYZE`** without opening a PR, runs the per-task gap audit, then **`DONE`**. The alias `NO_HUMAN_REVIEW_REQUIRED` is also accepted. Agent-led review of prior outputs still belongs on **Critique** tasks downstream.

## Run lifecycle

- **Start:** Mindmap **play** (`|>`) on a task with children — runs that task and its descendants under orchestration.
- **Stop / pause (run):** Mindmap toolbar **Stop Execution** and **Pause Execution** while a run is active.
- **Pause (task):** Mindmap **pause** (`‖`) on child tasks (toggle per task; dimmed fill when paused).
- **While running:** Mindmap **play** on task A starts orchestration with `root_task_id = A` (scope = A and descendants). The next task is the first entry in `orchestrationExecutableTasks` sorted by `order` then `title` — typically A when it is still `TODO` and dependency edges allow it. **First-time tasks** (no `cursor_agent_id` yet) dispatch through `executeTask` → `launchWithFirstMessage`, which creates the Cursor agent and moves the task to `DOING`. While any scoped task is `DOING`, `REVIEW`, or `ANALYZE`, orchestration dispatches nothing else. When a task’s Cursor run finishes in **plan** mode with plan/build-spec evidence and no implementation branch yet, orchestration automatically sends `CURSOR_EXECUTE_PLAN_USER_MESSAGE` with `mode: agent` (same as clicking **Build** in the UI) so the agent continues in implementation mode without waiting for a human click. After a task reaches `DONE` (post-`ANALYZE` gap audit) and completion routines finish, the next executable task dispatches through `LocalEngine.executeTask` with graph-based upstream inputs. Tasks that already have a Cursor agent are **re-executed** with a new run on the **same** Cursor chat (history preserved): the orchestrator sends a continuation message with updated upstream inputs, cross-graph rationale, and `NO_HUMAN_REVIEW_GRILLING_INSTRUCTION`, asking the agent to re-evaluate objectives rather than restarting from scratch. Completing or approving a task triggers the next step when `status === 'running'`.
- **Pause task:** Excludes a task from dispatch without changing its mindmap status (orchestrator pause).
- **Pause / resume run:** Halts or resumes automatic dispatch for the active run.
- **Stop:** Ends the run; no further automatic dispatch until a new start.
- **Recovery:** On each **project load** — restoring the app session (last open project), switching to a cached project tab, or cold-opening a project — `reconcileGraphOrchestration` re-reads in-flight tasks and `last_agent_runs`, then re-attaches agent communication watches.

## Persistence

`graph_orchestration` is stored in `project_config.json` with:

- `run_id`, optional `root_task_id`, optional `descendants_only`, `status`, `paused_task_ids`, `active_task_ids`, `last_agent_runs`, and `transitions`.

Agent polling stays in **AgentService** (`AgentCommunicationsService`, `ensureTaskWatch` / `syncTaskWatches`); orchestration does not call `registerPendingReply` or poll Cursor directly. Cursor `get_agent_run` calls are queued globally (spacing + dedupe) and background poll intervals increase when many tasks are in flight, to stay under API rate limits.

## Diagnostic trace

While a project is open, `LocalEngine` appends an in-memory ring buffer (`graph-orchestration-trace.ts`, up to 800 entries per project) for orchestration debugging: function enter/exit/handoff, executable task selection, dispatch errors, Cursor `createAgent` / `createRun` (including `agent_busy` → steer retries), task status transitions, and orchestration-triggered auto-build after plan runs.

Open **Settings → Task Graph Orchestration Trace…** (desktop menu) or **Orchestration trace…** on the mindmap toolbar, then **Copy** to paste the log into an issue or chat. Traces are per Battleplan session and cleared with **Clear** or when the app restarts.

## Related modules

- `src/app/core/graph-orchestration.ts` — pure planning, scope, pause, completion, recovery helpers
- `src/app/core/graph-orchestration-trace.ts` — session trace log and formatting
- `src/app/core/task-ready.ts` — dispatch candidacy and prerequisites
- `src/app/data/local-engine.ts` — `startGraphOrchestration`, `advanceGraphOrchestration`, stop/pause APIs
