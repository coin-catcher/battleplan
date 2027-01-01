# Task workflow lifecycles

Battleplan **workflow stencils** (`task_kind` / `node_kind`) specialize how agents behave when you **Execute** or chat on a task. They complement the pstack **task brief** and are injected into Cursor / research-agent system prompts.

## Idea → PR pipeline

Typical flow:

1. **Brainstorming** — multi-round grilling on the seed idea; when ready, **Generate Tasks** on that node.
2. **Task graph** — research, code, architect, and critique nodes with edges (fork/join/loops).
3. **Execute** — each task runs with its workflow preamble until DONE/REVIEW.
4. **Critique loops** — failed critique sends rework guidance upstream (cycle edges with `break_condition`).

## Brainstorming (`node_kind: brainstorm`)

- **Initial prompt**: user’s idea seed.
- **Agent behavior**: Matt-style grilling — each round reflects user input, adds ideas/facts (web, repo, context), presents **distilled understanding**, surfaces **GAPs** via the mandatory **frontier probe** (`brainstorm-frontier-probe.ts`), and asks **follow-up questions**.
- **Completion**: human declares readiness; agent delivers step-6 grilling output (subtask table, gap graph, not-in-scope, decisions) then summarizes handoff for **Generate Tasks** (no product code in this task).
- **Defaults**: `loop_mode: HITL`, lifecycle `discover`, brief scope/verify tuned in `task-workflow-lifecycle.ts`.
- **Abandon / continue**: **Abandon Brainstorming** clears `discovery_session` and sets `brainstorming_abandoned` on the task (task status stays active unless it was `DOING`, then `REVIEW`). Reopening the task no longer auto-resumes Start Discovery. **Continue Brainstorming** (when abandoned) or **Send** after abandon/`DONE` clears the flag and injects a **new session** preamble (full grilling restart, not “continue round”). **Start Discovery** also clears abandonment.

### Scoped graph re-audit (partial graphs)

When only some discovery partitions need work (e.g. 5 of 8 graphs, skipping **DONE** graphs), use `buildScopedTaskGraphGapAuditMarkdown` in `brainstorm-frontier-probe.ts` with:

- `gitTaskGraphsPath`: `battleplan/projects/{project_id}/task_graphs.json`
- `includeGraphIds`: the `graph_id` values to amend
- `excludeGraphIds`: completed or frozen partitions

The agent reads/writes the git-syncable **task graphs** file (edges, coordinates, briefs on nodes), emits `TASK_BRIEF_PATCH` blocks, and optional `graph-delta` JSON.

### UI walkthrough (brainstorm / discovery root task → Chat tab)

1. Open the **brainstorm / discovery root** task (any tab — the **Task graph gap audit** panel sits above Chat / Details / Graph).
2. Under **Task graph gap audit**, use two lists (partitions come from each task’s `graph_id`, or—when children lack `graph_id`—one partition per **direct child** of the selected brainstorm task):
   - **Search for GAPs** — partitions to read and analyze (all open graphs by default).
   - **Amend to fix GAPs** — partitions the agent may edit (writable only; amend automatically includes search).
3. Click **1. Sync & push task graphs** — writes the local mirror and, when GitHub token + repo URL are set, commits/pushes `task_graphs.json` on the project **Source Branch**.
4. Click **2. Run gap audit (Send)** — syncs again, then sends the scoped audit prompt (search vs amend graph ids + Source Branch) to this task’s agent chat.
5. Review the agent reply (GAP list, `TASK_BRIEF_PATCH`, and/or fenced `graph-delta` / `task_graphs.json` JSON). Reply in chat if you want changes before applying.
6. Apply updates locally:
   - **3. Apply gap audit from last reply** — merges `graph-delta` ops or inline `task_graphs.json` from the latest assistant message; **or**
   - After the agent pushes on GitHub, click **Pull task graphs from Source Branch** (fetches `task_graphs.json` on Source Branch via the API).
