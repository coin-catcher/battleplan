/** Mandatory grilling instructions for Brainstorm tasks (frontier + gap discovery). */
export const BRAINSTORM_FRONTIER_PROBE_MARKDOWN = `## Frontier probe (mandatory before closing spike or scoping a code task)

You are probing the frontier of what is known. Do NOT treat work-package IDs (WP-N) as complete task graph nodes until each WP has an owning Battleplan task with subtasks and acceptance criteria.

### Step 1 — Work-product closure
For the current task's stated WPs, list every deliverable in work-package-definitions (or companion spec). For each deliverable, answer:
- OWNER: which Battleplan task title owns implementation?
- EVIDENCE: what file path or command proves done?
- STATUS: done | spec-only | missing task

If OWNER is "spec sub-ID" (e.g. LCP-T10) or "downstream WP" without a queued task, record a GAP.

### Step 2 — Homonym scan
List every WP-N referenced in the project. If the same number appears in another partition (e.g. sbf WP-4 vs mds WP-4), disambiguate in the task title.

### Step 3 — Cross-repo surfaces
For storage/auth tasks, explicitly check: frontend/, faas/, battleplan docs, Terraform. If Angular references requestTypes that are absent from protected-api-map.md or faas ROUTES_JSON, that is a GAP.

### Step 4 — Enablement vs stub
If code can ship with feature flags disabled, state:
- SAFE DEFAULT for MVP ship
- What must exist before flipping enabled: true
If stubs exist without backend registration, GAP must be owned by the same code task or an explicit child — never orphan.

### Step 5 — Consolidation question (ask human)
"When N gaps are all prerequisites for one epic, should we expand the current task's subtasks ST-x instead of spawning N scattered tasks?"
Present: expand single task | split by repo (frontend vs faas) | split by WP — with pros/cons.

### Step 6 — Grilling output required
Before handoff APPROVED, produce:
1. Subtask table (ID, title, depends, acceptance one-liner)
2. Mermaid or ordered list covering ALL gaps found in steps 1–4
3. Explicit "not in scope" with sibling task titles
4. Decision options for any ambiguous scope (table: option | pros | cons | recommendation)

Do not mark code task complete until human confirms acceptance criteria in chat.`;

const RETRO_GAP_SCAN_BODY_AFTER_PROBE = `Additionally for **each existing task** in the graph, score:
- **OWNER clarity** — one task owns each deliverable; no orphan WP/sub-ID.
- **Brief completeness** — acceptance + verify name evidence (path, command, or API contract).
- **Edge sanity** — prerequisites match real blockers; no missing join/fork for parallel work; cycles have \`break_condition\`.
- **Status honesty** — DONE/REVIEW tasks must have evidence cited in brief or REPORT; otherwise GAP.

## Required outputs (in order)

### 1. Graph inventory snapshot
Table: \`task_id\` | title | status | kind | parent(s) | notes (1 line).

### 2. GAP register
For each GAP: \`GAP-ID\`, description, affected WP/deliverable, **current owner task** (or \`none\`), severity (blocks ship | blocks MVP | documentation), recommendation (patch brief | new child task | new sibling | merge tasks).

### 3. Mermaid or ordered dependency view
Show tasks **and** annotated GAP nodes (dashed) until each GAP has an owner.

### 4. Proposed brief patches (mandatory format)
For **each existing task** that needs a change, emit one block in this shape (plain text; no HTML):

    TASK_BRIEF_PATCH: <task_id> — <title>
    FIELDS_CHANGED: goal | scope | acceptance | verify | …
    ---
    goal: <full replacement or "unchanged">
    scope: ...
    context: ... (cite specs, WPs, homonym disambiguation)
    acceptance: ... (testable, owned deliverables only)
    verify: ... (commands/paths; include frontier closure for that task's WPs)
    forbidden: ... (include "do not close until GAP-xxx resolved" where needed)
    report: ...
    standing: ...
    RATIONALE: <1–3 sentences tied to GAP-ID(s)>

Do **not** hand-wave ("tighten acceptance"); write the **exact** brief text Battleplan should store.

Optional: same structure using \`graph-delta\` JSON \`patch_node\` with a \`brief\` object for tooling import.

### 5. New tasks (only if GAP has no owner)
Propose new tasks as a small table (title, parent task_id, edge kind, suggested brief one-liners). Ask the human whether to **Generate Tasks** / add nodes vs expanding an existing parent's subtasks (step 5 consolidation).

### 6. Human decisions
List open questions and the consolidation choice (expand single task | split by repo | split by WP) with pros/cons. **Stop** until the human approves the patch list and any new tasks.

## Rules

- **Do not** mark any task DONE or edit the repo product code in this audit pass unless the human explicitly asks.
- **Do not** delete tasks; recommend ABANDON or merge only with human approval.
- After approval, the human applies brief patches in Battleplan (task editor) or via approved graph-delta; you may execute a follow-up turn to apply patches if the harness allows.
- Re-run this audit after major graph edits until the GAP register is empty or every GAP is accepted as deferred with a named owner and acceptance criteria.`;

