import type { TaskOutputManifest } from './battleplan-storage';
import type { DiscoverySessionState, GraphDiscoveryIndexEntry } from './graph-discovery';
import type {
  AddWorkflowTaskConfig,
  ExecuteTaskConfig,
  N8nWorkflowDefinition,
  TaskTemplateDefinition,
  TemplateInstanceRunState,
} from './n8n-workflow';
import type { TaskGraphPatternId } from './task-patterns';
import type { LoopMode, TaskNodeKind } from './task-node-kind';
import type { TaskBrief } from './task-brief';
import type { TaskHandoff } from './task-handoff';

export const TASK_STATUSES = [
  'TODO',
  'DOING',
  'REVIEW',
  'ANALYZE',
  'BLOCKED',
  'DONE',
  'ABANDONED',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** Persisted gap-analysis phase while task status is ANALYZE (restart-safe). */
export type TaskAnalyzePhase =
  | 'starting'
  | 'audit_in_flight'
  | 'awaiting_structural'
  | 'completing';

export interface TaskAnalyzeState {
  started_at: string;
  phase: TaskAnalyzePhase;
  audit_id?: string;
  /** Why the task entered ANALYZE (merge vs no-human-review auto path). */
  trigger?: 'approve_merge' | 'no_human_review';
}
export type OutputType = 'code' | 'research' | 'subproject' | 'execute' | 'add_workflow';

export interface PendingChange {
  change_id: string;
  task_id: string;
  task_title: string;
  summary: string;
  pr_link?: string;
  merged_to_develop_at?: string;
  merged_to_main_at?: string;
}

export interface Project {
  project_id: string;
  title: string;
  initial_prompt: string;
  /** Persistent Data and Rules for this project, separate from chat history. */
  dar?: string;
  cursor_chat_link: string;
  cursor_agent_id?: string;
  /** When true, Battleplan sends Cursor runs in plan mode for this project agent. */
  cursor_use_plan_mode?: boolean;
  latest_run_id?: string;
  repo_url?: string;
  /** @deprecated Use git-branch-policy `sourceBranch`; mirrored from task_graphs.json when upgraded. */
  starting_ref?: string;
  /** GitHub PAT for programmatic PR create/merge (stored locally in project_config.json). */
  github_pat?: string;
  /**
   * Legacy storage of `source_branch`. Prefer task_graphs.json `git.source_branch`;
   * read via git-branch-policy `sourceBranch`.
   */
  release_source_ref?: string;
  /**
   * Legacy storage of `target_branch`. Prefer task_graphs.json `git.target_branch`;
   * read via git-branch-policy `targetBranch`.
   */
  release_target_ref?: string;
  /**
   * Message sent to the project Cursor agent after Release Changes.
   * Empty string skips the follow-up agent run; unset uses the Battleplan default semver prompt.
   */
  release_post_merge_prompt?: string;
  map_x?: number;
  map_y?: number;
  /** Mindmap canvas and task chrome: light or dark (per-project). */
  mindmap_theme?: import('./mindmap-theme').MindmapThemeId;
  /** Map coordinate normalization generation (see {@link MINDMAP_PLACEMENT_VERSION}). */
  mindmap_placement_version?: number;
  /**
   * Local-only legacy pin snapshot while the user reviews a mindmap placement migration
   * (not written to task_graphs.json).
   */
  mindmap_placement_pending_revert?: import('./mindmap-placement-migration').MindmapPlacementLegacySnapshot;
  /** Mindmap status for the root project node (nested subprojects use their task node). */
  status?: TaskStatus;
  /**
   * Legacy storage of root project `current_working_branch`.
   * Prefer task_graphs.json `git.project_working_branch`; read via git-branch-policy.
   */
  release_version_branch?: string;
  pending_action?: 'merge';
  /** When set, this project is nested under another project or task. */
  parent_project_id?: string;
  parent_task_id?: string;
  /** Child projects attached directly to this project. */
  subproject_ids?: string[];
  /** Default research agent from the project library for new tasks. */
  default_research_agent_id?: string;
  /** Default code agent from the project library for new tasks. */
  default_code_agent_id?: string;
  /** Git-syncable prompt overrides (canonical copy in task_graphs.json `prompts`). */
  prompts?: import('./battleplan-prompt-config').BattleplanPromptValues;
  /** One-time Agent Library migration marker. */
  agent_library_version?: number;
  /** Graph-of-Agents schema generation (brief, connectors, graph-delta). */
  graph_of_agents_version?: number;
  /** Set when task graph data lives in task_graphs.json (split from project_config). */
  task_graphs_format_version?: number;
  /** Default Hermes connector for subprojects in this project. */
  default_hermes_connector_id?: string;
  /** Local Mnemosyne store path (hybrid memory v1). */
  mnemosyne_base_path?: string;
  /** Unified task graph edges (tree, ordering, fork, join, cycle). */
  task_graph_edges?: import('./task-graph').TaskGraphEdge[];
  /** Set when stored edges fail validation; project still loads for mindmap recovery. */
  task_graph_validation_issue?: string;
  /** User approved saving despite accidental dependency cycles (Graph tab); skips recovery re-entry. */
  task_graph_allow_accidental_cycles?: boolean;
  /** Step-by-step graph recovery; mindmap shows tasks first, then confirmed edges only. */
  graph_recovery_session?: import('./task-graph-interactive-recovery').GraphRecoverySession;
  /** Tasks kept on disk but intentionally omitted from the validated task graph. */
  task_graph_excluded_task_ids?: string[];
  /** Set when the user finishes interactive graph recovery; blocks silent re-entry on listTasks. */
  graph_recovery_completed_at?: string;
  /** Local/git storage layout version (see battleplan-storage.ts). */
  battleplan_storage_version?: number;
  /** Completed depth-first discovery graphs. */
  graph_discovery_index?: GraphDiscoveryIndexEntry[];
  /** Active Generate Tasks depth-first session. */
  discovery_session?: DiscoverySessionState;
  task_templates?: TaskTemplateDefinition[];
  workflows?: N8nWorkflowDefinition[];
  /** Serial template–instance orchestration (parallel cap deferred). */
  template_instance_run?: TemplateInstanceRunState;
  /** Active task-graph orchestration run (dispatch, recovery, pause/stop). */
  graph_orchestration?: import('./graph-orchestration').GraphOrchestrationRunState;
  /** Capped history of orchestration gap audits (local project_config). */
  gap_audit_history?: import('./orchestration-gap-audit').GapAuditHistoryEntry[];
  /** Retrospective gap-audit history keyed by graph id (cap 50 per graph). */
  gap_audit_history_by_graph?: Record<string, import('./orchestration-gap-audit').GapAuditHistoryEntry[]>;
  /** Rule–rule and task–rule conflicts awaiting human review (9-RC). */
  decision_conflicts_pending?: import('./decision-conflict-queue').DecisionConflictQueueItem[];
  /** E-review sub-branches (BATTLEPLAN_REVIEW_REQUIRED). */
  planning_reviews_pending?: import('./planning-review-queue').PlanningReviewQueueItem[];
  /** High blast-radius confirm requests (BATTLEPLAN_DECISION_CONFIRM_REQUEST). */
  decision_confirms_pending?: import('./decision-confirm-queue').DecisionConfirmQueueItem[];
  /** GitHub Actions develop gate snapshot for Needs attention. */
  develop_ci_attention?: import('./develop-ci-status').DevelopCiAttentionState;
  /** Decision 7 impact-analysis gate awaiting E-review. */
  impact_analysis_attention?: import('./impact-analysis-attention').ImpactAnalysisAttentionState;
  created_at: string;
  updated_at: string;
}

export const LIFECYCLE_PHASES = ['discover', 'architect', 'build', 'verify', 'ship'] as const;
export type LifecyclePhase = (typeof LIFECYCLE_PHASES)[number];

export interface TaskContextManifest {
  /** Repo paths, URLs, or mnemo:// pointers included in agent context. */
  pointers: string[];
  memory_pointer_ids?: string[];
}

export interface ProjectTask {
  task_id: string;
  project_id: string;
  title: string;
  /** Legacy mirror of `dar`; kept for older saved projects. */
  prompt: string;
  /** Persistent Data and Rules for this task, separate from chat. */
  dar?: string;
  /** Saved instruction used once when starting the Cursor agent. */
  initial_prompt?: string;
  dependencies: string[];
  /** One-way sibling links: this task depends on the listed task ids (dashed mindmap arrows). */
  sibling_dependencies?: string[];
  status: TaskStatus;
  output_type: OutputType;
  /** Nested project opened by a subproject task. */
  subproject_id?: string;
  /** Child projects attached to this task. */
  subproject_ids?: string[];
  order: number;
  map_x?: number;
  map_y?: number;
  cursor_agent_id?: string;
  cursor_chat_link?: string;
  /** When true, Battleplan sends Cursor runs in plan mode for this task agent. */
  cursor_use_plan_mode?: boolean;
  latest_run_id?: string;
  /** True while createRun is in flight — ignore terminal runs for other ids. */
  run_dispatch_in_flight?: boolean;
  /** Last terminal agent failure for the task panel banner + Retry. */
  agent_run_error?: { run_id: string; message: string; at: string };
  pending_action?: 'merge';
  /** Approve / NO_HUMAN_REVIEW auto-merge recovery (serialized per Source branch). */
  merge_recovery?: import('./task-merge-recovery').TaskMergeRecoveryState;
  /** Bound research agent from the project library (optional). */
  research_agent_id?: string;
  /** Bound code agent from the project library (optional). */
  code_agent_id?: string;
  /** Plan-graph node kind (decision/gate/fog stay Battleplan-local). */
  node_kind?: TaskNodeKind;
  /** Human-in-the-loop vs agent-alone (Matt wayfinder / grill sessions). */
  loop_mode?: LoopMode;
  /** User abandoned an in-progress brainstorm / Start Discovery; next message starts fresh. */
  brainstorming_abandoned?: boolean;
  /** pstack-style brief; when set, all fields are required before Execute. */
  brief?: TaskBrief;
  /** Idempotent marker for DONE fallback decision scan (Gap 2). */
  decision_fallback_scanned_at?: string;
  /** Preferred execution backend for this task (Cursor, Hermes, …). */
  connector_kind?: TaskConnectorKind;
  /** Idempotency key when released to Hermes or other backends (= task_id by default). */
  backend_idempotency_key?: string;
  /** Last observed external run id (Hermes card, Cursor agent id, …). */
  backend_run_id?: string;
  /** Lifecycle phase template (not a mandatory global ordering). */
  lifecycle_phase?: LifecyclePhase;
  /** Git folder for task briefs and collateral (trailing slash). */
  repo_path?: string;
  /** Agent-stable slug; same as git folder under battleplan/projects/…/tasks/{slug}/. */
  discovery_task_slug?: string;
  /** Depth-first discovery graph membership. */
  graph_id?: string;
  /** Named task graph pattern (see task-patterns.ts). */
  pattern_id?: TaskGraphPatternId | string;
  /** Task template ids merged into this task config. */
  template_ids?: string[];
  output_manifest?: TaskOutputManifest;
  execute_config?: ExecuteTaskConfig;
  add_workflow_config?: AddWorkflowTaskConfig;
  /** Set when another graph’s task was modified; surfaced to the agent. */
  cross_graph_edit_rationale?: string;
  /** Last completion handoff for downstream tasks (local → cloud). */
  handoff?: TaskHandoff;
  /** Decision ledger ids injected on the most recent Execute dispatch. */
  last_dispatch_decision_ids?: string[];
  /** Graph gap audit lifecycle after work is accepted (status ANALYZE). */
  analyze_state?: TaskAnalyzeState;
  /** Explicit context inclusion (git + Mnemosyne pointers). */
  context_manifest?: TaskContextManifest;
  /** Canonical graph type (research | code | critique) for discovery / mindmap semantics. */
  graph_type?: import('./task-graph-type').TaskGraphType;
  /** When graph_type is research. */
  research_mode?: import('./task-graph-type').ResearchOutputMode;
  /** When graph_type is critique. */
  decision_mode?: import('./task-graph-type').CritiqueDecisionMode;
  /** Named discovery artifacts or decision branches (from agent JSON). */
  discovery_outputs?: string[];
  created_at: string;
  updated_at: string;
}

export interface TaskCodeOutput {
  task_id: string;
  repo: string;
  branch: string;
  /** PR base branch for Approve; falls back to project starting_ref when empty. */
  merge_base_ref?: string;
  pr_message: string;
  pr_link: string;
}

export interface TaskResearchOutput extends TaskCodeOutput {
  path: string;
}

export interface ChatMessage {
  message_id: string;
  scope: 'project' | 'task';
  project_id: string;
  task_id?: string;
  role: 'user' | 'assistant' | 'change';
  content: string;
  created_at: string;
  run_id?: string;
  intent?: 'chat' | 'generate_tasks' | 'feedback' | 'approve' | 'release_version_bump' | 'orchestration_gap_audit';
  cursor_agent_id?: string;
  /** Cursor Cloud Agent run mode used for this user message's run. */
  cursor_run_mode?: 'agent' | 'plan';
}

export interface ChatArtifact {
  scope: 'project' | 'task';
  project_id: string;
  task_id?: string;
  path: string;
  name: string;
  size_bytes: number;
  updated_at: string;
  content_type: 'text' | 'image' | 'file';
  text?: string;
  url?: string;
  url_expires_at?: string;
}

export interface ConversationPage {
  messages: ChatMessage[];
  artifacts: ChatArtifact[];
  project?: Project;
  latestAgentRun?: import('./agent-run-response').AgentRunTextSource;
  /** Effective plan-mode flag for the linked Cursor agent on this conversation. */
  cursorUsePlanMode?: boolean;
  /** Live Cursor question dialog from the active run stream (not persisted). */
  pendingCursorDialog?: import('./agent-interaction-prompt').GrillingQuestion[];
}

export interface TaskDraft {
  title: string;
  prompt: string;
  output_type: string;
  depends_on: string[];
  /** Titles of other tasks in this batch that must run sequentially (conflicting / high-overlap code). */
  sequential_with?: string[];
  node_kind?: TaskNodeKind;
  loop_mode?: LoopMode;
  brief?: TaskBrief;
  connector_kind?: TaskConnectorKind;
  lifecycle_phase?: LifecyclePhase;
  repo_path?: string;
  /** Git path to brief.md / task-brief.json on the discovery agent branch (hydrated on import). */
  brief_path?: string;
  /** Agent-stable slug; matches git folder `battleplan/projects/…/tasks/{slug}/`. */
  discovery_task_slug?: string;
  /** Extra git-relative battleplan/ files to mirror locally on import. */
  git_paths?: string[];
  graph_id?: string;
  pattern_id?: string;
  template_ids?: string[];
  cross_graph_edit?: boolean;
  cross_graph_edit_rationale?: string;
  execute_config?: ExecuteTaskConfig;
  /** Canonical discovery type from JSON `type` (research | code | critique). */
  graph_type?: import('./task-graph-type').TaskGraphType;
  /** Research deliverable shape when graph_type is research. */
  research_mode?: import('./task-graph-type').ResearchOutputMode;
  /** Agent-declared artifact / decision branch names. */
  discovery_outputs?: string[];
  /** Critique decision shape when graph_type is critique. */
  decision_mode?: import('./task-graph-type').CritiqueDecisionMode;
  /** True when JSON included explicit `type` (or alias). */
  graph_type_explicit?: boolean;
}

/** Execution backend for released tasks (see agent-connector.ts). */
export const TASK_CONNECTOR_KINDS = ['cursor', 'hermes', 'research_http', 'custom'] as const;
export type TaskConnectorKind = (typeof TASK_CONNECTOR_KINDS)[number];

export type Selection =
  | { kind: 'empty' }
  | { kind: 'create' }
  | { kind: 'project' }
  | { kind: 'task'; taskId: string }
  | { kind: 'subproject'; taskId: string }
  | { kind: 'code'; taskId: string }
  | { kind: 'research'; taskId: string }
  | { kind: 'agent'; agentId: string }
  | { kind: 'agent-create'; role: 'research' | 'code' };

export const AGENT_KINDS = ['research', 'code'] as const;
export type AgentKind = (typeof AGENT_KINDS)[number];

export const AGENT_TYPES = ['OpenAI', 'Anthropic', 'Gemini', 'Grok', 'Cursor Agent', 'LocalLLM'] as const;
export type AgentType = (typeof AGENT_TYPES)[number];

export type AgentOptionValue = string | number | boolean;

export interface ProjectAgent {
  agent_id: string;
  kind: AgentKind;
  type: AgentType;
  name: string;
  url: string;
  api_key?: string;
  /** Optional org Admin API key for usage/cost statistics (separate from chat api_key). */
  admin_api_key?: string;
  options?: Record<string, AgentOptionValue>;
  icon_asset?: string;
  cursor_agent_id?: string;
  last_test_at?: string;
  last_test_status?: 'success' | 'error';
  last_test_message?: string;
  created_at: string;
  updated_at: string;
}

export interface AgentUsageLedger {
  calendar_month?: string;
  tokens_today?: number;
  tokens_period?: number;
  requests_today?: number;
  requests_period?: number;
  last_request_at?: string;
}
