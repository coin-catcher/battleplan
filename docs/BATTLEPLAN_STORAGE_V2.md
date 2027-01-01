# Battleplan storage (v3)

**BATTLEPLAN_ROOT** is the Electron `userData` directory (e.g. `%AppData%/battleplan` on Windows). App JSON metadata and the git-mirrored **battleplan/** tree both live under it.

## Layout

```
{BATTLEPLAN_ROOT}/
  app_config.json
  projects/                          # mindmap metadata (JSON)
    {PROJECT_ID}/
      project_config.json          # local only today (see GAPS-PLAN: project.json + project.secrets.json split ~10:18 PM ET)
      task_graphs.json             # local copy; also mirrored to git (edges, coords, briefs)
      tasks/
        {TASK_ID}/
          task_config.json
          chat artifacts…
  battleplan/
    projects/
      {PROJECT_ID}/
        tasks/
          {TASK_ID}/                 # same task_id / slug as git when mirrored
            brief.md                 # optional at task root when copied from git
            inputs/                  # populated at Execute from upstream repo_path
            outputs/                 # agent collateral (briefs, summaries, docs)
        task_templates/
        workflows/
        subprojects/{SUBPROJECT_ID}/tasks/
```

Git uses the same relative paths starting at `battleplan/projects/…` in the linked repository. The managed repo **`battleplan/`** tree is also the home for **committed tooling** (e.g. `battleplan/bin/battleplan-cli.mjs` — see `auto-analyze-graph-orchestrate-GAPS-PLAN.md` **~10:16 PM ET**).

## Task graphs split (cloud-safe)

| File | Local | Git repo |
|------|-------|----------|
| `project_config.json` | Yes — secrets, chat, Cursor links, orchestration UI | No |
| `task_graphs.json` | Yes — under `projects/{id}/` | Yes — `battleplan/projects/{id}/task_graphs.json` |
| `decision_ledger.json` | Yes — under `projects/{id}/` | Yes — `battleplan/projects/{id}/decision_ledger.json` (**v2**, **Decision 9 F′** APPROVED): document `ledger_epoch`, `invalidation_events[]`; each entry `rule_type` (`graph` \| `project` \| `epoch`), `scope`, `ledger_epoch_at_creation` (epoch rules), optional `effective_from_version` / `effective_until_version`, status lifecycle |
| `scoring_config.json` | Optional local mirror | Yes — `battleplan/projects/{id}/scoring_config.json` on **Source Branch** (**Decision 8-A′′′**): blast-radius + decision scoring tables, thresholds, `mandatory_review` flags; edited from Orchestration tab; read by shared scorer CLI (package defaults if absent) |
| `version_line.json` | Optional local mirror | Yes — on **Source Branch** (**develop**) (**D11 A′** APPROVED, **FIX-FWD**): **`binding_major_minor`** for **`rules`/`applicable`** (develop tip only); **`versions check`** **deferred** |

`task_graphs.json` (v2+) includes a `git` block: `repository_url`, `source_branch`, `target_branch`, `project_working_branch` (no PAT). Per-task **working branches** live in `brief.git.working_branch` on each graph node and in `task-brief.json` under `battleplan/projects/{id}/tasks/{slug}/`.

Cloud Cursor agents amend graphs by editing `task_graphs.json` on the project **Source Branch** (or returning `graph-delta` JSON). Gap audit **Sync & push** and **Pull task graphs from Source Branch** use the GitHub Contents API when a token and repository URL are configured. Changing **Source Branch** reloads task graphs from that branch when `task_graphs_format_version` ≥ 1.

**Format upgrade:** older projects with graph pins/edges inside `project_config.json` prompt once with **Upgrading to the new project format…**; OK writes split files and pushes `task_graphs.json` to Source Branch.

## Migration (v3)

On desktop startup (and before listing tasks), Battleplan migrates older layouts:

| Legacy | Current |
|--------|---------|
| `projects/{id}/{task_id}/task_config.json` | `projects/{id}/tasks/{task_id}/task_config.json` |
| `projects/{id}/battleplan/…` nested mirror | `{BATTLEPLAN_ROOT}/battleplan/…` |
| `battleplan/projects/{id}/{task}/…` (no `tasks/`) | `battleplan/projects/{id}/tasks/{task}/…` |

Task records still store git-relative `repo_path` (usually `…/outputs/`). **Start Discovery** import downloads the agent branch into the local `battleplan/` mirror. **Execute** copies upstream `repo_path` folders into the task’s local `inputs/` directory.

## Repo path field (v2)

On project load, tasks with legacy `research/{project_id}/{task_id}/` paths are rewritten to `battleplan/projects/{project_id}/tasks/{task_id}/outputs/` (`battleplan-storage-migrate.ts`).

## Execution

When a task starts, upstream **output manifests** and `repo_path` folders are injected as **INPUT DOCUMENTS** in the agent prompt (`input-documents.ts`), after upstream files are staged under `inputs/`.