const RETRO_GAP_SCAN_INTRO = `You are reviewing an **existing Battleplan task graph** that may have been created before the frontier-probe grilling rules. Your job is to audit the whole graph, find GAPs and weak briefs, and propose **concrete brief updates** for existing tasks—without implementing product code in this turn.

## Inputs you must load first

1. **All project tasks** — every \`ProjectTask\`: \`task_id\`, \`title\`, \`status\`, \`output_type\`, \`node_kind\`, \`lifecycle_phase\`, parent/child links, ordering/fork/join/cycle edges (\`task_graph_edges\` or legacy \`dependencies\` / \`sibling_dependencies\`).
2. **Every task brief** — all nine fields: GOAL, SCOPE, CONTEXT, ACCEPTANCE, VERIFY, TIMEBOX, FORBIDDEN, REPORT, STANDING.
3. **Project specs** — work-package-definitions, partition JSON, README/design docs, and repo paths referenced by tasks (especially cross-repo: frontend/, faas/, battleplan, Terraform).

Treat this chat task as the **coordinator**: you may read sibling tasks from the Battleplan project export, IndexedDB/API mirror, or git \`battleplan/\` collateral—use whatever the human points you at if not already in context.

## Audit method (apply project-wide)

Run the frontier probe **for every work package and deliverable touched by any task in the graph**, not only this node:

`;

/**
 * Drop into the **first task** (root brainstorm or research anchor) on an existing project
 * whose graph was built before the frontier probe. Agent scans the full graph, records GAPs,
 * and proposes brief patches (and optional new tasks) for human approval.
 */
export const BRAINSTORM_TASK_GRAPH_RETRO_GAP_SCAN_MARKDOWN = [
  RETRO_GAP_SCAN_INTRO,
  BRAINSTORM_FRONTIER_PROBE_MARKDOWN,
  RETRO_GAP_SCAN_BODY_AFTER_PROBE,
].join('\n\n');

const SCOPED_GRAPH_AUDIT_EXTRA = `## Scoped task graphs (this session)

Read and update the git-syncable graph document at the path below. It contains \`task_graph_edges\`, mindmap coordinates, and per-node briefs—**not** API keys or chat history (those stay in local \`project_config.json\`).

- **Source branch (read/write for task graphs):** SOURCE_BRANCH
- **Task graphs file (commit to repo on Source Branch):** \`GIT_TASK_GRAPHS_PATH\`
- **Search for GAPs (read-only):** SEARCH_GRAPH_IDS
- **Amend tasks/briefs/edges (writable):** AMEND_GRAPH_IDS

You may read tasks in **search** graphs for context, but **only** mutate nodes whose \`graph_id\` is listed under **amend**. Do not patch, add, or rewire graphs outside the amend list.

When proposing changes, emit:
1. Updated \`task_graphs.json\` scoped to **amend** graphs only (full file or JSON patch), **and**
2. A \`graph-delta\` proposal JSON (\`ops\`: \`patch_node\`, \`add_node\`, \`add_edge\`) touching **amend** graphs only.

Reference \`graph_id\` on every new or patched node.`;

const ORCHESTRATION_MACHINE_OUTPUTS = `### Required machine outputs (orchestration mode)

Emit exactly two fenced JSON blocks:

1. \`auto-amendments\` — graph-delta proposal with ONLY \`patch_node\` ops where each patch sets \`brief\` (and optionally \`prompt\` only if identical to prior execute intent). No \`title\`, \`node_kind\`, or \`loop_mode\` changes.

2. \`structural-proposal\` — graph-delta proposal with any \`add_node\`, \`add_edge\`, \`graduate_fog\`, \`resolve_decision\`, title/kind changes, or \`task_graphs.json\` wholesale edits. If none, use \`{ "proposal_id": "...", "source": "runtime_proposal", "created_at": "...", "ops": [] }\`.`;

