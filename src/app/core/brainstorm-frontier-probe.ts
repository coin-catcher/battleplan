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