7. The mindmap and task briefs refresh from the merged local configs.

**Legacy single-file projects:** the first time you open a project whose graph data still lives inside `project_config.json`, Battleplan shows **Upgrading to the new project format…** (OK only). OK splits `task_graphs.json`, marks the format version, and commits/pushes task graphs to the **Source Branch**.

No manual code or `buildScopedTaskGraphGapAuditMarkdown(...)` in the terminal — the buttons call that logic for you.

### Orchestration auto gap audit

While **`graph_orchestration.status`** is `running` or `paused`, Battleplan can run the same scoped GAP audit automatically after task completions (default cadence: every completion). The audit runs on the resolved **brainstorm / discovery host** task, emits fenced **`auto-amendments`** and **`structural-proposal`** JSON blocks, auto-applies Low/Medium **brief** patches (blast-radius rubric), and queues **structural** ops for human approval before dispatch resumes. See `docs/specs/auto-analyze-graph-orchestrate.md` and toolbar badges when an audit is in flight or structural approval is pending.

### Decision ledger

Human and agent decisions answered during grilling are stored in git-synced **`decision_ledger.json`** (alongside `task_graphs.json`). On each downstream **Execute**, Battleplan injects a **Decisions already made — do not re-ask** block into the Cursor prompt. View entries on the task **Analyze** tab; sync with **Sync & push task graphs** (ledger mirror is included).

### Retroactive graph gap audit (existing projects)

If the task graph was built **before** the frontier probe, paste **`BRAINSTORM_TASK_GRAPH_RETRO_GAP_SCAN_MARKDOWN`** from `src/app/core/brainstorm-frontier-probe.ts` into the **first / root task** initial prompt (or send it as the first chat message on that task). The prompt is **Markdown only** (headings, lists, bold, indented code examples)—no HTML tags or rich-text markup required. Battleplan stores and forwards it as plain text. The agent inventories the graph, runs the probe project-wide, emits a GAP register, and outputs `TASK_BRIEF_PATCH` blocks with full replacement brief text for each task that needs fixing.

Each Battleplan task’s Cursor run link is stored on the task as **`cursor_chat_link`** (and on the project when launched from the project). Format: `https://cursor.com/agents/<bcId>`.

## Research (`node_kind: work`, `output_type: research`)

- **Grill first**: confirm research plan and **definition of done** (output shape and quality).
- **Then research**: artifacts under `research/{project_id}/{task_id}/`.
- **Before done**: self-check against DoD; report **blockers** to the human if not met.

## Critiquing (`node_kind: critique`)

- **Dispatchable** (unlike human-only `decision` / `fog` nodes).
- **Grill first**: agree on goal, **rubric**, and **pass threshold** with the human.
- **Review** upstream commits/artifacts; **PASS** or **FAIL** with rework guidance for the next cycle.
- Mindmap uses the **diamond** (decision) shape.

## Code & architect

- **Code**: standard agent-branch implementation preamble plus a **mandatory definition of done** (unit tests updated, lint passes, build succeeds, tests pass with coverage > 80%). Enforced in task briefs and execute/feedback prompts (`core/code-task-dod.ts`).
- **Architect**: cross-task commit review and consolidation preamble.

## UI

The task **Chat** tab shows a one-line **workflow hint** when the selected task uses a specialized stencil. Full brief fields remain on **Task Details**; no separate UI is required for grilling rounds (chat transcript is the session).

## Code references

| Piece | Location |
|--------|-----------|
| Workflow inference & prompts | `core/task-workflow-lifecycle.ts` |
| Brief defaults | `applyTaskBriefDefaults` in `core/task-lifecycle.ts` |
| Execute / chat wiring | `local-engine.ts` → `launchWithFirstMessage`, `sendResearchLibraryMessage`, `feedbackPrompt` |
| Generate Tasks kinds | `core/workflow-task-kind.ts`, `docs/GENERATE_TASKS.md` |