const ANALYZE_PHASE_GAP_AUDIT_SCOPE = `## Analyze-phase gap audit (automatic)

This audit runs from the **graph root** task when a scoped task enters ANALYZE. **All tasks in the graph** below are in the search set. Do **not** use per-partition Search/Amend graph_id pickers for this run.

### Changeable tasks — full critique

Apply full frontier probe and brief critique. You may emit \`patch_node\` ops **only** for tasks listed here (status not DONE/ABANDONED). Tasks marked \`downstream-of-trigger\` need extra scrutiny.

CHANGEABLE_TASKS

### Completed tasks — context, light critique, fix-forward only

Read for context and light critique only. **Never** emit \`patch_node\` on these tasks. If you find a real gap in completed work, propose a **new follow-up task** via \`structural-proposal\` (\`add_node\` / \`add_edge\`), consistent with fix-forward policy.

COMPLETED_TASKS

- **Graph root (coordinator):** GRAPH_ROOT_TASK_ID
- **Triggering task (just accepted):** TRIGGER_TASK_ID
- **Git task graphs path:** \`GIT_TASK_GRAPHS_PATH\` on **SOURCE_BRANCH**`;

export function buildAnalyzePhaseOrchestrationGapAuditMarkdown(options: {
  gitTaskGraphsPath: string;
  sourceBranch: string;
  graphRootTaskId: string;
  triggerTaskId: string;
  changeableTaskLines: string;
  completedTaskLines: string;
  orchestrationAppendix: string;
}): string {
  const scopeBlock = ANALYZE_PHASE_GAP_AUDIT_SCOPE
    .replace('CHANGEABLE_TASKS', options.changeableTaskLines.trim() || '(none)')
    .replace('COMPLETED_TASKS', options.completedTaskLines.trim() || '(none)')
    .replace('GRAPH_ROOT_TASK_ID', options.graphRootTaskId)
    .replace('TRIGGER_TASK_ID', options.triggerTaskId)
    .replace('GIT_TASK_GRAPHS_PATH', options.gitTaskGraphsPath)
    .replace('SOURCE_BRANCH', options.sourceBranch.trim() || 'develop');
  const base = [
    BRAINSTORM_TASK_GRAPH_RETRO_GAP_SCAN_MARKDOWN,
    scopeBlock,
    ORCHESTRATION_MACHINE_OUTPUTS,
    '### Amend rules (analyze phase)',
    '- `auto-amendments` patch_node ops must target **changeable** task ids only.',
    '- DONE/ABANDONED gaps → `structural-proposal` add_node follow-up (max new tasks per audit applies).',
  ].join('\n\n');
  return [base, options.orchestrationAppendix].filter(Boolean).join('\n\n');
}

export function buildOrchestrationScopedGapAuditMarkdown(options: {
  gitTaskGraphsPath: string;
  sourceBranch: string;
  searchGraphIds: string[];
  amendGraphIds: string[];
  orchestrationAppendix: string;
}): string {
  const base = buildScopedTaskGraphGapAuditMarkdown({
    gitTaskGraphsPath: options.gitTaskGraphsPath,
    sourceBranch: options.sourceBranch,
    searchGraphIds: options.searchGraphIds,
    amendGraphIds: options.amendGraphIds,
  });
  return [base, ORCHESTRATION_MACHINE_OUTPUTS, options.orchestrationAppendix].filter(Boolean).join('\n\n');
}

export function buildScopedTaskGraphGapAuditMarkdown(options: {
  gitTaskGraphsPath: string;
  sourceBranch: string;
  searchGraphIds: string[];
  amendGraphIds: string[];
}): string {
  const search = options.searchGraphIds.filter((id) => id && id !== '__ungrouped__');
  const amend = options.amendGraphIds.filter((id) => id && id !== '__ungrouped__');
  const formatIds = (ids: string[]) => {
    if (!ids.length) return '(none — human must list in chat)';
    if (ids.includes('__full_graph__')) {
      const rest = ids.filter((id) => id !== '__full_graph__');
      const base = '__full_graph__ = all tasks in task_graphs.json without a graph_id partition';
      return rest.length ? `${base}; also: ${rest.join(', ')}` : base;
    }
    if (ids.some((id) => id.startsWith('child-root:'))) {
      const childRoots = ids.filter((id) => id.startsWith('child-root:'));
      const rest = ids.filter((id) => !id.startsWith('child-root:'));
      const base = `${childRoots.join(', ')} = each direct child subtree of the brainstorm task (legacy graphs without graph_id)`;
      return rest.length ? `${base}; also: ${rest.join(', ')}` : base;
    }
    return ids.join(', ');
  };
  const extra = SCOPED_GRAPH_AUDIT_EXTRA
    .replace('SOURCE_BRANCH', options.sourceBranch.trim() || 'develop')
    .replace('GIT_TASK_GRAPHS_PATH', options.gitTaskGraphsPath)
    .replace('SEARCH_GRAPH_IDS', formatIds(search))
    .replace('AMEND_GRAPH_IDS', formatIds(amend));
  return [BRAINSTORM_TASK_GRAPH_RETRO_GAP_SCAN_MARKDOWN, extra].join('\n\n');
}