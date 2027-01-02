import type {
  ChatArtifact,
  ChatMessage,
  ConversationPage,
  OutputType,
  PendingChange,
  Project,
  ProjectAgent,
  ProjectTask,
  TaskCodeOutput,
  TaskConnectorKind,
  TaskDraft,
  TaskResearchOutput,
  TaskStatus,
} from '../core/models';
import {
  DEFAULT_DEVELOP_BRANCH,
  DEFAULT_MAIN_BRANCH,
  pendingChangesFromSourceTargetCompare,
  projectRepoSlug,
  releaseSourceBranch,
  releaseTargetBranch,
} from '../core/pending-changes';
import {
  parseReleaseVersionBranch,
  resolveReleasePostMergeAgentPrompt,
} from '../core/release-version';
import type { GithubCompareCommit } from '../core/github-client';
import {
  mergePullRequestWithWorkingSync,
  preflightWorkingBranchForApprove,
} from '../core/merge-preflight';
import {
  agentBranchPolicyLines,
  branchNamesFromRun,
  pickBranchInfoFromRun,
  pickTaskAgentBranch,
  resolveProjectMergeBranch,
  resolveProjectWorkingBranchAfterVersionBump,
} from '../core/agent-branch';
import type { BattleplanPromptValues } from '../core/battleplan-prompt-config';
import {
  applyTaskGraphsPromptsToProject,
  codeTaskFeedbackFollowUp,
  genericTaskFeedbackFollowUp,
  mergeConflictRecoveryForProject,
  wrapAgentRunPromptForProject,
} from '../core/battleplan-prompt-config';
import { placeTaskOnMindmapForTask } from '../core/mindmap';
import { taskStoredOutputActive } from '../core/task-stored-output';
import {
  BranchNotSyncedError,
  BRANCH_SYNC_AGENT_SENTINEL,
  createAndMergePullRequest,
  createPullRequest,
  ensureSourceSyncedWithTargetForRelease,
  fetchCommitsAheadOfBase,
  fetchGithubPullRequest,
  formatBranchNotSyncedError,
  isBranchNotSyncedError,
  isGithubMergeConflictError,
  listGithubBranches,
  listPullCommits,
  MERGE_CONFLICT_AGENT_RECOVERY_SENTINEL,
  formatGithubMergeRefsForDiagnostics,
  isGithubNotFoundError,
  measureBranchAhead,
  mergePullRequestWhenReady,
  formatBranchAheadError,
  formatPullRequestHeadRef,
  refreshApproveMergeBranchTips,
  refreshRemoteBranchesForMerge,
  repoSlugFromRepoUrl,
  requireProjectGithubPat,
  resolveApprovePullRequestRepo,
  resolveMergeRepositories,
  resolveTaskMergeBase,
  repoSlugFromProject,
  type RepoSlug,
} from '../core/github-client';
import { buildProjectContextBundle, type ProjectContextBundle } from '../core/project-context';
import { TASK_STATUSES } from '../core/models';
import { battleplanTaskRepoPath } from '../core/battleplan-storage';
import { expectedDiscoveryRepoPath } from '../core/discovery-task-schema';
import {
  collateralFolderForDraft,
  fetchGithubRepositoryFile,
  pickBriefPathFromSynced,
  resolveDiscoveryAgentBranch,
  syncGithubBattleplanFolder,
  taskBriefFromGitFileContent,
} from '../core/discovery-git-import';
import { assertBattleplanGitMirrorPath } from '../core/git-mirror-path';
import { mergeOutputManifest } from '../core/input-documents';
import { BATTLEPLAN_STORAGE_VERSION } from '../core/battleplan-storage';
import { migrateProjectStorageToV2 } from '../core/battleplan-storage-migrate';
import { buildInputDocumentsSection, collectUpstreamTaskIds } from '../core/input-documents';
import type { N8nWorkflowDefinition } from '../core/n8n-workflow';
import type { CursorClient, CursorRun } from './cursor-browser';
import { normalizeRepoUrl } from './cursor-browser';
import { CursorAgentBusyError, isCursorAgentBusyError } from './cursor-agent-busy';
import type { BattleplanRepository } from './repository';
import { collectProjectDarSections, collectTaskDarSections, joinDarSections } from '../core/dar';
import {
  migrateLegacyDependencies,
  migrateMutualLinksToSiblingDependencies,
  normalChildIds,
  siblingDependencyIds,
} from '../core/dependencies';
import {
  buildGraphEdgesFromDrafts,
  filterGraphEdgesToTaskIds,
  mergeGraphAfterGenerateTasksImport,
  type GeneratedTaskEdgeDraft,
} from '../core/generate-task-graph';
import { bindDraftDependsOn, bindSequentialDraftLinks, linkCreatedTasksUnderParent } from '../core/generate-task-links';
import { applyLinkRelocation, type MindmapLinkRef } from '../core/link-relocation';
import {
  buildGenerateTaskTasksUserMessage,
  generateTasksInstructionForProject,
} from '../core/generate-tasks';
import { buildGenerateTasksRepairUserMessage } from '../core/validate-generated-tasks';
import { defaultDarForOutputType, effectiveTaskExecutePrompt, taskDar, taskInitialPrompt } from '../core/task-fields';
import {
  assertTaskBriefReadyForRelease,
  emptyTaskBrief,
  formatTaskBriefMarkdown,
  completeTaskBriefForPersist,
  mergeTaskBriefWithDefaults,
  taskBriefsEqual,
  type TaskBrief,
  type TaskBriefBuildInput,
} from '../core/task-brief';
import {
  AUTHORITATIVE_RUN_SETTLE_MS,
  authoritativeAgentRunFailed,
  authoritativeWorkflowMayComplete,
  substantiveTerminalErrorReply,
} from '../core/agent-authoritative-completion';
import {
  agentTurnMayCompleteWorkflow,
  normalizeAgentRunStatus,
} from '../core/agent-run-completion';
import { isTransientOperationError } from '../core/transient-operation-errors';
import { planTaskWorkflowReconcile } from '../core/agent-workflow-reconcile';
import { orchestrationAutoApproveAssistant } from '../core/orchestration-task-advance';
import {
  CURSOR_EXECUTE_PLAN_USER_MESSAGE,
  type GrillingQuestion,
  orchestrationShouldAutoExecutePlanBuild,
} from '../core/agent-interaction-prompt';
import { taskHasUnansweredCursorRun } from '../core/task-status-coalesce';
import {
  AGENT_RESPONSE_PLACEHOLDER,
  isSubstantiveAgentResponse,
  agentDeclaresNoHumanReviewNeeded,
  looksLikeGrillingAwaitingHuman,
  mergeAgentTurnText,
  buildOrchestrationReExecuteMessage,
  isTerminalAgentRunStatus,
  isWorkflowTerminalAgentReply,
  NO_HUMAN_REVIEW_GRILLING_INSTRUCTION,
  type AgentRunTextSource,
} from '../core/agent-run-response';
import { isDispatchableNodeKind } from '../core/task-node-kind';
import { defaultConnectorForTask } from '../core/connector-defaults';
import {
  applyCodeTaskDefinitionOfDone,
  codeTaskAgentCompletionPolicy,
} from '../core/code-task-dod';
import { applyTaskBriefDefaults } from '../core/task-lifecycle';
import {
  defaultLoopModeForNodeKind,
  inferWorkflowKindFromTask,
  workflowExecutionPreamble,
  workflowFeedbackPreamble,
  workflowUserMessagePreamble,
} from '../core/task-workflow-lifecycle';
import { shouldRestartBrainstormSession } from '../core/brainstorm-session';
import { applyGraphDeltaToProject } from '../core/graph-delta-apply';
import type { GraphDeltaProposal } from '../core/graph-delta';
import { decisionsFromGrillingAnswers } from '../core/decision-grilling-capture';
import { queueItemsFromRuleConflictReport } from '../core/decision-conflict-queue';
import {
  collectPromotableDecisionsFromMessages,
  filterNewLedgerEntries,
} from '../core/decision-ledger-promote';
import {
  tryParseBattleplanDecisionConfirmRequestFromAssistant,
  tryParseBattleplanDecisionFromAssistant,
  tryParseBattleplanRuleConflictFromAssistant,
} from '../core/decision-plain-line-parse';
import { queueItemFromConfirmRequest } from '../core/decision-confirm-queue';
import { fetchDevelopCiAttention } from '../core/develop-ci-github';
import type { DevelopCiAttentionState } from '../core/develop-ci-status';
import {
  inferReviewBranchKind,
  prunePlanningReviewsForNewItem,
  type PlanningReviewQueueItem,
} from '../core/planning-review-queue';
import {
  deletePlanningReviewBranch,
  compareReviewBranchDiffSummary,
  mergePlanningReviewBranch,
  workingBranchAtQueueTime,
} from '../core/planning-review-merge';
import { parsePlanningLifecycleTokens } from '../core/planning-option-e';
import { fetchBranchHeadSha } from '../core/github-client';
import {
  type WorkspaceChangeArea,
  type WorkspaceChangeBus,
} from '../core/workspace-change';
import { persistDecisionLedgerEntries } from './decision-ledger-engine';
import {
  revokeDecision,
  supersedeDecisionWithEntry,
  type DecisionLedgerEntry,
} from '../core/decision-ledger';
import { appendGapAuditHistoryForGraph, DEFAULT_GAP_AUDIT_MAX_NEW_TASKS_PER_AUDIT } from '../core/orchestration-gap-caps';
import { evaluatePlanningImpactGate } from '../core/planning-impact-analysis';
import { DECISION_LEDGER_AGENT_CONTRACT } from '../core/decision-propagate';
import {
  composeTaskAgentMessageBody,
  taskAgentDecisionExtras,
} from '../core/task-agent-decision-prompt';
import { parseGrillingQuestions } from '../core/agent-interaction-prompt';
import { appendDecisionEntries, readDecisionLedgerEntries } from './decision-ledger-engine';
import {
  agentSyncBaseBranch,
  currentWorkingBranchProject,
  currentWorkingBranchTask,
  ensureProjectWorkingBranchField,
  ensureTaskBriefWorkingBranch,
  gitPolicyMarkdownBlock,
  isProjectWorkingBranchConfigured,
  isProjectWorkingBranchDistinct,
  isTaskWorkingBranchConfigured,
  preferConfiguredTaskWorkingBranch,
  PROJECT_WORKING_BRANCH_SAME_AS_SOURCE_ERROR,
  sourceBranch,
  storedProjectWorkingBranchRaw,
  storedTaskWorkingBranchRaw,
  targetBranch,
} from '../core/git-branch-policy';
import {
  applyTaskGraphsDocument as mergeTaskGraphsIntoProject,
  battleplanTaskGraphsGitRelativePath,
  buildTaskGraphsDocument,
  migrateTaskGraphsDocumentGitPolicy,
  parseTaskGraphsDocument,
  type TaskGraphsDocument,
} from '../core/task-graphs-document';
import {
  projectNeedsTaskGraphsFormatUpgrade as needsTaskGraphsFormatUpgrade,
  TASK_GRAPHS_FORMAT_VERSION,
  TASK_GRAPHS_GIT_POLICY_FORMAT_VERSION,
} from '../core/task-graphs-migrate';
import {
  pullTaskGraphsUtf8FromSourceBranch,
  pushTaskGraphsDocumentToSourceBranch,
  resolveProjectSourceBranch,
} from '../core/task-graphs-github';
import { graphEdgesForRun } from '../core/task-ready';
import {
  appendOrchestrationTransition,
  healOrchestrationRunForControl,
  isOrchestrationRunActive,
  isOrchestrationRunComplete,
  newGraphOrchestrationRun,
  compareOrchestrationDispatchOrder,
  orchestrationDispatchBatch,
  orchestrationDispatchBlockReason,
  orchestrationExecutableTasks,
  orchestrationRunAcceptsControl,
  orchestrationScopeForRun,
  reconcileRunningTasks,
  tasksInOrchestrationScope,
  orchestrationDispatchContext,
  orchestrationGlobalDispatchBlocked,
  orchestrationStructuralBlockSet,
  orchestrationGapAuditBlocksDispatch,
  type GraphOrchestrationRunState,
} from '../core/graph-orchestration';
import {
  clearGapAuditInFlightForGraph,
  gapAuditGraphKeyForHost,
  gapAuditInFlightForGraph,
  setGapAuditInFlightForGraph,
} from '../core/orchestration-gap-audit';
import { maxParallelTasksFromScoringConfig } from '../core/scoring-config';
import {
  initialTaskMergeRecoveryState,
  MERGE_SYNC_RETRY_CHAT_NOTICE,
  mergeRecoveryBackoffMs,
  mergeRecoveryNeedsAttentionReason,
  mergeSyncSteerPrompt,
  TASK_MERGE_RECOVERY_MAX_ATTEMPTS,
  type TaskMergeRecoveryIntent,
} from '../core/task-merge-recovery';
import { AsyncMutexMap } from './async-mutex';
import type { MergeSourceBranchLockHandle } from './merge-source-branch-lock';
import { buildAnalyzePhaseOrchestrationGapAuditMarkdown, buildOrchestrationScopedGapAuditMarkdown } from '../core/brainstorm-frontier-probe';
import {
  buildAnalyzePhaseGapAuditScope,
  formatAnalyzePhaseTaskAuditLine,
  persistAnalyzePhaseGapAuditScope,
} from '../core/gap-audit-analyze-phase';
import {
  gapAuditPartitionsForOrchestration,
  resolveGapAuditHostTask,
} from '../core/gap-audit-host';
import { tryParseOrchestrationGapAuditBlocks } from '../core/graph-delta-orchestration-parse';
import {
  buildStructuralProposal,
  classifyGraphDeltaOps,
  enforceAnalyzePhaseAmendRules,
} from '../core/graph-delta-classify';
import {
  defaultOrchestrationGapAuditState,
  patchGapAuditHistoryOutcome,
  type GapAuditAmendmentLogEntry,
  type GapAuditHistoryEntry,
  type GapAuditHistoryOutcome,
  type OrchestrationGapAuditState,
} from '../core/orchestration-gap-audit';
import {
  collectSubtreeTaskIds,
  isGapAuditPartitionSelectable,
  summarizeTaskGraphPartitions,
} from '../core/task-graphs-document';
import {
  appendDeferredAnalyzeTaskId,
  shiftDeferredAnalyzeTaskId,
} from '../core/task-analyze-lifecycle';
import { briefFieldDiffs, mergeTaskBriefFields } from '../core/task-brief-diff';
import { battleplanDecisionLedgerGitRelativePath } from '../core/decision-ledger-document';
import {
  formatOrchestrationUnmetDependency,
  orchestrationUnmetDependencies,
} from '../core/orchestration-dispatch-diagnostics';
import {
  graphOrchestrationTraceLog,
  summarizeTaskForOrchestrationTrace,
  truncateTraceText,
  type GraphOrchestrationTraceEntry,
} from '../core/graph-orchestration-trace';
import {
  applyGraphEdgesToLegacyFields,
  canonicalTaskGraphEdges,
  ensureProjectTaskGraph,
  mergeLegacyTreeOrderingIntoGraph,
  rebuildGraphEdgesFromLegacy,
  repairProjectTaskGraph,
  prerequisitesMet,
  seedProjectGraphDefaults,
  stripOrphanTaskReferences,
  taskGraphValidationIssues,
  taskGraphValidationOptionsForProject,
  validateTaskGraphEdges,
} from '../core/task-graph';
import { graphEdgesForDisplay } from '../core/task-graph-recovery';
import {
  logGraphTabError,
  logGraphTabTrace,
  summarizeTaskGraphDisposition,
  summarizeTaskGraphEdges,
} from '../core/task-graph-tab-debug';
import {
  beginGraphRecoveryFromStorage,
  finalizeGraphRecoveryProject,
  resolveGraphRecoverySession,
  stagedGraphRecoveryStep,
  tasksForValidatedTaskGraph,
  type GraphRecoveryResolution,
} from '../core/task-graph-interactive-recovery';

function patchTasksById(all: ProjectTask[], updates: ProjectTask[]): ProjectTask[] {
  const byId = new Map(updates.map((task) => [task.task_id, task]));
  return all.map((task) => byId.get(task.task_id) ?? task);
}
import { buildTaskHandoff } from '../core/task-handoff';
import { normalParentIds } from '../core/dependencies';
import type { LoopMode, TaskNodeKind } from '../core/task-node-kind';
import { applyTaskStatusTransition, assertTaskTransition, type TaskTransitionTrigger } from '../core/task-state-machine';
import {
  cursorLaunchFromLibrary,
  findProjectAgent,
  optionString,
  resolveCodeAgentId,
  resolveResearchAgentId,
  usesResearchChatAdapter,
} from '../core/agent-bindings';
import {
  cursorRunModeFromUsePlanFlag,
  inferCursorRunModeFromRuns,
  resolveCursorUsePlanModeForUi,
  resolveProjectCursorRunMode,
  resolveTaskCursorRunMode,
  usePlanModeFromRunMode,
} from '../core/cursor-agent-mode';
import { migrateAgentLibrary } from '../core/agent-library-migrate';
import { migrateTaskGraphTypeSchema } from '../core/task-graph-type-migrate';
import { recordAgentUsageEntry } from '../core/agent-usage-ledger';
import { researchTurnsFromMessages, sendResearchAgentChat } from './research-agent-client';

const TERMINAL_RUN = new Set(['FINISHED', 'ERROR', 'CANCELLED', 'CANCELED', 'FAILED', 'EXPIRED']);
const ASSISTANT_PLACEHOLDER = AGENT_RESPONSE_PLACEHOLDER;
const TEXT_ARTIFACT = /\.(md|markdown|txt|json|csv|ya?ml|html|log|xml|tsv|rst)$/i;
const IMAGE_ARTIFACT = /\.(png|jpe?g|gif|webp|svg)$/i;
const MAX_TEXT_BYTES = 200_000;
const MAX_TEXT_CHARS = 100_000;
const IMPORT_FINISHED_RUNS_MIN_MS = 30_000;
const importFinishedRunsLastAt = new Map<string, number>();

function rootProjectStatus(project: Project): TaskStatus {
  return project.status ?? 'TODO';
}

function applyProjectStatusTransition(project: Project, to: TaskStatus, trigger: TaskTransitionTrigger): void {
  const from = rootProjectStatus(project);
  if (from === to) return;
  if (trigger === 'manual') {
    project.status = to;
  } else if (trigger === 'approve_merge' && to === 'DONE') {
    // Root project release skips per-task ANALYZE; task rows use REVIEW/DOING → ANALYZE → DONE.
    project.status = to;
  } else {
    const shim = { status: from } as ProjectTask;
    applyTaskStatusTransition(shim, to, trigger);
    project.status = shim.status;
  }
  if (to !== 'DOING') project.pending_action = undefined;
}

interface NormalizedDraft {
  title: string;
  prompt: string;
  output_type: OutputType;
  depends_on: string[];
  sequential_with: string[];
  node_kind?: TaskNodeKind;
  loop_mode?: LoopMode;
  brief?: TaskBrief;
  connector_kind?: TaskConnectorKind;
  lifecycle_phase?: import('../core/models').LifecyclePhase;
  repo_path?: string;
  brief_path?: string;
  git_paths?: string[];
  discovery_task_slug?: string;
  graph_id?: string;
  pattern_id?: string;
  template_ids?: string[];
  cross_graph_edit_rationale?: string;
  graph_type?: import('../core/task-graph-type').TaskGraphType;
  research_mode?: import('../core/task-graph-type').ResearchOutputMode;
  decision_mode?: import('../core/task-graph-type').CritiqueDecisionMode;
  discovery_outputs?: string[];
}

export interface CreateTasksOptions {
  /** Discovery root task — used to resolve the agent branch for git brief hydration. */
  sourceTaskId?: string;
  agentBranchHint?: string;
  assistantReplyText?: string;
}

function briefBuildInput(
  task: ProjectTask,
  project: Project,
): TaskBriefBuildInput {
  return {
    title: task.title,
    initialPrompt: taskInitialPrompt(task),
    dar: taskDar(task),
    outputType: task.output_type,
    nodeKind: task.node_kind,
    projectDar: project.dar,
    repoUrl: project.repo_url,
    lifecyclePhase: task.lifecycle_phase,
  };
}

function completeBriefForTask(task: ProjectTask, project: Project, existing?: TaskBrief): TaskBrief {
  return completeTaskBriefForPersist(task, project, existing);
}

type QueuedCursorRun = {
  scope: 'task' | 'project';
  projectId: string;
  taskId?: string;
  userMessageId: string;
  /** Task body before decision injection (rebuilt at flush for task scope). */
  rawBody?: string;
  promptText: string;
  mode: 'agent' | 'plan';
  apiKey?: string;
  delivery?: 'steer';
  baseBranch?: string;
  agentBranch?: string;
};

/** Test-only delay (Electron env); safe in browser builds (returns 0). */
function battleplanTestRecomputePendingDelayMs(): number {
  const host = globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> };
  };
  return Number(host.process?.env?.['BATTLEPLAN_TEST_RECOMPUTE_PENDING_DELAY_MS'] ?? 0);
}

function battleplanTestSettleMs(): number | undefined {
  const host = globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> };
  };
  const raw = host.process?.env?.['BATTLEPLAN_TEST_SETTLE_MS'];
  if (raw === undefined || raw === '') return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export class LocalEngine {
  private readonly queuedCursorRuns = new Map<string, QueuedCursorRun[]>();
  private readonly cursorPendingDialog = new Map<string, GrillingQuestion[]>();
  private readonly orchestrationProjectMutex = new AsyncMutexMap();
  private readonly mergeBySourceBranchMutex = new AsyncMutexMap();
  private readonly mergeBySourceBranchLockTokens = new Map<string, symbol>();
  private readonly pendingRunCompletionTimers = new Map<string, ReturnType<typeof setTimeout>>();

  private cursorDialogKey(scope: 'project' | 'task', ownerId: string): string {
    return `${scope}:${ownerId}`;
  }

  listGraphOrchestrationTrace(projectId: string) {
    return graphOrchestrationTraceLog.list(projectId);
  }

  getGraphOrchestrationTraceText(projectId: string): string {
    return graphOrchestrationTraceLog.format(projectId);
  }

  clearGraphOrchestrationTrace(projectId: string): void {
    graphOrchestrationTraceLog.clear(projectId);
  }

  private orchTrace(
    projectId: string,
    partial: Omit<GraphOrchestrationTraceEntry, 'at'>,
  ): void {
    graphOrchestrationTraceLog.append(projectId, partial, this.now);
  }

  private orchHandoff(
    projectId: string,
    fromFn: string,
    toFn: string,
    detail?: string,
    partial?: Omit<GraphOrchestrationTraceEntry, 'at' | 'kind' | 'fn'>,
  ): void {
    this.orchTrace(projectId, {
      kind: 'handoff',
      fn: fromFn,
      detail: `→ ${toFn}${detail ? ` (${detail})` : ''}`,
      ...partial,
    });
    this.orchTrace(projectId, { kind: 'enter', fn: toFn, ...partial });
  }

  private workspaceBus: WorkspaceChangeBus | null = null;

  constructor(
    private readonly repo: BattleplanRepository,
    private readonly cursor: CursorClient,
    private readonly now: () => string = () => new Date().toISOString(),
    private readonly newId: () => string = () => crypto.randomUUID(),
    private readonly cursorApiKey: () => string = () => '',
  ) {}

  attachWorkspaceChangeBus(bus: WorkspaceChangeBus): void {
    this.workspaceBus = bus;
  }

  private touchWorkspace(projectId: string, areas: WorkspaceChangeArea[]): void {
    this.workspaceBus?.publish(projectId, areas, this.now());
  }

  private async appendProjectDecisionEntries(
    project: Project,
    incoming: DecisionLedgerEntry[],
  ): Promise<void> {
    if (!incoming.length) return;
    await appendDecisionEntries(this.repo, project, incoming, () => this.now());
    this.touchWorkspace(project.project_id, ['ledger']);
  }

  private async promoteTaskLocalDecisionsToLedger(projectId: string, taskId: string): Promise<void> {
    const task = await this.repo.getTask(taskId);
    if (!task) return;
    const project = await this.requireProject(projectId);
    const messages = await this.repo.listTaskMessages(taskId);
    const existing = await readDecisionLedgerEntries(this.repo, projectId);
    const candidates = collectPromotableDecisionsFromMessages(messages, task, { at: this.now() });
    const incoming = filterNewLedgerEntries(candidates, existing);
    await this.appendProjectDecisionEntries(project, incoming);
  }

  agentHasQueuedCursorRuns(agentId: string): boolean {
    return (this.queuedCursorRuns.get(agentId)?.length ?? 0) > 0;
  }

  private async inferCursorUsePlanMode(
    agentId: string,
    apiKey?: string,
  ): Promise<boolean | undefined> {
    try {
      const agent = await this.cursor.getAgent(agentId, apiKey);
      const fromAgent = usePlanModeFromRunMode(agent.mode);
      if (fromAgent !== undefined) return fromAgent;
      if (agent.latestRunId) {
        const run = await this.cursor.getRun(agentId, agent.latestRunId);
        const fromRun = usePlanModeFromRunMode(run.mode);
        if (fromRun !== undefined) return fromRun;
      }
      const runs = await this.cursor.listRuns(agentId);
      const mode = inferCursorRunModeFromRuns(runs);
      return usePlanModeFromRunMode(mode);
    } catch {
      return undefined;
    }
  }

  private async pushCursorAgentPlanMode(
    agentId: string,
    usePlanMode: boolean,
    apiKey?: string,
  ): Promise<void> {
    const mode = cursorRunModeFromUsePlanFlag(usePlanMode)!;
    await this.cursor.updateAgent(agentId, { mode }, apiKey);
  }

  listProjects(): Promise<Project[]> {
    return this.repo.listProjects();
  }

  async createProject(input: { initial_prompt: string; repo_url?: string; starting_ref?: string }): Promise<Project> {
    const initialPrompt = input.initial_prompt?.trim();
    if (!initialPrompt) throw new Error('initial_prompt is required.');
    const created = await this.cursor.createAgent({
      prompt: initialPrompt,
      mode: 'plan',
      repoUrl: input.repo_url?.trim() || undefined,
      startingRef: input.starting_ref?.trim() || DEFAULT_DEVELOP_BRANCH,
      autoCreatePr: false,
    });
    const timestamp = this.now();
    const project: Project = {
      project_id: this.newId(),
      title: created.agent.name?.trim() || 'Untitled battleplan',
      initial_prompt: initialPrompt,
      cursor_chat_link: created.agent.url,
      cursor_agent_id: created.agent.id,
      latest_run_id: created.run.id,
      repo_url: input.repo_url?.trim() || undefined,
      starting_ref: input.starting_ref?.trim() || DEFAULT_DEVELOP_BRANCH,
      release_source_ref: input.starting_ref?.trim() || DEFAULT_DEVELOP_BRANCH,
      cursor_use_plan_mode: true,
      status: 'TODO',
      created_at: timestamp,
      updated_at: timestamp,
    };
    applyProjectStatusTransition(project, 'DOING', 'execute_or_send');
    await this.repo.saveProject(project);
    await this.seedAgentLibraryForProject(project.project_id);
    await this.repo.saveMessage({
      message_id: this.newId(),
      scope: 'project',
      project_id: project.project_id,
      role: 'user',
      content: initialPrompt,
      created_at: timestamp,
      run_id: created.run.id,
      intent: 'chat',
    });
    return project;
  }

  async ensureAgentLibrary(projectId: string): Promise<Project> {
    await this.requireProject(projectId);
    await this.seedAgentLibraryForProject(projectId);
    const project = await this.requireProject(projectId);
    return project;
  }

  async executeProjectChat(projectId: string): Promise<{ message: ChatMessage; project: Project }> {
    const project = await this.requireProject(projectId);
    if (project.parent_task_id) {
      const parentTask = await this.repo.getTask(project.parent_task_id);
      if (parentTask?.status === 'ABANDONED') {
        throw new Error('This subproject is abandoned and cannot be executed.');
      }
    }
    if (project.cursor_agent_id) throw new Error('This project already has a Cursor agent.');
    const initial = project.initial_prompt?.trim();
    if (!initial) throw new Error('Initial prompt is required.');
    const dar = joinDarSections(await collectProjectDarSections(project, this.darLookup()));
    const payload = joinDarSections([dar, initial]);
    const runMode = resolveProjectCursorRunMode(project);
    const created = await this.cursor.createAgent({
      prompt: payload,
      name: project.title,
      mode: runMode,
      repoUrl: project.repo_url?.trim() || undefined,
      startingRef: agentSyncBaseBranch(project),
      autoCreatePr: false,
    });
    const timestamp = this.now();
    project.cursor_agent_id = created.agent.id;
    if (project.cursor_use_plan_mode === undefined) {
      project.cursor_use_plan_mode = runMode === 'plan';
    }
    project.cursor_chat_link = created.agent.url;
    project.latest_run_id = created.run.id;
    project.updated_at = timestamp;
    await this.repo.saveProject(project);
    if (project.parent_task_id) {
      await this.markSubprojectTaskDoing(project, created.run.id);
    } else if (!project.parent_project_id) {
      await this.markProjectDoingOnAgentChat(project);
      await this.repo.saveProject(project);
    }
    const message = await this.record({
      scope: 'project',
      project_id: projectId,
      role: 'user',
      content: initial,
      run_id: created.run.id,
      intent: 'chat',
    });
    return { message, project };
  }

  async updateProject(projectId: string, patch: {
    title?: string;
    repo_url?: string;
    starting_ref?: string;
    dar?: string;
    initial_prompt?: string;
    github_pat?: string;
    map_x?: number;
    map_y?: number;
    default_research_agent_id?: string;
    default_code_agent_id?: string;
    status?: TaskStatus;
    manual?: boolean;
    graph_discovery_index?: Project['graph_discovery_index'];
    discovery_session?: Project['discovery_session'] | null;
    task_templates?: Project['task_templates'];
    workflows?: Project['workflows'];
    template_instance_run?: Project['template_instance_run'];
    graph_orchestration?: Project['graph_orchestration'] | null;
    battleplan_storage_version?: number;
    release_source_ref?: string;
    release_target_ref?: string;
    /** Root project working branch (mirrors task_graphs.json git.project_working_branch). */
    project_working_branch?: string;
    release_post_merge_prompt?: string;
    prompts?: BattleplanPromptValues;
    mindmap_theme?: import('../core/mindmap-theme').MindmapThemeId;
    mindmap_placement_version?: number;
    mindmap_placement_pending_revert?: Project['mindmap_placement_pending_revert'] | null;
    cursor_use_plan_mode?: boolean;
  }): Promise<Project> {
    let project = await this.requireProject(projectId);
    const changes: string[] = [];
    if (patch.title !== undefined) {
      const next = patch.title.trim();
      if (!next) throw new Error('title is required.');
      if (next.length > 100) throw new Error('title must be 100 characters or fewer.');
      if (next !== project.title) changes.push(`Title: ${next}`);
      project.title = next;
    }
    if (patch.repo_url !== undefined) {
      const next = patch.repo_url.trim();
      if (next !== (project.repo_url ?? '')) changes.push(`Repository: ${next || 'cleared'}`);
      project.repo_url = next || undefined;
    }
    const previousStartingRef = project.starting_ref?.trim();
    if (patch.starting_ref !== undefined) {
      const next = patch.starting_ref.trim();
      if (next !== (project.starting_ref ?? '')) changes.push(`Source branch: ${next || 'develop'}`);
      project.starting_ref = next || undefined;
      project.release_source_ref = next || undefined;
    }
    if (patch.dar !== undefined) {
      const next = patch.dar.trim();
      if (next !== (project.dar ?? '')) changes.push('Data and Rules updated.');
      project.dar = next || undefined;
      project.prompts = {
        ...project.prompts,
        project_standing_context: next || undefined,
      };
    }
    if (patch.prompts !== undefined) {
      project = applyTaskGraphsPromptsToProject(project, patch.prompts);
      project.prompts = { ...project.prompts, ...patch.prompts };
      changes.push('Battleplan prompts updated.');
    }
    if (patch.initial_prompt !== undefined) {
      if (project.cursor_agent_id) throw new Error('Initial prompt cannot be changed after the Cursor agent has started.');
      const next = patch.initial_prompt.trim();
      if (next !== (project.initial_prompt ?? '')) changes.push('Initial prompt updated.');
      project.initial_prompt = next;
    }
    if (patch.github_pat !== undefined) {
      const next = patch.github_pat.trim();
      if (next !== (project.github_pat ?? '')) changes.push('GitHub token updated.');
      project.github_pat = next || undefined;
    }
    if (patch.release_post_merge_prompt !== undefined) {
      const next = patch.release_post_merge_prompt === ''
        ? ''
        : (patch.release_post_merge_prompt.trim() || undefined);
      const prev = project.release_post_merge_prompt;
      if (next !== prev) {
        if (next === '') changes.push('Post–Release Changes agent prompt: disabled');
        else changes.push('Post–Release Changes agent prompt updated.');
      }
      project.release_post_merge_prompt = next;
    }
    if (patch.release_source_ref !== undefined) {
      const next = patch.release_source_ref.trim();
      if (next !== (project.release_source_ref ?? '')) changes.push(`Source branch: ${next || 'develop'}`);
      project.release_source_ref = next || undefined;
      project.starting_ref = next || undefined;
    }
    if (patch.release_target_ref !== undefined) {
      const next = patch.release_target_ref.trim();
      if (next !== (project.release_target_ref ?? '')) changes.push(`Target branch: ${next || 'main'}`);
      project.release_target_ref = next || undefined;
    }
    if (patch.project_working_branch !== undefined) {
      const next = patch.project_working_branch.trim();
      const source = sourceBranch(project);
      if (next && !isProjectWorkingBranchDistinct(next, source)) {
        throw new Error(PROJECT_WORKING_BRANCH_SAME_AS_SOURCE_ERROR);
      }
      const prev = project.release_version_branch ?? '';
      if (next !== prev) changes.push(`Project working branch: ${next || 'cleared'}`);
      project.release_version_branch = next || undefined;
    }
    let mindmapProjectCoordsChanged = false;
    if (patch.map_x !== undefined) {
      project.map_x = patch.map_x;
      mindmapProjectCoordsChanged = true;
    }
    if (patch.map_y !== undefined) {
      project.map_y = patch.map_y;
      mindmapProjectCoordsChanged = true;
    }
    if (patch.mindmap_theme !== undefined) {
      const next = patch.mindmap_theme === 'light' ? 'light' : 'dark';
      if (next !== (project.mindmap_theme ?? 'dark')) changes.push(`Mindmap theme: ${next}`);
      project.mindmap_theme = next;
    }
    if (patch.mindmap_placement_version !== undefined) {
      project.mindmap_placement_version = patch.mindmap_placement_version;
    }
    if (patch.mindmap_placement_pending_revert !== undefined) {
      project.mindmap_placement_pending_revert = patch.mindmap_placement_pending_revert ?? undefined;
    }
    if (patch.default_research_agent_id !== undefined) {
      const next = patch.default_research_agent_id.trim();
      if (next !== (project.default_research_agent_id ?? '')) changes.push('Default research agent updated.');
      project.default_research_agent_id = next || undefined;
    }
    if (patch.default_code_agent_id !== undefined) {
      const next = patch.default_code_agent_id.trim();
      if (next !== (project.default_code_agent_id ?? '')) changes.push('Default code agent updated.');
      project.default_code_agent_id = next || undefined;
    }
    if (patch.cursor_use_plan_mode !== undefined) {
      if (patch.cursor_use_plan_mode !== project.cursor_use_plan_mode) {
        changes.push(patch.cursor_use_plan_mode ? 'Use Plan Mode enabled.' : 'Use Plan Mode disabled.');
      }
      project.cursor_use_plan_mode = patch.cursor_use_plan_mode;
      if (project.cursor_agent_id) {
        await this.pushCursorAgentPlanMode(project.cursor_agent_id, patch.cursor_use_plan_mode);
      }
    }
    if (patch.status !== undefined) {
      if (!TASK_STATUSES.includes(patch.status)) throw new Error('Unknown project status.');
      if (patch.status !== rootProjectStatus(project)) changes.push(`Status: ${patch.status}`);
      applyProjectStatusTransition(project, patch.status, patch.manual ? 'manual' : 'execute_or_send');
    }
    if (patch.graph_discovery_index !== undefined) {
      project.graph_discovery_index = patch.graph_discovery_index;
      changes.push('Task graph index updated.');
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'discovery_session')) {
      if (patch.discovery_session) project.discovery_session = patch.discovery_session;
      else delete project.discovery_session;
    }
    if (patch.task_templates !== undefined) {
      project.task_templates = patch.task_templates;
      changes.push('Task templates updated.');
    }
    if (patch.workflows !== undefined) {
      project.workflows = patch.workflows;
      changes.push('Workflow catalog updated.');
    }
    if (patch.template_instance_run !== undefined) {
      project.template_instance_run = patch.template_instance_run;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'graph_orchestration')) {
      if (patch.graph_orchestration) project.graph_orchestration = patch.graph_orchestration;
      else delete project.graph_orchestration;
    }
    if (patch.battleplan_storage_version !== undefined) {
      project.battleplan_storage_version = patch.battleplan_storage_version;
    }
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    if (mindmapProjectCoordsChanged) {
      await this.persistMindmapCoordsToTaskGraphs(projectId);
    }
    const gitFieldsTouched = patch.repo_url !== undefined
      || patch.starting_ref !== undefined
      || patch.release_source_ref !== undefined
      || patch.release_target_ref !== undefined
      || patch.project_working_branch !== undefined;
    const promptsTouched = patch.dar !== undefined
      || patch.release_post_merge_prompt !== undefined
      || patch.prompts !== undefined;
    if ((gitFieldsTouched || promptsTouched) && (project.task_graphs_format_version ?? 0) >= TASK_GRAPHS_FORMAT_VERSION) {
      try {
        await this.syncTaskGraphsToGitMirror(projectId, {
          gitUserConfiguredTouched: {
            repository_url: patch.repo_url !== undefined,
            project_working_branch: patch.project_working_branch !== undefined,
          },
        });
      } catch {
        // Keep project settings save successful when git push is unavailable.
      }
    }
    const startingRefChanged = patch.starting_ref !== undefined
      && (project.starting_ref?.trim() || '') !== (previousStartingRef || '');
    if (
      startingRefChanged
      && (project.task_graphs_format_version ?? 0) >= TASK_GRAPHS_FORMAT_VERSION
      && project.github_pat?.trim()
      && project.repo_url?.trim()
    ) {
      try {
        await this.pullTaskGraphsFromSourceBranch(projectId);
      } catch {
        // Source branch may not have task_graphs.json yet; do not fail project settings save.
      }
    }
    if (changes.length > 0) {
      await this.repo.saveMessage({
        message_id: this.newId(),
        scope: 'project',
        project_id: project.project_id,
        role: 'change',
        content: changes.join('\n'),
        created_at: this.now(),
        intent: 'chat',
      });
    }
    return project;
  }

  async deleteProject(projectId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    if (project.cursor_agent_id) await this.cursor.archiveAgent(project.cursor_agent_id);
    const tasks = await this.repo.listTasks(projectId);
    for (const task of tasks) {
      if (task.cursor_agent_id) await this.cursor.archiveAgent(task.cursor_agent_id);
    }
    await this.repo.deleteProject(projectId);
  }

  async listTasks(projectId: string): Promise<ProjectTask[]> {
    await this.seedAgentLibraryForProject(projectId);
    let project = await this.requireProject(projectId);
    if (seedProjectGraphDefaults(project)) {
      project.updated_at = this.now();
      await this.repo.saveProject(project);
    }
    const tasks = await this.repo.listTasks(projectId);
    let migrated = migrateLegacyDependencies(tasks);
    migrated = migrateMutualLinksToSiblingDependencies(tasks) || migrated;
    if (migrated) {
      await this.repo.saveTasks(tasks);
    }
    const storage = migrateProjectStorageToV2(project, tasks);
    let workingTasks = tasks;
    if (storage.migratedTasks > 0 || (project.battleplan_storage_version ?? 1) < BATTLEPLAN_STORAGE_VERSION) {
      await this.repo.saveProject(storage.project);
      await this.repo.saveTasks(storage.tasks);
      project = storage.project;
      workingTasks = storage.tasks;
    }
    const graphTypeMigrate = migrateTaskGraphTypeSchema(project, workingTasks);
    if (graphTypeMigrate.changed) {
      await this.repo.saveProject(graphTypeMigrate.project);
      await this.repo.saveTasks(graphTypeMigrate.tasks);
      project = graphTypeMigrate.project;
      workingTasks = graphTypeMigrate.tasks;
    }
    const gitPolicy = await this.maybeUpgradeGitPolicy(project, workingTasks);
    project = gitPolicy.project;
    workingTasks = gitPolicy.tasks;
    await this.repo.ensureLocalWorkspaceLayout();
    if (project.graph_recovery_session?.active) {
      const strippedActive = stripOrphanTaskReferences(
        workingTasks,
        new Set(workingTasks.map((task) => task.task_id)),
      );
      workingTasks = strippedActive.tasks;
      if (strippedActive.changed) {
        for (const task of workingTasks) {
          task.updated_at = this.now();
          await this.repo.saveTask(task);
        }
      }
      return workingTasks;
    }
    if (!project.task_graph_edges?.length) {
      project.task_graph_edges = rebuildGraphEdgesFromLegacy(workingTasks);
      project.updated_at = this.now();
      await this.repo.saveProject(project);
    }
    const graphTasks = tasksForValidatedTaskGraph(project, workingTasks);
    let graphResult = repairProjectTaskGraph(project, graphTasks);
    project = graphResult.project;
    const repairedGraphTasks = graphResult.tasks;
    const taskIds = new Set(repairedGraphTasks.map((task) => task.task_id));
    const graphValidateOptions = taskGraphValidationOptionsForProject(project);
    const displayIssues = taskGraphValidationIssues(
      graphEdgesForDisplay(project, repairedGraphTasks),
      taskIds,
      graphValidateOptions,
    );
    const validationIssues = displayIssues.length > 0
      ? displayIssues
      : taskGraphValidationIssues(project.task_graph_edges ?? [], taskIds, graphValidateOptions);
    if (validationIssues.length > 0) {
      if (project.graph_recovery_completed_at || project.task_graph_allow_accidental_cycles) {
        project = {
          ...project,
          task_graph_validation_issue: validationIssues[0],
        };
        graphResult = { project, tasks: workingTasks, changed: true };
      } else {
        const interactive = beginGraphRecoveryFromStorage(project, repairedGraphTasks, { mode: 'staged' });
        graphResult = {
          project: interactive.project,
          tasks: interactive.tasks,
          changed: true,
        };
        project = graphResult.project;
        workingTasks = patchTasksById(workingTasks, graphResult.tasks);
      }
    } else if (project.graph_recovery_session?.active) {
      const projectNext = { ...project };
      delete projectNext.graph_recovery_session;
      delete projectNext.task_graph_validation_issue;
      project = projectNext;
      graphResult = { ...graphResult, project, changed: true };
    }
    if (graphResult.changed) {
      workingTasks = patchTasksById(workingTasks, graphResult.tasks);
      project.updated_at = this.now();
      await this.repo.saveProject(project);
      for (const task of workingTasks) {
        task.updated_at = this.now();
        await this.repo.saveTask(task);
      }
    }
    return workingTasks;
  }

  async forceStartGraphRecovery(
    projectId: string,
    options?: { source?: import('../core/task-graph-interactive-recovery').GraphRecoveryStorageSource },
  ): Promise<Project> {
    const source = options?.source ?? 'local';
    let project = await this.requireProject(projectId);
    let tasks: ProjectTask[];
    if (source === 'git') {
      tasks = await this.importTaskGraphsFromGitMirror(projectId);
      project = await this.requireProject(projectId);
    } else {
      tasks = await this.repo.listTasks(projectId);
    }
    const interactive = beginGraphRecoveryFromStorage(project, tasks, { mode: 'staged', force: true });
    project = interactive.project;
    delete project.graph_recovery_completed_at;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    for (const task of interactive.tasks) {
      task.updated_at = this.now();
      await this.repo.saveTask(task);
    }
    return project;
  }

  async tickGraphRecovery(projectId: string): Promise<Project> {
    let project = await this.requireProject(projectId);
    const session = project.graph_recovery_session;
    if (!session?.active || session.mode !== 'staged' || session.pending || session.paused) {
      return project;
    }
    const tasks = await this.repo.listTasks(projectId);
    const nextSession = stagedGraphRecoveryStep(project, session, tasks);
    const finalized = finalizeGraphRecoveryProject(project, tasks, nextSession);
    project = finalized.project;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    const complete = !nextSession.active && !nextSession.pending;
    if (complete) {
      for (const task of finalized.tasks) {
        task.updated_at = this.now();
        await this.repo.saveTask(task);
      }
    } else {
      const priorById = new Map(tasks.map((task) => [task.task_id, task]));
      for (const task of finalized.tasks) {
        const prior = priorById.get(task.task_id);
        if (!prior || (prior.map_x === task.map_x && prior.map_y === task.map_y)) continue;
        task.updated_at = this.now();
        await this.repo.saveTask(task);
      }
    }
    return project;
  }

  async resolveGraphRecovery(projectId: string, resolution: GraphRecoveryResolution): Promise<Project> {
    let project = await this.requireProject(projectId);
    const session = project.graph_recovery_session;
    if (!session?.active) throw new Error('No active graph recovery session for this project.');
    const rawTasks = await this.repo.listTasks(projectId);
    const taskIds = new Set(rawTasks.map((task) => task.task_id));
    const resolved = resolveGraphRecoverySession(session, rawTasks, resolution);
    const finalized = finalizeGraphRecoveryProject(project, resolved.tasks, resolved.session);
    project = finalized.project;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    for (const task of finalized.tasks) {
      task.updated_at = this.now();
      await this.repo.saveTask(task);
    }
    return project;
  }

  async updateProjectTaskGraph(
    projectId: string,
    edges: import('../core/task-graph').TaskGraphEdge[],
    options?: { allowAccidentalDependencyCycles?: boolean },
  ): Promise<ProjectTask[]> {
    logGraphTabTrace('engine', 'update_project_task_graph:start', {
      project_id: projectId,
      proposed: summarizeTaskGraphEdges(edges),
    });
    try {
      const project = await this.requireProject(projectId);
      const tasks = await this.repo.listTasks(projectId);
      logGraphTabTrace('engine', 'update_project_task_graph:loaded', {
        project_id: projectId,
        disposition_before: summarizeTaskGraphDisposition(project, tasks),
      });
      const taskIds = new Set(tasks.map((task) => task.task_id));
      const filtered = filterGraphEdgesToTaskIds(edges, taskIds);
      validateTaskGraphEdges(filtered, taskIds, options);
      const synced = applyGraphEdgesToLegacyFields(tasks, filtered);
      project.task_graph_edges = canonicalTaskGraphEdges(project, synced);
      validateTaskGraphEdges(project.task_graph_edges, taskIds, options);
      logGraphTabTrace('engine', 'update_project_task_graph:normalized', {
        project_id: projectId,
        filtered: summarizeTaskGraphEdges(filtered),
        canonical: summarizeTaskGraphEdges(project.task_graph_edges),
        cleared_recovery: Boolean(project.graph_recovery_session?.active),
      });
      if (project.graph_recovery_session?.active) {
        const projectNext = { ...project };
        delete projectNext.graph_recovery_session;
        delete projectNext.task_graph_validation_issue;
        Object.assign(project, projectNext);
      }
      if (options?.allowAccidentalDependencyCycles) {
        project.task_graph_allow_accidental_cycles = true;
        if (!project.graph_recovery_completed_at) {
          project.graph_recovery_completed_at = this.now();
        }
        delete project.task_graph_validation_issue;
      }
      const timestamp = this.now();
      for (const task of synced) {
        task.updated_at = timestamp;
      }
      await this.repo.saveTasks(synced);
      project.updated_at = timestamp;
      const existingGraph = await this.repo.readTaskGraphsDocument(projectId);
      const doc = buildTaskGraphsDocument(project, synced, { existingGit: existingGraph?.git });
      await this.repo.writeTaskGraphsDocument(projectId, doc);
      logGraphTabTrace('engine', 'update_project_task_graph:document_written', {
        project_id: projectId,
        doc_edge_summary: summarizeTaskGraphEdges(doc.task_graph_edges),
        doc_node_count: doc.nodes.length,
      });
      await this.repo.saveProject(project);
      if ((project.task_graphs_format_version ?? 0) >= TASK_GRAPHS_FORMAT_VERSION) {
        try {
          await this.syncTaskGraphsToGitMirror(projectId);
          logGraphTabTrace('engine', 'update_project_task_graph:git_sync_ok', { project_id: projectId });
        } catch (error) {
          logGraphTabError('engine', 'update_project_task_graph:git_sync_failed', error, { project_id: projectId });
        }
      }
      const reloaded = await this.repo.listTasks(projectId);
      logGraphTabTrace('engine', 'update_project_task_graph:done', {
        project_id: projectId,
        disposition_after: summarizeTaskGraphDisposition(project, reloaded),
      });
      return synced;
    } catch (error) {
      logGraphTabError('engine', 'update_project_task_graph', error, { project_id: projectId });
      throw error;
    }
  }

  async projectNeedsTaskGraphsFormatUpgrade(projectId: string): Promise<boolean> {
    const project = await this.requireProject(projectId);
    const fileExists = await this.repo.taskGraphsFileExists(projectId);
    return needsTaskGraphsFormatUpgrade(project, { taskGraphsFileExists: fileExists });
  }

  /** Split legacy project_config, write task_graphs.json, commit and push to Source Branch. */
  async confirmTaskGraphsFormatUpgrade(projectId: string): Promise<Project> {
    const project = await this.requireProject(projectId);
    if (!project.github_pat?.trim() || !project.repo_url?.trim()) {
      throw new Error('Add a repository URL and GitHub token on the project before upgrading the format.');
    }
    const tasks = await this.listTasks(projectId);
    const existing = await this.repo.readTaskGraphsDocument(projectId);
    const codeBranches: Record<string, string | undefined> = {};
    for (const row of tasks) {
      const code = await this.repo.getCodeOutput(row.task_id);
      if (code?.branch?.trim()) codeBranches[row.task_id] = code.branch.trim();
    }
    const baseDoc = existing ?? buildTaskGraphsDocument(project, tasks);
    const doc = migrateTaskGraphsDocumentGitPolicy(project, tasks, baseDoc, {
      codeOutputBranchByTaskId: codeBranches,
    });
    const json = JSON.stringify(doc, null, 2);
    await this.repo.writeTaskGraphsDocument(projectId, doc);
    project.task_graphs_format_version = TASK_GRAPHS_GIT_POLICY_FORMAT_VERSION;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    await pushTaskGraphsDocumentToSourceBranch(project, json);
    return project;
  }

  /** Pull task_graphs.json from GitHub Source Branch and merge into this project. */
  async pullTaskGraphsFromSourceBranch(projectId: string): Promise<ProjectTask[]> {
    const project = await this.requireProject(projectId);
    const raw = await pullTaskGraphsUtf8FromSourceBranch(project);
    const branch = resolveProjectSourceBranch(project);
    const gitPath = battleplanTaskGraphsGitRelativePath(projectId);
    if (!raw?.trim()) {
      throw new Error(`No task_graphs.json on Source Branch "${branch}" at ${gitPath}.`);
    }
    await this.repo.writeGitMirrorFile(projectId, gitPath, raw);
    const doc = parseTaskGraphsDocument(JSON.parse(raw) as unknown);
    return this.applyTaskGraphsDocument(projectId, doc);
  }

  /** Merge task_graphs.json from Source Branch (GitHub) or local mirror fallback. */
  async importTaskGraphsFromGitMirror(projectId: string): Promise<ProjectTask[]> {
    const project = await this.requireProject(projectId);
    if (project.github_pat?.trim() && project.repo_url?.trim()) {
      return this.pullTaskGraphsFromSourceBranch(projectId);
    }
    const gitPath = battleplanTaskGraphsGitRelativePath(projectId);
    const raw = await this.repo.readGitMirrorFile(projectId, gitPath);
    if (!raw?.trim()) {
      throw new Error(`No task graphs file at ${gitPath}. Sync task graphs first.`);
    }
    const doc = parseTaskGraphsDocument(JSON.parse(raw) as unknown);
    return this.applyTaskGraphsDocument(projectId, doc);
  }

  async syncTaskGraphsToGitMirror(
    projectId: string,
    options?: { gitUserConfiguredTouched?: import('../core/task-graphs-document').TaskGraphsGitUserConfigured },
  ): Promise<void> {
    const project = await this.requireProject(projectId);
    const tasks = await this.listTasks(projectId);
    const existing = await this.repo.readTaskGraphsDocument(projectId);
    const doc = buildTaskGraphsDocument(project, tasks, {
      existingGit: existing?.git,
      gitUserConfiguredTouched: options?.gitUserConfiguredTouched,
    });
    const json = JSON.stringify(doc, null, 2);
    await this.repo.writeTaskGraphsDocument(projectId, doc);
    const ledgerDoc = await this.repo.readDecisionLedgerDocument(projectId);
    if (ledgerDoc) {
      const ledgerJson = JSON.stringify(ledgerDoc, null, 2);
      await this.repo.writeGitMirrorFile(projectId, battleplanDecisionLedgerGitRelativePath(projectId), ledgerJson);
    }
    if (project.github_pat?.trim() && project.repo_url?.trim()) {
      await pushTaskGraphsDocumentToSourceBranch(project, json);
    }
  }

  async applyTaskGraphsDocument(projectId: string, doc: TaskGraphsDocument): Promise<ProjectTask[]> {
    if (doc.project_id !== projectId) {
      throw new Error(`task_graphs.json project_id (${doc.project_id}) does not match this project.`);
    }
    const project = await this.requireProject(projectId);
    const tasks = await this.repo.listTasks(projectId);
    const existing = await this.repo.readTaskGraphsDocument(projectId);
    const applied = mergeTaskGraphsIntoProject(project, tasks, doc, { localGit: existing?.git });
    applied.project.updated_at = this.now();
    await this.repo.saveProject(applied.project);
    for (const task of applied.tasks) {
      task.updated_at = this.now();
      await this.repo.saveTask(task);
    }
    await this.repo.writeTaskGraphsDocument(
      projectId,
      buildTaskGraphsDocument(applied.project, applied.tasks, { existingGit: existing?.git }),
    );
    return applied.tasks;
  }

  async applyGraphDeltaProposal(projectId: string, proposal: GraphDeltaProposal): Promise<ProjectTask[]> {
    const project = await this.requireProject(projectId);
    const tasks = await this.listTasks(projectId);
    const result = applyGraphDeltaToProject(project, tasks, proposal, {
      newTaskId: () => this.newId(),
      now: () => this.now(),
    });
    if (result.issues.length > 0) {
      throw new Error(result.issues.join('\n'));
    }
    result.project.updated_at = this.now();
    await this.repo.saveProject(result.project);
    for (const task of result.tasks) {
      task.updated_at = this.now();
      await this.repo.saveTask(task);
    }
    const existingGraph = await this.repo.readTaskGraphsDocument(projectId);
    await this.repo.writeTaskGraphsDocument(
      projectId,
      buildTaskGraphsDocument(result.project, result.tasks, { existingGit: existingGraph?.git }),
    );
    this.touchWorkspace(projectId, ['project', 'tasks', 'orchestration', 'needs_attention']);
    return result.tasks;
  }

  async createTask(projectId: string, input: {
    title?: string;
    dar?: string;
    initial_prompt?: string;
    output_type?: OutputType;
    node_kind?: TaskNodeKind;
    lifecycle_phase?: import('../core/models').LifecyclePhase;
    depends_on?: string;
    map_x?: number;
    map_y?: number;
  }): Promise<ProjectTask> {
    await this.seedAgentLibraryForProject(projectId);
    const existing = await this.repo.listTasks(projectId);
    const title = input.title?.trim() || 'New task';
    const outputType = input.output_type ?? 'research';
    const dar = input.dar !== undefined ? input.dar.trim() : defaultDarForOutputType(outputType);
    const initialPrompt = input.initial_prompt?.trim() ?? '';
    if (!isAllowedOutputType(outputType)) {
      throw new Error('output_type is not supported for manual task create.');
    }
    const parentId = input.depends_on?.trim();
    if (parentId && !existing.some((task) => task.task_id === parentId)) {
      throw new Error('depends_on must be a task in this project.');
    }
    const timestamp = this.now();
    const task: ProjectTask = {
      task_id: this.newId(),
      project_id: projectId,
      title,
      prompt: dar,
      dar: dar || undefined,
      initial_prompt: initialPrompt || undefined,
      dependencies: [],
      status: 'TODO',
      output_type: outputType,
      order: existing.length,
      created_at: timestamp,
      updated_at: timestamp,
    };
    if (input.map_x !== undefined && input.map_y !== undefined) {
      const placed = placeTaskOnMindmapForTask(input.map_x, input.map_y, {
        output_type: outputType,
        node_kind: input.node_kind,
      });
      task.map_x = placed.x;
      task.map_y = placed.y;
    } else {
      if (input.map_x !== undefined) task.map_x = input.map_x;
      if (input.map_y !== undefined) task.map_y = input.map_y;
    }
    if (input.node_kind !== undefined) task.node_kind = input.node_kind;
    if (input.lifecycle_phase !== undefined) task.lifecycle_phase = input.lifecycle_phase;
    const project = await this.requireProject(projectId);
    if (outputType === 'research' && project.default_research_agent_id) {
      task.research_agent_id = project.default_research_agent_id;
    }
    if (outputType === 'code' && project.default_code_agent_id) {
      task.code_agent_id = project.default_code_agent_id;
    }
    if (outputType === 'subproject') {
      const nested = await this.createNestedProject(projectId, {
        title,
        parentTaskId: parentId,
      });
      task.subproject_id = nested.project_id;
      await this.attachSubproject(
        projectId,
        nested.project_id,
        parentId ? { kind: 'task', taskId: parentId } : { kind: 'project' },
      );
    }
    if (parentId) {
      const parent = existing.find((item) => item.task_id === parentId);
      if (parent) {
        parent.dependencies = [...new Set([...parent.dependencies, task.task_id])];
        parent.updated_at = timestamp;
      }
    }
    if (parentId) {
      const parent = existing.find((item) => item.task_id === parentId);
      if (parent) await this.repo.saveTask(parent);
    }
    task.brief = completeBriefForTask(task, project);
    const withBranch = ensureTaskBriefWorkingBranch(task, project);
    task.brief = withBranch.brief;
    task.connector_kind = task.connector_kind ?? defaultConnectorForTask(task, project);
    await this.repo.saveTask(task);
    await this.persistGraphAfterTaskChange(projectId);
    const parent = parentId ? existing.find((item) => item.task_id === parentId) : undefined;
    await this.repo.saveMessage(this.taskNote(
      task,
      parent ? `Created task connected to "${parent.title}".` : 'Created task connected to the project.',
    ));
    return task;
  }

  async createTasks(
    projectId: string,
    drafts: TaskDraft[],
    parentTaskId?: string,
    graphEdgeDrafts?: GeneratedTaskEdgeDraft[],
    options?: CreateTasksOptions,
  ): Promise<ProjectTask[]> {
    await this.requireProject(projectId);
    const normalized = normalizeDrafts(drafts);
    const existing = await this.repo.listTasks(projectId);
    const timestamp = this.now();
    const project = await this.requireProject(projectId);
    const created: ProjectTask[] = normalized.map((draft, index) => {
      const dar = defaultDarForOutputType(draft.output_type);
      const initialPrompt = draft.prompt.trim();
      const taskId = this.newId();
      const skeleton = {
        task_id: taskId,
        project_id: projectId,
        title: draft.title,
        prompt: dar,
        dar: dar || undefined,
        initial_prompt: initialPrompt || undefined,
        dependencies: [] as string[],
        status: 'TODO' as const,
        output_type: draft.output_type,
        order: existing.length + index,
        research_agent_id: draft.output_type === 'research' ? project.default_research_agent_id : undefined,
        code_agent_id: draft.output_type === 'code' ? project.default_code_agent_id : undefined,
        node_kind: draft.node_kind,
        loop_mode: draft.loop_mode ?? defaultLoopModeForNodeKind(draft.node_kind),
        connector_kind: draft.connector_kind,
        backend_idempotency_key: taskId,
        created_at: timestamp,
        updated_at: timestamp,
      };
      const discoverySlug = draft.discovery_task_slug?.trim();
      const repoPath = (draft.repo_path?.trim()
        || (discoverySlug ? expectedDiscoveryRepoPath(projectId, discoverySlug) : undefined)
        || battleplanTaskRepoPath(projectId, taskId)).replace(/\/?$/, '/');
      return {
        ...skeleton,
        brief: completeBriefForTask({ ...skeleton, lifecycle_phase: draft.lifecycle_phase } as ProjectTask, project, draft.brief),
        connector_kind: draft.connector_kind ?? defaultConnectorForTask({ ...skeleton, lifecycle_phase: draft.lifecycle_phase } as ProjectTask, project),
        lifecycle_phase: draft.lifecycle_phase,
        repo_path: repoPath,
        discovery_task_slug: discoverySlug || undefined,
        graph_id: draft.graph_id,
        pattern_id: draft.pattern_id,
        template_ids: draft.template_ids,
        cross_graph_edit_rationale: draft.cross_graph_edit_rationale,
        graph_type: draft.graph_type,
        research_mode: draft.research_mode,
        decision_mode: draft.decision_mode,
        discovery_outputs: draft.discovery_outputs?.length ? [...draft.discovery_outputs] : undefined,
      };
    });
    bindDraftDependsOn(existing, created, normalized);
    bindSequentialDraftLinks(existing, created, normalized);
    if (parentTaskId) {
      linkCreatedTasksUnderParent(existing, created, parentTaskId);
    }
    const allTasks = [...existing, ...created];
    await this.repo.saveTasks(allTasks);
    const sourceTask = options?.sourceTaskId
      ? allTasks.find((item) => item.task_id === options.sourceTaskId)
        ?? await this.repo.getTask(options.sourceTaskId)
      : null;
    const agentBranch = await resolveDiscoveryAgentBranch({
      project,
      sourceTask,
      cursor: this.cursor,
      replyText: options?.assistantReplyText,
      branchHint: options?.agentBranchHint,
    });
    for (const task of created) {
      if (task.output_type === 'research' && task.repo_path) {
        await this.repo.saveResearchOutput({
          task_id: task.task_id,
          repo: normalizeRepoUrl(project.repo_url || ''),
          branch: agentBranch,
          pr_message: task.title.slice(0, 500),
          pr_link: '',
          path: task.repo_path,
        });
      }
    }
    await this.syncDiscoveryCollateralFromGit(project, created, normalized, agentBranch);
    const legacyEdges = rebuildGraphEdgesFromLegacy(allTasks);
    const advancedEdges = graphEdgeDrafts?.length
      ? buildGraphEdgesFromDrafts(existing, created, graphEdgeDrafts)
      : [];
    const taskIds = new Set(allTasks.map((task) => task.task_id));
    project.task_graph_edges = graphEdgeDrafts?.length
      ? mergeGraphAfterGenerateTasksImport(legacyEdges, advancedEdges)
      : mergeLegacyTreeOrderingIntoGraph(project.task_graph_edges, allTasks);
    project.task_graph_edges = filterGraphEdgesToTaskIds(project.task_graph_edges, taskIds);
    validateTaskGraphEdges(project.task_graph_edges, taskIds);
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    return created;
  }

  private async syncDiscoveryCollateralFromGit(
    project: Project,
    created: ProjectTask[],
    normalized: NormalizedDraft[],
    agentBranch: string,
  ): Promise<void> {
    const token = project.github_pat?.trim();
    const slug = projectRepoSlug(project);
    if (!token || !slug) return;
    const writeMirrorFile = (gitRelativePath: string, content: string) =>
      this.repo.writeGitMirrorFile(project.project_id, gitRelativePath, content);
    for (let index = 0; index < created.length; index++) {
      const task = created[index];
      const draft = normalized[index];
      if (!draft) continue;
      const folder = collateralFolderForDraft(draft);
      const extraPaths = draft.git_paths ?? [];
      if (!folder && extraPaths.length === 0) continue;

      const synced = new Set<string>();
      if (folder) {
        for (const path of await syncGithubBattleplanFolder({
          token,
          owner: slug.owner,
          repo: slug.repo,
          ref: agentBranch,
          folderPath: folder,
          writeMirrorFile,
        })) {
          synced.add(path);
        }
      }
      for (const rawPath of extraPaths) {
        try {
          const path = assertBattleplanGitMirrorPath(rawPath);
          if (synced.has(path)) continue;
          const content = await fetchGithubRepositoryFile({
            token,
            owner: slug.owner,
            repo: slug.repo,
            path,
            ref: agentBranch,
          });
          if (content === null) continue;
          await writeMirrorFile(path, content);
          synced.add(path);
        } catch {
          continue;
        }
      }
      if (synced.size === 0) continue;

      const manifestEntries = [...synced].map((path) => ({
        path,
        description: 'Mirrored from discovery agent branch',
      }));
      task.output_manifest = mergeOutputManifest(task.output_manifest, manifestEntries);

      const briefPath = pickBriefPathFromSynced([...synced], draft.brief_path);
      if (briefPath && !draft.brief) {
        const localBrief = await this.repo.readGitMirrorFile(project.project_id, briefPath);
        const fromGit = localBrief ? taskBriefFromGitFileContent(localBrief, briefPath) : undefined;
        if (fromGit) task.brief = completeBriefForTask(task, project, fromGit);
      }
      task.updated_at = this.now();
      await this.repo.saveTask(task);
    }
  }

  async relocateMindmapLink(
    projectId: string,
    link: MindmapLinkRef,
    end: 'from' | 'to',
    dropNodeId: string,
  ): Promise<ProjectTask[]> {
    await this.requireProject(projectId);
    const tasks = await this.listTasks(projectId);
    const updated = applyLinkRelocation(tasks, link, end, dropNodeId);
    const timestamp = this.now();
    const beforeById = new Map(tasks.map((task) => [task.task_id, task]));
    for (const task of updated) {
      const before = beforeById.get(task.task_id);
      if (!before) continue;
      const depsChanged = before.dependencies.join(',') !== task.dependencies.join(',');
      const siblingsChanged = (before.sibling_dependencies ?? []).join(',') !== (task.sibling_dependencies ?? []).join(',');
      if (!depsChanged && !siblingsChanged) continue;
      task.updated_at = timestamp;
      await this.repo.saveTask(task);
      await this.repo.saveMessage(this.taskNote(task, 'Mindmap link updated.'));
    }
    await this.persistGraphAfterTaskChange(projectId);
    return updated;
  }

  async updateTask(projectId: string, taskId: string, patch: {
    title?: string;
    dar?: string;
    initial_prompt?: string;
    dependencies?: string[];
    sibling_dependencies?: string[];
    output_type?: OutputType;
    node_kind?: import('../core/task-node-kind').TaskNodeKind;
    lifecycle_phase?: import('../core/models').LifecyclePhase;
    repo_path?: string;
    graph_id?: string;
    pattern_id?: string;
    template_ids?: string[];
    execute_config?: import('../core/n8n-workflow').ExecuteTaskConfig;
    add_workflow_config?: import('../core/n8n-workflow').AddWorkflowTaskConfig;
    output_manifest?: import('../core/battleplan-storage').TaskOutputManifest;
    cross_graph_edit_rationale?: string;
    status?: TaskStatus;
    manual?: boolean;
    brainstorming_abandoned?: boolean;
    map_x?: number;
    map_y?: number;
    research_agent_id?: string;
    code_agent_id?: string;
    cursor_chat_link?: string;
    cursor_use_plan_mode?: boolean;
    brief?: TaskBrief;
    regenerate_brief?: boolean;
  }): Promise<ProjectTask> {
    const task = await this.requireTask(projectId, taskId);
    const project = await this.requireProject(projectId);
    const changes: string[] = [];
    if (patch.title !== undefined) {
      const title = patch.title.trim();
      if (!title) throw new Error('title is required.');
      if (title !== task.title) changes.push(`Title: ${title}`);
      task.title = title;
    }
    if (patch.dar !== undefined) {
      const dar = patch.dar.trim();
      if (dar !== taskDar(task)) changes.push('Data and Rules updated.');
      task.dar = dar || undefined;
      task.prompt = dar;
    }
    if (patch.initial_prompt !== undefined) {
      const initial = patch.initial_prompt.trim();
      const saved = taskInitialPrompt(task);
      if (task.cursor_agent_id && initial !== saved) {
        throw new Error('Initial prompt cannot be changed after the Cursor agent has started.');
      }
      if (initial !== saved) changes.push('Initial prompt updated.');
      task.initial_prompt = initial || undefined;
    }
    if (patch.output_type !== undefined) {
      if (!isAllowedOutputType(patch.output_type)) {
        throw new Error('output_type is not supported.');
      }
      if (patch.output_type !== task.output_type) {
        if (patch.output_type !== 'subproject' && task.output_type !== 'subproject') {
          const codeOutput = await this.repo.getCodeOutput(taskId);
          const researchOutput = await this.repo.getResearchOutput(taskId);
          const codeActive = taskStoredOutputActive(codeOutput);
          const researchActive = taskStoredOutputActive(researchOutput);
          const nodeKindChanging = patch.node_kind !== undefined && patch.node_kind !== task.node_kind;
          const nextOutput = patch.output_type;
          if (codeOutput && researchOutput) {
            if (nodeKindChanging && (nextOutput === 'research' || nextOutput === 'code')) {
              if (nextOutput === 'research') {
                await this.repo.clearCodeOutput(taskId);
                if (codeActive) changes.push('Cleared code output metadata after kind change.');
              } else {
                await this.repo.clearResearchOutput(taskId);
                if (researchActive) changes.push('Cleared research output metadata after kind change.');
              }
            } else if (codeActive && researchActive) {
              throw new Error('Split mixed outputs into two tasks instead of changing output_type.');
            } else if (nextOutput === 'research') {
              await this.repo.clearCodeOutput(taskId);
            } else if (nextOutput === 'code') {
              await this.repo.clearResearchOutput(taskId);
            }
          }
        }
        if (patch.output_type === 'subproject' && !task.subproject_id) {
          const nested = await this.createNestedProject(projectId, {
            title: task.title,
            parentTaskId: task.task_id,
          });
          task.subproject_id = nested.project_id;
          await this.attachSubproject(projectId, nested.project_id, { kind: 'task', taskId: task.task_id });
        }
        if (patch.output_type === 'subproject') {
          task.node_kind = undefined;
        }
        changes.push(`Output: ${patch.output_type}`);
      }
      task.output_type = patch.output_type;
    }
    let graphStructureChanged = false;
    if (patch.dependencies !== undefined) {
      const nextDependencies = [...new Set(patch.dependencies)];
      if (nextDependencies.join(',') !== task.dependencies.join(',')) {
        changes.push('Dependencies updated.');
        graphStructureChanged = true;
      }
      task.dependencies = nextDependencies;
    }
    if (patch.sibling_dependencies !== undefined) {
      const next = [...new Set(patch.sibling_dependencies.filter((id) => id !== task.task_id))];
      const previous = task.sibling_dependencies ?? [];
      if (next.join(',') !== previous.join(',')) {
        changes.push('Graph links updated.');
        graphStructureChanged = true;
      }
      task.sibling_dependencies = next;
    }
    if (patch.status !== undefined) {
      if (!isStatus(patch.status)) throw new Error('Unknown task status.');
      if (patch.status !== task.status) changes.push(`Status: ${patch.status}`);
      await this.applyStatus(task, patch.status, Boolean(patch.manual));
      if (patch.status === 'ABANDONED') {
        await this.cascadeAbandonChildren(projectId, task);
      }
      if (patch.status === 'DONE') {
        void this.afterTaskReachedDone(projectId, task.task_id);
        void this.autoDispatchReadyTasks(projectId);
      }
    }
    let mindmapTaskCoordsChanged = false;
    if (patch.map_x !== undefined || patch.map_y !== undefined) {
      const x = patch.map_x ?? task.map_x;
      const y = patch.map_y ?? task.map_y;
      if (Number.isFinite(x) && Number.isFinite(y)) {
        const placed = placeTaskOnMindmapForTask(x as number, y as number, task);
        task.map_x = placed.x;
        task.map_y = placed.y;
        mindmapTaskCoordsChanged = true;
      } else {
        if (patch.map_x !== undefined) task.map_x = patch.map_x;
        if (patch.map_y !== undefined) task.map_y = patch.map_y;
        mindmapTaskCoordsChanged = true;
      }
    }
    if (patch.research_agent_id !== undefined) {
      const next = patch.research_agent_id.trim();
      if (next !== (task.research_agent_id ?? '')) changes.push('Research agent updated.');
      task.research_agent_id = next || undefined;
    }
    if (patch.regenerate_brief) {
      task.brief = completeBriefForTask(task, project);
      changes.push('Task brief regenerated.');
    } else if (patch.brief !== undefined) {
      const previousCanonical = completeBriefForTask(task, project, task.brief);
      const nextBrief = completeBriefForTask(task, project, patch.brief);
      task.brief = nextBrief;
      if (!taskBriefsEqual(previousCanonical, nextBrief)) {
        changes.push('Task brief updated.');
      }
    }
    if (patch.code_agent_id !== undefined) {
      const next = patch.code_agent_id.trim();
      if (next !== (task.code_agent_id ?? '')) changes.push('Code agent updated.');
      task.code_agent_id = next || undefined;
    }
    if (patch.cursor_chat_link !== undefined) {
      const next = patch.cursor_chat_link.trim();
      if (next !== (task.cursor_chat_link ?? '')) changes.push('Cursor agent URL updated.');
      task.cursor_chat_link = next || undefined;
    }
    if (patch.cursor_use_plan_mode !== undefined) {
      if (patch.cursor_use_plan_mode !== task.cursor_use_plan_mode) {
        changes.push(patch.cursor_use_plan_mode ? 'Use Plan Mode enabled.' : 'Use Plan Mode disabled.');
      }
      task.cursor_use_plan_mode = patch.cursor_use_plan_mode;
      if (task.cursor_agent_id) {
        const codeAgent = findProjectAgent(
          await this.repo.listProjectAgents(projectId),
          resolveCodeAgentId(task, project),
        );
        const launch = cursorLaunchFromLibrary(codeAgent, project, this.cursorApiKey());
        await this.pushCursorAgentPlanMode(
          task.cursor_agent_id,
          patch.cursor_use_plan_mode,
          launch.apiKey,
        );
      }
    }
    if (patch.node_kind !== undefined && patch.node_kind !== task.node_kind) {
      changes.push(`Node kind: ${patch.node_kind ?? 'default'}`);
      task.node_kind = patch.node_kind;
    }
    if (patch.lifecycle_phase !== undefined && patch.lifecycle_phase !== task.lifecycle_phase) {
      changes.push(`Lifecycle: ${patch.lifecycle_phase}`);
      task.lifecycle_phase = patch.lifecycle_phase;
    }
    if (patch.repo_path !== undefined) {
      const next = patch.repo_path.trim().replace(/\/?$/, '/');
      if (next !== (task.repo_path ?? '')) changes.push('Repo folder updated.');
      task.repo_path = next || undefined;
    }
    if (patch.graph_id !== undefined) task.graph_id = patch.graph_id || undefined;
    if (patch.pattern_id !== undefined) task.pattern_id = patch.pattern_id || undefined;
    if (patch.template_ids !== undefined) task.template_ids = patch.template_ids;
    if (patch.execute_config !== undefined) task.execute_config = patch.execute_config;
    if (patch.add_workflow_config !== undefined) task.add_workflow_config = patch.add_workflow_config;
    if (patch.output_manifest !== undefined) task.output_manifest = patch.output_manifest;
    if (patch.cross_graph_edit_rationale !== undefined) {
      task.cross_graph_edit_rationale = patch.cross_graph_edit_rationale || undefined;
    }
    if (patch.brainstorming_abandoned !== undefined && patch.brainstorming_abandoned !== task.brainstorming_abandoned) {
      changes.push(patch.brainstorming_abandoned ? 'Brainstorming abandoned.' : 'Brainstorming resumed.');
      task.brainstorming_abandoned = patch.brainstorming_abandoned;
    }
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    if (mindmapTaskCoordsChanged) {
      await this.persistMindmapCoordsToTaskGraphs(projectId);
    }
    if (graphStructureChanged) await this.persistGraphAfterTaskChange(projectId);
    if (changes.length > 0) await this.repo.saveMessage(this.taskNote(task, changes.join('\n')));
    return task;
  }

  transition(projectId: string, taskId: string, status: TaskStatus, manual: boolean): Promise<ProjectTask> {
    return this.updateTask(projectId, taskId, { status, manual });
  }

  async deleteTask(projectId: string, taskId: string): Promise<void> {
    const task = await this.requireTask(projectId, taskId);
    if (task.cursor_agent_id) await this.cursor.archiveAgent(task.cursor_agent_id);
    await this.repo.deleteTask(taskId);
    const project = await this.requireProject(projectId);
    const tasks = await this.repo.listTasks(projectId);
    const repaired = repairProjectTaskGraph(project, tasks);
    if (repaired.changed) {
      await this.repo.saveProject({ ...repaired.project, updated_at: this.now() });
      for (const row of repaired.tasks) {
        await this.repo.saveTask({ ...row, updated_at: this.now() });
      }
    }
  }

  async reorderTasks(projectId: string, taskIds: string[]): Promise<ProjectTask[]> {
    await this.requireProject(projectId);
    const tasks = await this.repo.listTasks(projectId);
    if (taskIds.length !== tasks.length || new Set(taskIds).size !== taskIds.length) {
      throw new Error('Reorder must include each task in the project exactly once.');
    }
    const byId = new Map(tasks.map((task) => [task.task_id, task]));
    const timestamp = this.now();
    const ordered = taskIds.map((taskId, order) => {
      const task = byId.get(taskId);
      if (!task) throw new Error(`Unknown task ${taskId}.`);
      return { ...task, order, updated_at: timestamp };
    });
    await this.repo.saveTasks(ordered);
    return ordered;
  }

  getCodeOutput(taskId: string): Promise<TaskCodeOutput | null> {
    return this.repo.getCodeOutput(taskId);
  }

  async saveCodeOutput(taskId: string, output: Omit<TaskCodeOutput, 'task_id'>): Promise<TaskCodeOutput> {
    const saved = { ...output, task_id: taskId };
    await this.repo.saveCodeOutput(saved);
    return saved;
  }

  getResearchOutput(taskId: string): Promise<TaskResearchOutput | null> {
    return this.repo.getResearchOutput(taskId);
  }

  async saveResearchOutput(taskId: string, output: Omit<TaskResearchOutput, 'task_id'>): Promise<TaskResearchOutput> {
    const saved = { ...output, task_id: taskId };
    await this.repo.saveResearchOutput(saved);
    return saved;
  }

  async listProjectMessages(projectId: string, options?: { syncAgent?: boolean }): Promise<ConversationPage> {
    let project = await this.requireProject(projectId);
    if (options?.syncAgent !== false && project.cursor_agent_id) {
      await this.flushQueuedCursorRuns(project.cursor_agent_id);
      if (project.latest_run_id) {
        await this.importActiveRunTranscript(
          project.cursor_agent_id,
          project.latest_run_id,
          { scope: 'project', projectId },
        );
      }
      await this.importFinishedRuns(project.cursor_agent_id, { scope: 'project', projectId });
      await this.syncArtifacts(project.cursor_agent_id, { scope: 'project', projectId });
    }
    const messages = await this.repo.listProjectMessages(projectId);
    project = await this.requireProject(projectId);
    let latestAgentRun: AgentRunTextSource | undefined;
    if (project.cursor_agent_id && project.latest_run_id) {
      try {
        const live = await this.cursor.getRun(project.cursor_agent_id, project.latest_run_id);
        const userForRun = messages.find((message) => (
          message.role === 'user' && message.run_id === project.latest_run_id
        ));
        latestAgentRun = {
          status: normalizeAgentRunStatus(live.status),
          result: live.result,
          git: live.git,
          mode: live.mode ?? userForRun?.cursor_run_mode,
        };
      } catch {
        // Cursor temporarily unavailable.
      }
    }
    let inferredPlan: boolean | undefined;
    if (project.cursor_agent_id) {
      inferredPlan = await this.inferCursorUsePlanMode(project.cursor_agent_id);
      if (inferredPlan !== undefined && project.cursor_use_plan_mode === undefined) {
        project.cursor_use_plan_mode = inferredPlan;
        project.updated_at = this.now();
        await this.repo.saveProject(project);
      }
    }
    const cursorUsePlanMode = resolveCursorUsePlanModeForUi(project.cursor_use_plan_mode, inferredPlan);
    return {
      messages,
      artifacts: await this.repo.listArtifacts('project', projectId),
      project,
      latestAgentRun,
      cursorUsePlanMode,
      pendingCursorDialog: this.cursorPendingDialog.get(this.cursorDialogKey('project', projectId)) ?? [],
    };
  }

  setProjectCursorPlanMode(projectId: string, usePlanMode: boolean): Promise<Project> {
    return this.updateProject(projectId, { cursor_use_plan_mode: usePlanMode });
  }

  transitionProject(projectId: string, status: TaskStatus, manual: boolean): Promise<Project> {
    return this.updateProject(projectId, { status, manual });
  }

  listPendingChanges(projectId: string): Promise<PendingChange[]> {
    return this.repo.listPendingChanges(projectId);
  }

  async getProjectContext(projectId: string): Promise<ProjectContextBundle> {
    const project = await this.requireProject(projectId);
    const doc = await this.repo.readTaskGraphsDocument(projectId);
    return buildProjectContextBundle(project, doc);
  }

  listProjectAgents(projectId: string): Promise<ProjectAgent[]> {
    return this.repo.listProjectAgents(projectId);
  }

  saveProjectAgents(projectId: string, agents: ProjectAgent[]): Promise<void> {
    return this.repo.saveProjectAgents(projectId, agents);
  }

  savePendingChanges(projectId: string, changes: PendingChange[]): Promise<void> {
    return this.repo.savePendingChanges(projectId, changes);
  }

  async recomputePendingChanges(projectId: string, context?: {
    tasks: ProjectTask[];
    codeOutputs: Record<string, TaskCodeOutput | null>;
    researchOutputs: Record<string, TaskResearchOutput | null>;
  }): Promise<PendingChange[]> {
    const testDelayMs = battleplanTestRecomputePendingDelayMs();
    if (testDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, testDelayMs));
    }
    const project = await this.requireProject(projectId);
    const doc = await this.repo.readTaskGraphsDocument(projectId);
    const docGit = doc?.git ?? null;
    const slug = projectRepoSlug(project, docGit);
    if (!slug) {
      await this.repo.savePendingChanges(projectId, []);
      return [];
    }
    let tasks = context?.tasks;
    let codeOutputs = context?.codeOutputs;
    let researchOutputs = context?.researchOutputs;
    if (!tasks) {
      tasks = await this.repo.listTasks(projectId);
      codeOutputs = {};
      researchOutputs = {};
      await Promise.all(tasks.map(async (task) => {
        if (task.output_type === 'code') {
          codeOutputs![task.task_id] = await this.repo.getCodeOutput(task.task_id);
        } else if (task.output_type === 'research') {
          researchOutputs![task.task_id] = await this.repo.getResearchOutput(task.task_id);
        }
      }));
    }
    const token = project.github_pat?.trim();
    const rows = await pendingChangesFromSourceTargetCompare({
      project,
      docGit,
      tasks,
      codeOutputs: codeOutputs ?? {},
      researchOutputs: researchOutputs ?? {},
      token,
      fetchCommits: fetchCommitsAheadOfBase,
      loadPull: (owner, repo, number) => fetchGithubPullRequest(owner, repo, number, token),
    });
    await this.repo.savePendingChanges(projectId, rows);
    return rows;
  }

  /** @deprecated Prefer {@link recomputePendingChanges}; persists and ignores `current`. */
  async syncPendingChanges(projectId: string, input: {
    tasks: ProjectTask[];
    codeOutputs: Record<string, TaskCodeOutput | null>;
    researchOutputs: Record<string, TaskResearchOutput | null>;
    current: PendingChange[];
  }): Promise<PendingChange[]> {
    return this.recomputePendingChanges(projectId, {
      tasks: input.tasks,
      codeOutputs: input.codeOutputs,
      researchOutputs: input.researchOutputs,
    });
  }

  async sendProjectMessage(
    projectId: string,
    message: string,
    options?: { delivery?: 'steer'; mode?: 'agent' | 'plan' },
  ): Promise<ChatMessage> {
    const project = await this.requireProject(projectId);
    const content = message.trim();
    if (!content) throw new Error('message is required.');
    if (!project.cursor_agent_id) {
      throw new Error('Execute the subproject with its Initial Prompt before sending chat messages.');
    }
    await this.markProjectDoingOnAgentChat(project);
    return this.dispatchProject(projectId, content, 'chat', content, options);
  }

  generateTasks(projectId: string): Promise<ChatMessage> {
    return this.dispatchProject(projectId, generateTasksInstructionForProject(), 'generate_tasks');
  }

  async repairGenerateTasksJson(
    taskId: string,
    issues: import('../core/validate-generated-tasks').GeneratedTasksValidationIssue[],
  ): Promise<ChatMessage> {
    const task = await this.requireTaskById(taskId);
    const project = await this.requireProject(task.project_id);
    const agentId = task.cursor_agent_id || project.cursor_agent_id;
    if (!agentId) throw new Error('This project is not linked to a Cursor agent.');
    const text = buildGenerateTasksRepairUserMessage(issues);
    const output = task.output_type === 'code'
      ? await this.repo.getCodeOutput(taskId)
      : await this.repo.getResearchOutput(taskId);
    const base = agentSyncBaseBranch(project);
    const agentBranch = await this.taskWorkingBranch(task, project);
    const agents = await this.repo.listProjectAgents(task.project_id);
    const codeAgent = findProjectAgent(agents, resolveCodeAgentId(task, project));
    const launch = cursorLaunchFromLibrary(codeAgent, project, this.cursorApiKey());
    const runMode = resolveTaskCursorRunMode(task, project, launch.mode);
    const run = await this.dispatchTaskScopedCursorRun(task, project, text, {
      agentId,
      mode: runMode,
      apiKey: launch.apiKey,
      baseBranch: base,
      agentBranch,
    });
    return this.record({
      scope: 'task',
      project_id: task.project_id,
      task_id: taskId,
      role: 'user',
      content: text,
      run_id: run.id,
      intent: 'generate_tasks',
      cursor_agent_id: agentId,
      cursor_run_mode: runMode,
    });
  }

  async repairGenerateTasksJsonForProject(
    projectId: string,
    issues: import('../core/validate-generated-tasks').GeneratedTasksValidationIssue[],
  ): Promise<ChatMessage> {
    const project = await this.requireProject(projectId);
    if (!project.cursor_agent_id) throw new Error('This project is not linked to a Cursor agent.');
    const text = buildGenerateTasksRepairUserMessage(issues);
    return this.dispatchProject(projectId, text, 'generate_tasks');
  }

  async generateLayeredTaskTasks(taskId: string, layer: number, message: string): Promise<ChatMessage> {
    const task = await this.requireTaskById(taskId);
    const project = await this.requireProject(task.project_id);
    const agentId = task.cursor_agent_id || project.cursor_agent_id;
    if (!agentId) throw new Error('This project is not linked to a Cursor agent.');
    const text = message.trim();
    if (!text) throw new Error('message is required.');
    const output = task.output_type === 'code'
      ? await this.repo.getCodeOutput(taskId)
      : await this.repo.getResearchOutput(taskId);
    const base = agentSyncBaseBranch(project);
    const agentBranch = await this.taskWorkingBranch(task, project);
    if (!task.cursor_agent_id && agentId) {
      task.cursor_agent_id = agentId;
      if (!task.cursor_chat_link && project.cursor_chat_link) {
        task.cursor_chat_link = project.cursor_chat_link;
      }
    }
    const agents = await this.repo.listProjectAgents(task.project_id);
    const codeAgent = findProjectAgent(agents, resolveCodeAgentId(task, project));
    const launch = cursorLaunchFromLibrary(codeAgent, project, this.cursorApiKey());
    const runMode = resolveTaskCursorRunMode(task, project, launch.mode);
    const run = await this.dispatchTaskScopedCursorRun(task, project, text, {
      agentId,
      mode: runMode,
      apiKey: launch.apiKey,
      baseBranch: base,
      agentBranch,
    });
    this.markTaskDoingOnAgentChat(task);
    task.latest_run_id = run.id;
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    return this.record({
      scope: 'task',
      project_id: task.project_id,
      task_id: taskId,
      role: 'user',
      content: text,
      run_id: run.id,
      intent: 'generate_tasks',
      cursor_agent_id: agentId,
      cursor_run_mode: runMode,
    });
  }

  async generateTaskTasks(taskId: string): Promise<ChatMessage> {
    const task = await this.requireTaskById(taskId);
    const project = await this.requireProject(task.project_id);
    const agentId = task.cursor_agent_id || project.cursor_agent_id;
    if (!agentId) throw new Error('This project is not linked to a Cursor agent.');
    const text = buildGenerateTaskTasksUserMessage(task);
    const output = task.output_type === 'code'
      ? await this.repo.getCodeOutput(taskId)
      : await this.repo.getResearchOutput(taskId);
    const base = agentSyncBaseBranch(project);
    const agentBranch = await this.taskWorkingBranch(task, project);
    const agents = await this.repo.listProjectAgents(task.project_id);
    const codeAgent = findProjectAgent(agents, resolveCodeAgentId(task, project));
    const launch = cursorLaunchFromLibrary(codeAgent, project, this.cursorApiKey());
    const runMode = resolveTaskCursorRunMode(task, project, launch.mode);
    const run = await this.dispatchTaskScopedCursorRun(task, project, text, {
      agentId,
      mode: runMode,
      apiKey: launch.apiKey,
      baseBranch: base,
      agentBranch,
    });
    this.markTaskDoingOnAgentChat(task);
    task.latest_run_id = run.id;
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    return this.record({
      scope: 'task',
      project_id: task.project_id,
      task_id: taskId,
      role: 'user',
      content: text,
      run_id: run.id,
      intent: 'generate_tasks',
      cursor_agent_id: agentId,
      cursor_run_mode: runMode,
    });
  }

  async noteProject(projectId: string, message: string): Promise<ChatMessage> {
    const text = message.trim();
    if (!text) throw new Error('message is required.');
    const project = await this.requireProject(projectId);
    return this.record({
      scope: 'project',
      project_id: project.project_id,
      role: 'change',
      content: text,
      intent: 'chat',
    });
  }

  async noteTask(taskId: string, message: string): Promise<ChatMessage> {
    const text = message.trim();
    if (!text) throw new Error('message is required.');
    const task = await this.requireTaskById(taskId);
    return this.record({
      scope: 'task',
      project_id: task.project_id,
      task_id: task.task_id,
      role: 'change',
      content: text,
      intent: 'chat',
    });
  }

  async listTaskMessages(
    taskId: string,
    options?: { syncAgent?: boolean; reconcileStatus?: boolean },
  ): Promise<{
    messages: ChatMessage[];
    task: ProjectTask;
    artifacts: ChatArtifact[];
    latestAgentRun?: AgentRunTextSource;
    pendingCursorDialog?: GrillingQuestion[];
    cursorUsePlanMode?: boolean;
  }> {
    const task = await this.requireTaskById(taskId);
    const messagesBeforeSync = await this.repo.listTaskMessages(taskId);
    const needsLiveAgentSync = task.status === 'DOING'
      || task.status === 'REVIEW'
      || (Boolean(task.cursor_agent_id) && taskHasUnansweredCursorRun(messagesBeforeSync, task));
    if (options?.syncAgent !== false && needsLiveAgentSync) {
      if (task.cursor_agent_id) {
        await this.flushQueuedCursorRuns(task.cursor_agent_id);
        if (task.latest_run_id) {
          await this.importActiveRunTranscript(
            task.cursor_agent_id,
            task.latest_run_id,
            { scope: 'task', projectId: task.project_id, taskId },
          );
        }
        await this.importFinishedRuns(task.cursor_agent_id, { scope: 'task', projectId: task.project_id, taskId });
        await this.syncArtifacts(task.cursor_agent_id, { scope: 'task', projectId: task.project_id, taskId });
      }
      await this.importReferencedRuns({ scope: 'task', projectId: task.project_id, taskId });
    }
    let messages = await this.repo.listTaskMessages(taskId);
    let updated: ProjectTask = (await this.repo.getTask(taskId)) ?? task;
    if (options?.reconcileStatus !== false) {
      updated = await this.reconcileTaskStatusWithLatestAgentRun(updated, messages);
      messages = await this.repo.listTaskMessages(taskId);
    }
    const needsLatestRunFetch = needsLiveAgentSync
      || (Boolean(updated.cursor_agent_id) && taskHasUnansweredCursorRun(messages, updated));
    let latestAgentRun: AgentRunTextSource | undefined;
    if (needsLatestRunFetch && updated.cursor_agent_id && updated.latest_run_id) {
      try {
        const live = await this.cursor.getRun(updated.cursor_agent_id, updated.latest_run_id);
        const userForRun = messages.find((message) => (
          message.role === 'user' && message.run_id === updated.latest_run_id
        ));
        latestAgentRun = {
          status: normalizeAgentRunStatus(live.status),
          result: live.result,
          git: live.git,
          mode: live.mode ?? userForRun?.cursor_run_mode,
        };
      } catch {
        // Cursor temporarily unavailable; UI falls back to transcript-only heuristics.
      }
    }
    const project = await this.requireProject(updated.project_id);
    const agents = await this.repo.listProjectAgents(updated.project_id);
    const codeAgent = findProjectAgent(agents, resolveCodeAgentId(updated, project));
    const launch = cursorLaunchFromLibrary(codeAgent, project, this.cursorApiKey());
    let inferredPlan: boolean | undefined;
    if (updated.cursor_agent_id) {
      inferredPlan = await this.inferCursorUsePlanMode(updated.cursor_agent_id, launch.apiKey);
      if (inferredPlan !== undefined && updated.cursor_use_plan_mode === undefined) {
        updated.cursor_use_plan_mode = inferredPlan;
        updated.updated_at = this.now();
        await this.repo.saveTask(updated);
      }
    } else if (project.cursor_use_plan_mode !== undefined) {
      inferredPlan = project.cursor_use_plan_mode;
    }
    const cursorUsePlanMode = resolveCursorUsePlanModeForUi(updated.cursor_use_plan_mode, inferredPlan);
    if (
      updated.merge_recovery
      && (updated.merge_recovery.phase === 'syncing' || updated.merge_recovery.phase === 'merge_retry')
    ) {
      const recoveryRunId = updated.latest_run_id;
      await this.continueTaskMergeRecovery(taskId, recoveryRunId);
      const reloaded = await this.repo.getTask(taskId);
      if (reloaded) {
        updated = reloaded;
        messages = await this.repo.listTaskMessages(taskId);
      }
    }
    return {
      messages,
      task: updated,
      artifacts: await this.repo.listArtifacts('task', taskId),
      latestAgentRun,
      cursorUsePlanMode,
      pendingCursorDialog: this.cursorPendingDialog.get(this.cursorDialogKey('task', taskId)) ?? [],
    };
  }

  setTaskCursorPlanMode(taskId: string, usePlanMode: boolean): Promise<ProjectTask> {
    return this.requireTaskById(taskId).then((task) => (
      this.updateTask(task.project_id, taskId, { cursor_use_plan_mode: usePlanMode })
    ));
  }

  async convertTask(projectId: string, taskId: string, to: 'code' | 'subproject'): Promise<ProjectTask> {
    const task = await this.requireTask(projectId, taskId);
    if (task.output_type !== 'research') {
      throw new Error('Only research tasks can be converted from the mindmap.');
    }
    return this.updateTask(projectId, taskId, { output_type: to });
  }

  async executeChildren(projectId: string, parentTaskId: string): Promise<ProjectTask[]> {
    await this.requireTask(projectId, parentTaskId);
    const project = await this.startGraphOrchestration(projectId, {
      rootTaskId: parentTaskId,
      descendantsOnly: true,
    });
    const ids = [...new Set(
      (project.graph_orchestration?.transitions ?? [])
        .filter((row) => row.kind === 'dispatch' && row.to_task_id)
        .map((row) => row.to_task_id as string),
    )];
    if (ids.length === 0) return [];
    const tasks = await this.listTasks(projectId);
    return ids
      .map((taskId) => tasks.find((task) => task.task_id === taskId))
      .filter((task): task is ProjectTask => Boolean(task));
  }

  async startGraphOrchestration(
    projectId: string,
    options?: { rootTaskId?: string; descendantsOnly?: boolean },
  ): Promise<Project> {
    const rootTaskId = options?.rootTaskId;
    if (rootTaskId) await this.requireTask(projectId, rootTaskId);
    const project = await this.requireProject(projectId);
    const existing = project.graph_orchestration;
    if (isOrchestrationRunActive(existing)) {
      throw new Error('A task graph is already executing for this project.');
    }
    const run = newGraphOrchestrationRun(
      rootTaskId,
      this.newId(),
      this.now(),
      { descendantsOnly: options?.descendantsOnly },
    );
    project.graph_orchestration = run;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    this.orchTrace(projectId, {
      kind: 'event',
      fn: 'startGraphOrchestration',
      orchestration_run_id: run.run_id,
      detail: 'run started',
      meta: {
        root_task_id: rootTaskId,
        descendants_only: Boolean(options?.descendantsOnly),
      },
    });
    this.orchHandoff(projectId, 'startGraphOrchestration', 'advanceGraphOrchestration', undefined, {
      orchestration_run_id: run.run_id,
    });
    await this.advanceGraphOrchestration(projectId);
    this.orchTrace(projectId, {
      kind: 'exit',
      fn: 'startGraphOrchestration',
      orchestration_run_id: run.run_id,
    });
    return this.requireProject(projectId);
  }

  async stopGraphOrchestration(projectId: string): Promise<Project> {
    const { project, run } = await this.resolveOrchestrationRunForControl(projectId);
    let next = appendOrchestrationTransition(run, 'stop', {});
    next = { ...next, status: 'stopped', updated_at: this.now() };
    project.graph_orchestration = next;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    this.orchTrace(projectId, {
      kind: 'event',
      fn: 'stopGraphOrchestration',
      orchestration_run_id: next.run_id,
      detail: 'run stopped',
    });
    return project;
  }

  async pauseGraphOrchestration(projectId: string): Promise<Project> {
    const { project, run } = await this.resolveOrchestrationRunForControl(projectId);
    if (run.status !== 'running') throw new Error('Task graph orchestration is not running.');
    let next = appendOrchestrationTransition(run, 'pause_run', {});
    next = { ...next, status: 'paused', updated_at: this.now() };
    project.graph_orchestration = next;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    this.orchTrace(projectId, {
      kind: 'event',
      fn: 'pauseGraphOrchestration',
      orchestration_run_id: next.run_id,
    });
    return project;
  }

  async resumeGraphOrchestration(projectId: string): Promise<Project> {
    const project = await this.requireProject(projectId);
    const run = project.graph_orchestration;
    if (run?.status !== 'paused') throw new Error('Task graph orchestration is not paused.');
    let next = appendOrchestrationTransition(run, 'resume_run', {});
    next = { ...next, status: 'running', updated_at: this.now() };
    project.graph_orchestration = next;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    this.orchTrace(projectId, {
      kind: 'event',
      fn: 'resumeGraphOrchestration',
      orchestration_run_id: next.run_id,
    });
    this.orchHandoff(projectId, 'resumeGraphOrchestration', 'advanceGraphOrchestration', undefined, {
      orchestration_run_id: next.run_id,
    });
    await this.advanceGraphOrchestration(projectId);
    return this.requireProject(projectId);
  }

  async pauseOrchestrationTask(projectId: string, taskId: string): Promise<Project> {
    await this.requireTask(projectId, taskId);
    const { project, run } = await this.resolveOrchestrationRunForControl(projectId);
    const paused = new Set(run.paused_task_ids);
    paused.add(taskId);
    let next: typeof run = {
      ...run,
      paused_task_ids: [...paused],
      updated_at: this.now(),
    };
    next = appendOrchestrationTransition(next, 'pause_task', { to_task_id: taskId });
    project.graph_orchestration = next;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    return project;
  }

  async resumeOrchestrationTask(projectId: string, taskId: string): Promise<Project> {
    await this.requireTask(projectId, taskId);
    const { project, run } = await this.resolveOrchestrationRunForControl(projectId);
    let next: typeof run = {
      ...run,
      paused_task_ids: run.paused_task_ids.filter((id) => id !== taskId),
      updated_at: this.now(),
    };
    next = appendOrchestrationTransition(next, 'resume_task', { to_task_id: taskId });
    project.graph_orchestration = next;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    if (next.status === 'running') await this.advanceGraphOrchestration(projectId);
    return this.requireProject(projectId);
  }

  /** Approve an upstream cross-graph prerequisite so dispatch can proceed without that task DONE. */
  async approveOrchestrationCrossGraphPrerequisite(
    projectId: string,
    fromTaskId: string,
  ): Promise<Project> {
    await this.requireTask(projectId, fromTaskId);
    const { project, run } = await this.resolveOrchestrationRunForControl(projectId);
    const approved = new Set(run.approved_external_prereq_ids ?? []);
    approved.add(fromTaskId);
    let next: typeof run = {
      ...run,
      approved_external_prereq_ids: [...approved],
      updated_at: this.now(),
    };
    next = appendOrchestrationTransition(next, 'recover', {
      from_task_id: fromTaskId,
      detail: `approved cross-graph prerequisite ${fromTaskId}`,
    });
    project.graph_orchestration = next;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    if (next.status === 'running') await this.advanceGraphOrchestration(projectId);
    return this.requireProject(projectId);
  }

  private async resolveOrchestrationRunForControl(
    projectId: string,
  ): Promise<{ project: Project; run: GraphOrchestrationRunState }> {
    let project = await this.requireProject(projectId);
    let run = project.graph_orchestration;
    if (!run) throw new Error('No task graph is executing.');
    const tasks = await this.listTasks(projectId);
    if (!orchestrationRunAcceptsControl(run, tasks)) {
      throw new Error('No task graph is executing.');
    }
    const healed = healOrchestrationRunForControl(run, tasks);
    if (healed.status !== run.status) {
      project = { ...project, graph_orchestration: { ...healed, updated_at: this.now() } };
      project.updated_at = this.now();
      await this.repo.saveProject(project);
      run = project.graph_orchestration!;
    } else {
      run = healed;
    }
    return { project, run };
  }

  async reconcileGraphOrchestration(projectId: string): Promise<Project> {
    const project = await this.requireProject(projectId);
    const run = project.graph_orchestration;
    if (!isOrchestrationRunActive(run)) return project;
    this.orchTrace(projectId, {
      kind: 'enter',
      fn: 'reconcileGraphOrchestration',
      orchestration_run_id: run!.run_id,
    });
    const tasks = await this.listTasks(projectId);
    let next = reconcileRunningTasks(tasks, run!);
    next = appendOrchestrationTransition(next, 'recover', {
      detail: next.active_task_ids.length
        ? `in flight: ${next.active_task_ids.join(', ')}`
        : 'no in-flight agents',
    });
    project.graph_orchestration = next;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    this.orchTrace(projectId, {
      kind: 'event',
      fn: 'reconcileGraphOrchestration',
      orchestration_run_id: next.run_id,
      detail: next.active_task_ids.length
        ? `in flight: ${next.active_task_ids.join(', ')}`
        : 'no in-flight agents',
      meta: { active_task_ids: next.active_task_ids },
    });
    if (next.status === 'running' && next.gap_audit?.pending_structural?.status !== 'pending') {
      await this.nudgeActiveOrchestrationTasks(projectId, next.active_task_ids);
      this.orchHandoff(projectId, 'reconcileGraphOrchestration', 'advanceGraphOrchestration', undefined, {
        orchestration_run_id: next.run_id,
      });
      await this.advanceGraphOrchestration(projectId);
    }
    this.orchTrace(projectId, {
      kind: 'exit',
      fn: 'reconcileGraphOrchestration',
      orchestration_run_id: next.run_id,
    });
    return this.requireProject(projectId);
  }

  /**
   * User-initiated recovery: sync agent state, clear stuck merge, retry auto-approve / merge,
   * then record completions and advance the graph.
   */
  async forceAdvanceOrchestrationTask(projectId: string, taskId?: string): Promise<Project> {
    const { project, run } = await this.resolveOrchestrationRunForControl(projectId);
    const ids = taskId ? [taskId] : [...run.active_task_ids];
    if (ids.length === 0) {
      throw new Error('No in-flight orchestration tasks to advance.');
    }
    this.orchTrace(projectId, {
      kind: 'enter',
      fn: 'forceAdvanceOrchestrationTask',
      orchestration_run_id: run.run_id,
      detail: taskId ? `task ${taskId}` : `active: ${ids.join(', ')}`,
    });
    for (const id of ids) {
      if (!orchestrationScopeForRun(run, await this.listTasks(projectId)).has(id)) {
        throw new Error('Task is outside the active orchestration run.');
      }
      await this.unstickOrchestrationTask(projectId, id, {
        userInitiated: true,
        strict: Boolean(taskId),
      });
    }
    await this.autoDispatchReadyTasks(projectId);
    this.orchTrace(projectId, {
      kind: 'exit',
      fn: 'forceAdvanceOrchestrationTask',
      orchestration_run_id: run.run_id,
    });
    return this.requireProject(projectId);
  }

  private async nudgeActiveOrchestrationTasks(projectId: string, activeTaskIds: string[]): Promise<void> {
    for (const taskId of activeTaskIds) {
      try {
        await this.unstickOrchestrationTask(projectId, taskId, { userInitiated: false });
      } catch (error) {
        this.orchTrace(projectId, {
          kind: 'error',
          fn: 'nudgeActiveOrchestrationTasks',
          task_id: taskId,
          detail: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  private async unstickOrchestrationTask(
    projectId: string,
    taskId: string,
    options?: { userInitiated?: boolean; strict?: boolean },
  ): Promise<void> {
    const project = await this.requireProject(projectId);
    if (project.graph_orchestration?.status !== 'running') return;
    const mergeWait = await this.repo.getTask(taskId);
    if (
      mergeWait?.pending_action === 'merge'
      && mergeWait.merge_recovery
      && (mergeWait.merge_recovery.phase === 'syncing' || mergeWait.merge_recovery.phase === 'merge_retry')
    ) {
      await this.continueTaskMergeRecovery(taskId, mergeWait.latest_run_id);
    } else {
      await this.restoreTaskReviewAfterMergeFailure(taskId);
    }
    const bundle = await this.listTaskMessages(taskId);
    let task = bundle.task;
    if (task.status === 'DONE') return;

    const assistant = orchestrationAutoApproveAssistant(
      bundle.messages,
      taskId,
      task.latest_run_id,
    ) ?? bundle.messages.find(
      (message) => message.scope === 'task'
        && message.task_id === taskId
        && message.role === 'assistant'
        && message.run_id === task.latest_run_id,
    );

    let runSource: AgentRunTextSource | undefined;
    let cursorRun: CursorRun | undefined;
    if (task.cursor_agent_id && task.latest_run_id) {
      try {
        cursorRun = await this.cursor.getRun(task.cursor_agent_id, task.latest_run_id);
        runSource = { ...cursorRun, status: normalizeAgentRunStatus(cursorRun.status) };
      } catch {
        // Cursor unavailable.
      }
    }

    if (
      task.status === 'DOING'
      && cursorRun
      && normalizeAgentRunStatus(cursorRun.status) === 'FINISHED'
      && assistant
      && agentTurnMayCompleteWorkflow(assistant.content, runSource)
    ) {
      await this.applyTaskRun(taskId, cursorRun);
      task = await this.requireTaskById(taskId);
    }

    if (assistant && task.status === 'REVIEW') {
      await this.tryOrchestrationAutoApproveFromReview(task, assistant.content, runSource);
      task = await this.requireTaskById(taskId);
    } else if (
      options?.userInitiated
      && task.status === 'REVIEW'
      && (task.output_type === 'code' || task.output_type === 'research')
    ) {
      try {
        await this.executeApproveMerge(taskId);
        task = await this.requireTaskById(taskId);
      } catch (error) {
        this.orchTrace(projectId, {
          kind: 'error',
          fn: 'unstickOrchestrationTask',
          task_id: taskId,
          orchestration_run_id: project.graph_orchestration?.run_id,
          detail: error instanceof Error ? error.message : String(error),
        });
        if (options.userInitiated) throw error;
      }
    }

    if (task.status !== 'DONE' && options?.userInitiated && options?.strict) {
      throw new Error(
        'Task is still not done after force advance. Check orchestration trace, GitHub branches, and Source branch settings.',
      );
    }

    if (task.status !== 'DONE') {
      this.orchTrace(projectId, {
        kind: 'event',
        fn: 'unstickOrchestrationTask',
        task_id: taskId,
        orchestration_run_id: project.graph_orchestration?.run_id,
        detail: `still ${task.status}${task.pending_action ? ` (pending ${task.pending_action})` : ''}`,
      });
    } else {
      this.orchTrace(projectId, {
        kind: 'event',
        fn: 'unstickOrchestrationTask',
        task_id: taskId,
        orchestration_run_id: project.graph_orchestration?.run_id,
        detail: 'task DONE',
      });
    }
  }

  async executeTask(taskId: string): Promise<ChatMessage> {
    const task = await this.requireTaskById(taskId);
    const projectEarly = await this.requireProject(task.project_id);
    const orchRunId = projectEarly.graph_orchestration?.run_id;
    const orchActive = projectEarly.graph_orchestration?.status === 'running';
    if (orchActive) {
      this.orchTrace(task.project_id, {
        kind: 'enter',
        fn: 'executeTask',
        task_id: taskId,
        orchestration_run_id: orchRunId,
        meta: {
          task: summarizeTaskForOrchestrationTrace(task),
          prompt_preview: truncateTraceText(effectiveTaskExecutePrompt(task) || taskInitialPrompt(task) || ''),
        },
      });
    }
    try {
      if (task.status === 'ABANDONED') {
        throw new Error('An abandoned task cannot be executed.');
      }
      if (task.output_type === 'subproject') {
        throw new Error('Open the subproject and use Execute there.');
      }
      if (task.output_type === 'execute') {
        return await this.runExecuteTask(task);
      }
      if (task.output_type === 'add_workflow') {
        const initial = taskInitialPrompt(task);
        if (!initial) throw new Error('Initial prompt is required.');
        return await this.launchWithFirstMessage(task, initial);
      }
      if (!isDispatchableNodeKind(task.node_kind)) {
        throw new Error('Decision and fog nodes are completed in Battleplan, not dispatched to agents.');
      }
      await this.ensureTaskBrief(task);
      const project = await this.requireProject(task.project_id);
      if (task.cursor_agent_id) {
        if (project.graph_orchestration?.status !== 'running') {
          throw new Error('This task already has a Cursor agent.');
        }
        this.orchHandoff(task.project_id, 'executeTask', 'reExecuteOrchestrationTask', undefined, {
          task_id: taskId,
          orchestration_run_id: project.graph_orchestration?.run_id,
        });
        return await this.reExecuteOrchestrationTask(task, project);
      }
      const initial = effectiveTaskExecutePrompt(task);
      if (!initial) throw new Error('Initial prompt is required.');
      await this.assertDependenciesDone(task);
      const projectTasks = await this.listTasks(task.project_id);
      const graphEdges = graphEdgesForRun(project, projectTasks);
      const upstreamIds = collectUpstreamTaskIds(task, projectTasks, graphEdges, {
        excludeCycle: orchActive,
      });
      if (upstreamIds.length) {
        await this.repo.stageUpstreamInputsForTask(
          task.project_id,
          task.task_id,
          upstreamIds.map((upstreamId) => {
            const upstream = projectTasks.find((item) => item.task_id === upstreamId)!;
            return {
              task_id: upstream.task_id,
              title: upstream.title,
              repo_path: upstream.repo_path,
            };
          }),
        );
        if (orchActive) {
          this.orchTrace(task.project_id, {
            kind: 'event',
            fn: 'executeTask',
            task_id: taskId,
            orchestration_run_id: orchRunId,
            detail: 'staged upstream inputs',
            meta: { upstream_ids: upstreamIds },
          });
        }
      }
      await this.seedAgentLibraryForProject(task.project_id);
      const agents = await this.repo.listProjectAgents(task.project_id);
      const researchAgent = findProjectAgent(agents, resolveResearchAgentId(task, project));
      if (task.output_type === 'research' && usesResearchChatAdapter(researchAgent)) {
        this.orchHandoff(task.project_id, 'executeTask', 'launchResearchLibraryFirstMessage', undefined, {
          task_id: taskId,
          orchestration_run_id: orchRunId,
        });
        return await this.launchResearchLibraryFirstMessage(task, project, researchAgent!, initial);
      }
      this.orchHandoff(task.project_id, 'executeTask', 'launchWithFirstMessage', undefined, {
        task_id: taskId,
        orchestration_run_id: orchRunId,
      });
      return await this.launchWithFirstMessage(task, initial);
    } catch (error) {
      if (orchActive) {
        this.orchTrace(task.project_id, {
          kind: 'error',
          fn: 'executeTask',
          task_id: taskId,
          orchestration_run_id: orchRunId,
          detail: error instanceof Error ? error.message : String(error),
        });
      }
      throw error;
    } finally {
      if (orchActive) {
        const fresh = await this.repo.getTask(taskId);
        this.orchTrace(task.project_id, {
          kind: 'exit',
          fn: 'executeTask',
          task_id: taskId,
          orchestration_run_id: orchRunId,
          meta: fresh ? { task: summarizeTaskForOrchestrationTrace(fresh) } : undefined,
        });
      }
    }
  }

  private async reExecuteOrchestrationTask(task: ProjectTask, project: Project): Promise<ChatMessage> {
    if (!task.cursor_agent_id) throw new Error('This task has no Cursor agent to re-execute.');
    await this.assertDependenciesDone(task);
    const projectTasks = await this.listTasks(task.project_id);
    const graphEdges = graphEdgesForRun(project, projectTasks);
    const orchestrationRunning = project.graph_orchestration?.status === 'running';
    const upstreamIds = collectUpstreamTaskIds(task, projectTasks, graphEdges, {
      excludeCycle: orchestrationRunning,
    });
    if (upstreamIds.length) {
      await this.repo.stageUpstreamInputsForTask(
        task.project_id,
        task.task_id,
        upstreamIds.map((upstreamId) => {
          const upstream = projectTasks.find((item) => item.task_id === upstreamId)!;
          return {
            task_id: upstream.task_id,
            title: upstream.title,
            repo_path: upstream.repo_path,
          };
        }),
      );
    }
    await this.seedAgentLibraryForProject(task.project_id);
    const agents = await this.repo.listProjectAgents(task.project_id);
    const codeAgent = findProjectAgent(agents, resolveCodeAgentId(task, project));
    const launch = cursorLaunchFromLibrary(codeAgent, project, this.cursorApiKey());
    const output = task.output_type === 'code'
      ? await this.repo.getCodeOutput(task.task_id)
      : await this.repo.getResearchOutput(task.task_id);
    const base = launch.startingRef?.trim() || agentSyncBaseBranch(project);
    const agentBranch = await this.taskWorkingBranch(task, project);
    const tasks = projectTasks;
    const inputDocs = buildInputDocumentsSection(task, tasks, graphEdges);
    const upstream = this.upstreamHandoffMarkdown(task, tasks);
    let body = buildOrchestrationReExecuteMessage({
      inputDocuments: inputDocs,
      upstreamHandoff: upstream,
      crossGraphRationale: task.cross_graph_edit_rationale,
      objectivesReminder: taskInitialPrompt(task) || undefined,
    });
    if (task.output_type === 'code') {
      body = joinDarSections([body, codeTaskAgentCompletionPolicy()]);
    }
    this.markTaskDoingOnAgentChat(task);
    await this.repo.saveTask(task);
    const orchRunId = project.graph_orchestration?.run_id;
    const run = await this.dispatchTaskScopedCursorRun(task, project, body, {
      agentId: task.cursor_agent_id!,
      mode: 'agent',
      baseBranch: base,
      agentBranch,
      orchTrace: {
        projectId: task.project_id,
        taskId: task.task_id,
        orchestrationRunId: orchRunId,
        label: 'reExecuteOrchestrationTask',
      },
    });
    task.latest_run_id = run.id;
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    return this.record({
      scope: 'task',
      project_id: task.project_id,
      task_id: task.task_id,
      role: 'user',
      content: body,
      run_id: run.id,
      intent: 'feedback',
    });
  }

  async listDecisionLedgerEntries(projectId: string) {
    return readDecisionLedgerEntries(this.repo, projectId);
  }

  async recordDecisionEntries(
    projectId: string,
    entries: import('../core/decision-ledger').DecisionLedgerEntry[],
  ): Promise<void> {
    const project = await this.requireProject(projectId);
    await this.appendProjectDecisionEntries(project, entries);
  }

  async completeOrchestrationGapAuditReply(projectId: string, replyText: string): Promise<void> {
    const project = await this.requireProject(projectId);
    const inFlight = project.graph_orchestration?.gap_audit?.in_flight;
    if (!inFlight) throw new Error('No orchestration gap audit is in flight.');
    await this.onOrchestrationGapAuditReply(
      projectId,
      inFlight.audit_id,
      replyText,
      inFlight.trigger_task_ids,
    );
  }

  async recordDecisionConflictsFromAssistant(
    projectId: string,
    taskId: string,
    content: string,
    sourceMessageId?: string,
  ): Promise<void> {
    const report = tryParseBattleplanRuleConflictFromAssistant(content);
    if (!report) return;
    const project = await this.requireProject(projectId);
    const item = queueItemsFromRuleConflictReport(report, {
      conflict_id: this.newId(),
      source_task_id: taskId,
      source_message_id: sourceMessageId,
      at: this.now(),
    });
    const pending = [...(project.decision_conflicts_pending ?? []), item].slice(-50);
    project.decision_conflicts_pending = pending;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
  }

  async resolveDecisionConflict(
    projectId: string,
    conflictId: string,
    status: 'resolved' | 'dismissed',
  ): Promise<void> {
    const project = await this.requireProject(projectId);
    const pending = project.decision_conflicts_pending ?? [];
    project.decision_conflicts_pending = pending.map((item) =>
      item.conflict_id === conflictId ? { ...item, status } : item,
    );
    project.updated_at = this.now();
    await this.repo.saveProject(project);
  }

  async mergeDecisionConflictReviewBranch(projectId: string, conflictId: string): Promise<string | undefined> {
    const project = await this.requireProject(projectId);
    const row = project.decision_conflicts_pending?.find((item) => item.conflict_id === conflictId);
    if (!row || row.status !== 'pending') throw new Error('Conflict row not found.');
    const synthetic: PlanningReviewQueueItem = {
      review_id: row.conflict_id,
      review_branch: row.review_branch,
      kind: inferReviewBranchKind(row.review_branch),
      source_task_id: row.source_task_id,
      source_message_id: row.source_message_id,
      working_branch: workingBranchAtQueueTime(project),
      created_at: row.created_at,
      status: 'pending',
    };
    const result = await mergePlanningReviewBranch(project, synthetic);
    if (result.stale) {
      project.decision_conflicts_pending = (project.decision_conflicts_pending ?? []).map((item) => (
        item.conflict_id === conflictId ? { ...item, status: 'dismissed' as const } : item
      ));
      project.updated_at = this.now();
      await this.repo.saveProject(project);
      throw new Error('Review branch is stale — ask the agent to re-propose on a fresh sub-branch.');
    }
    if (result.conflict) {
      throw new Error('Merge conflict while approving review branch. Resolve on GitHub or reject and re-propose.');
    }
    project.decision_conflicts_pending = (project.decision_conflicts_pending ?? []).map((item) => (
      item.conflict_id === conflictId ? { ...item, status: 'resolved' as const } : item
    ));
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    return result.steer_message;
  }

  async rejectDecisionConflictReviewBranch(projectId: string, conflictId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    const row = project.decision_conflicts_pending?.find((item) => item.conflict_id === conflictId);
    if (!row) return;
    if (row.review_branch.trim()) {
      try {
        await deletePlanningReviewBranch(project, row.review_branch);
      } catch {
        // Branch may already be gone.
      }
    }
    project.decision_conflicts_pending = (project.decision_conflicts_pending ?? []).map((item) => (
      item.conflict_id === conflictId ? { ...item, status: 'dismissed' as const } : item
    ));
    project.updated_at = this.now();
    await this.repo.saveProject(project);
  }

  private async recordAssistantIngestSideEffects(
    projectId: string,
    taskId: string,
    content: string,
    messageId?: string,
  ): Promise<void> {
    const project = await this.requireProject(projectId);
  const working = workingBranchAtQueueTime(project);
    let token: string | undefined;
    try {
      token = requireProjectGithubPat(project);
    } catch {
      token = undefined;
    }
    const slug = token ? repoSlugFromProject(project) : null;
    const lifecycle = parsePlanningLifecycleTokens(content);
    if (lifecycle.review_required && lifecycle.review_branches.length) {
      const existing = project.planning_reviews_pending ?? [];
      const at = this.now();
      let next = existing;
      for (const branch of lifecycle.review_branches) {
        let base_sha: string | undefined;
        if (token && slug) {
          base_sha = (await fetchBranchHeadSha(slug.owner, slug.repo, working, token)) ?? undefined;
        }
        const item: PlanningReviewQueueItem = {
          review_id: this.newId(),
          review_branch: branch,
          kind: inferReviewBranchKind(branch),
          summary: content.split(/\r?\n/).find((line) => line.startsWith('SUMMARY:'))?.slice('SUMMARY:'.length).trim(),
          source_task_id: taskId,
          source_message_id: messageId,
          working_branch: working,
          base_sha_at_propose: base_sha,
          created_at: at,
          status: 'pending',
        };
        next = prunePlanningReviewsForNewItem(next, item);
      }
      project.planning_reviews_pending = next;
      project.impact_analysis_attention = {
        status: 'cleared',
        summary: 'E-review branch proposed',
        at,
        source_task_id: taskId,
      };
    }
    const confirm = tryParseBattleplanDecisionConfirmRequestFromAssistant(content);
    if (confirm) {
      const item = queueItemFromConfirmRequest(confirm, {
        confirm_id: this.newId(),
        source_task_id: taskId,
        source_message_id: messageId,
        at: this.now(),
      });
      project.decision_confirms_pending = [...(project.decision_confirms_pending ?? []), item].slice(-50);
    }
    const report = tryParseBattleplanRuleConflictFromAssistant(content);
    if (report) {
      const item = queueItemsFromRuleConflictReport(report, {
        conflict_id: this.newId(),
        source_task_id: taskId,
        source_message_id: messageId,
        at: this.now(),
      });
      project.decision_conflicts_pending = [...(project.decision_conflicts_pending ?? []), item].slice(-50);
    }
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    this.touchWorkspace(projectId, ['project', 'needs_attention', 'ledger']);
  }

  async mergePlanningReview(projectId: string, reviewId: string): Promise<string | undefined> {
    const project = await this.requireProject(projectId);
    const row = project.planning_reviews_pending?.find((item) => item.review_id === reviewId);
    if (!row || row.status !== 'pending') throw new Error('Review row not found.');
    const result = await mergePlanningReviewBranch(project, row);
    if (result.stale) {
      project.planning_reviews_pending = (project.planning_reviews_pending ?? []).map((item) => (
        item.review_id === reviewId ? { ...item, status: 'stale' as const } : item
      ));
      project.updated_at = this.now();
      await this.repo.saveProject(project);
      throw new Error('Review branch is stale — re-propose on a fresh sub-branch.');
    }
    if (result.conflict) {
      throw new Error('Merge conflict (U1). Reject and ask the agent to re-propose.');
    }
    project.planning_reviews_pending = (project.planning_reviews_pending ?? []).map((item) => (
      item.review_id === reviewId ? { ...item, status: 'merged' as const } : item
    ));
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    return result.steer_message;
  }

  async comparePlanningReviewDiff(projectId: string, reviewBranch: string) {
    const project = await this.requireProject(projectId);
    return compareReviewBranchDiffSummary(project, reviewBranch);
  }

  async rejectPlanningReview(projectId: string, reviewId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    const row = project.planning_reviews_pending?.find((item) => item.review_id === reviewId);
    if (!row) return;
    if (row.review_branch.trim()) {
      try {
        await deletePlanningReviewBranch(project, row.review_branch);
      } catch {
        // ignore missing branch
      }
    }
    project.planning_reviews_pending = (project.planning_reviews_pending ?? []).map((item) => (
      item.review_id === reviewId ? { ...item, status: 'rejected' as const } : item
    ));
    project.updated_at = this.now();
    await this.repo.saveProject(project);
  }

  async dispatchDevelopCiMergeFix(projectId: string): Promise<ChatMessage> {
    const project = await this.requireProject(projectId);
    const ci = project.develop_ci_attention;
    if (ci?.status !== 'red') {
      throw new Error('Develop CI is not red — nothing to merge-fix.');
    }
    const develop = sourceBranch(project);
    const lines = [
      'Battleplan: develop CI is red. Merge the latest green `cursor/ci-fix-*` branch into the project Source branch.',
      `Target branch: \`${develop}\`. Resolve conflicts, push, and confirm when develop CI is green.`,
    ];
    if (ci.workflow_run_url) lines.push(`Failing workflow run: ${ci.workflow_run_url}`);
    return this.sendProjectMessage(projectId, lines.join('\n'), { delivery: 'steer', mode: 'agent' });
  }

  async refreshDevelopCiAttention(projectId: string): Promise<DevelopCiAttentionState> {
    const project = await this.requireProject(projectId);
    const token = requireProjectGithubPat(project);
    const state = await fetchDevelopCiAttention(project, token);
    project.develop_ci_attention = state;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    this.touchWorkspace(projectId, ['project', 'needs_attention']);
    return state;
  }

  async clearImpactAnalysisAttention(projectId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    project.impact_analysis_attention = {
      status: 'cleared',
      summary: 'Dismissed from Needs attention',
      at: this.now(),
    };
    project.updated_at = this.now();
    await this.repo.saveProject(project);
  }

  async updateDecisionLedgerEntry(
    projectId: string,
    decisionId: string,
    patch: Partial<Pick<DecisionLedgerEntry, 'chosen_option' | 'rationale' | 'question' | 'tags'>>,
  ): Promise<void> {
    const project = await this.requireProject(projectId);
    await persistDecisionLedgerEntries(this.repo, project, (entries) => entries.map((entry) => (
      entry.decision_id === decisionId ? { ...entry, ...patch, decided_at: this.now() } : entry
    )), () => this.now());
    this.touchWorkspace(projectId, ['ledger']);
  }

  async revokeDecisionLedgerEntry(projectId: string, decisionId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    await persistDecisionLedgerEntries(this.repo, project, (entries) => revokeDecision(entries, decisionId, this.now()), () => this.now());
    this.touchWorkspace(projectId, ['ledger']);
  }

  async supersedeDecisionLedgerEntry(
    projectId: string,
    targetDecisionId: string,
    replacement: DecisionLedgerEntry,
  ): Promise<void> {
    const project = await this.requireProject(projectId);
    await persistDecisionLedgerEntries(
      this.repo,
      project,
      (entries) => supersedeDecisionWithEntry(entries, targetDecisionId, replacement),
      () => this.now(),
    );
    this.touchWorkspace(projectId, ['ledger']);
  }

  async confirmPendingDecision(projectId: string, confirmId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    const row = project.decision_confirms_pending?.find((item) => item.confirm_id === confirmId);
    if (!row || row.status !== 'pending') throw new Error('Confirm request not found.');
    const task = await this.repo.getTask(row.source_task_id);
    if (!task) throw new Error('Source task missing.');
    const req = row.request;
    const entry: DecisionLedgerEntry = {
      decision_id: `dec-${this.newId()}`,
      question: req.rule,
      chosen_option: req.rule,
      decided_by: 'human',
      decided_at: this.now(),
      source_task_id: task.task_id,
      source_message_id: row.source_message_id,
      scope: { kind: 'project' },
      status: 'active',
      tags: [
        `rule_type:${req.rule_type}`,
        ...(req.effective_from ? [`effective_from:${req.effective_from}`] : []),
        ...(req.effective_until ? [`effective_until:${req.effective_until}`] : []),
      ],
    };
    await this.appendProjectDecisionEntries(project, [entry]);
    project.decision_confirms_pending = (project.decision_confirms_pending ?? []).map((item) => (
      item.confirm_id === confirmId ? { ...item, status: 'confirmed' as const } : item
    ));
    project.updated_at = this.now();
    await this.repo.saveProject(project);
  }

  async rejectPendingDecision(projectId: string, confirmId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    project.decision_confirms_pending = (project.decision_confirms_pending ?? []).map((item) => (
      item.confirm_id === confirmId ? { ...item, status: 'rejected' as const } : item
    ));
    project.updated_at = this.now();
    await this.repo.saveProject(project);
  }

  async readProjectScoringConfig(projectId: string): Promise<import('../core/scoring-config').ScoringConfigDocument> {
    const { defaultScoringConfig, parseScoringConfigJson, scoringConfigGitPath } = await import('../core/scoring-config');
    const raw = await this.repo.readGitMirrorFile(projectId, scoringConfigGitPath(projectId));
    if (!raw?.trim()) return defaultScoringConfig();
    return parseScoringConfigJson(raw);
  }

  async saveProjectScoringConfig(
    projectId: string,
    config: import('../core/scoring-config').ScoringConfigDocument,
  ): Promise<void> {
    const {
      validateScoringConfig,
      serializeScoringConfig,
      scoringConfigGitPath,
    } = await import('../core/scoring-config');
    const errors = validateScoringConfig(config);
    if (errors.length) {
      throw new Error(errors.map((row) => `${row.field}: ${row.message}`).join('; '));
    }
    const project = await this.requireProject(projectId);
    const utf8 = serializeScoringConfig(config);
    await this.repo.writeGitMirrorFile(projectId, scoringConfigGitPath(projectId), utf8);
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    const branch = resolveProjectSourceBranch(project);
    if (project.github_pat?.trim() && project.repo_url?.trim()) {
      const { pushPlanningFilesToBranch } = await import('../core/planning-git-push');
      await pushPlanningFilesToBranch(
        project,
        branch,
        { scoringConfigUtf8: utf8 },
        'battleplan(scoring_config)',
        ['Battleplan-Scope: P1'],
      );
    }
    await this.steerBranchRefreshForProject(project);
  }

  private async steerBranchRefreshForProject(project: Project): Promise<void> {
    const { branchRefreshSteerMessage } = await import('../core/planning-option-e');
    const message = branchRefreshSteerMessage();
    const tasks = await this.repo.listTasks(project.project_id);
    const active = tasks.filter(
      (row) => (row.status === 'DOING' || row.status === 'REVIEW') && row.cursor_agent_id?.trim(),
    );
    for (const task of active) {
      const agentId = task.cursor_agent_id!.trim();
      try {
        const agents = await this.repo.listProjectAgents(project.project_id);
        const codeAgent = findProjectAgent(agents, resolveCodeAgentId(task, project));
        const launch = cursorLaunchFromLibrary(codeAgent, project, this.cursorApiKey());
        const base = launch.startingRef?.trim() || agentSyncBaseBranch(project);
        const agentBranch = await this.taskWorkingBranch(task, project);
        const hasActiveRun = await this.cursorAgentHasActiveRun(agentId);
        await this.dispatchTaskScopedCursorRun(task, project, message, {
          agentId,
          mode: 'agent',
          delivery: hasActiveRun ? 'steer' : undefined,
          apiKey: launch.apiKey,
          baseBranch: base,
          agentBranch,
        });
      } catch {
        // Best-effort refresh steer for active agents.
      }
    }
  }

  private async afterTaskReachedDone(projectId: string, taskId: string): Promise<void> {
    const task = await this.repo.getTask(taskId);
    if (!task || task.decision_fallback_scanned_at) return;
    await this.promoteTaskLocalDecisionsToLedger(projectId, taskId);
    task.decision_fallback_scanned_at = this.now();
    task.updated_at = this.now();
    await this.repo.saveTask(task);
  }

  /**
   * Work accepted (merge or NO_HUMAN_REVIEW on Source): enter ANALYZE, run per-task gap audit, then DONE.
   * Decision fallback scan runs on ANALYZE entry (not on final DONE).
   */
  private async transitionTaskToAnalyzePhase(
    task: ProjectTask,
    trigger: 'approve_merge' | 'enter_analyze',
  ): Promise<void> {
    if (task.status === 'ANALYZE' || task.status === 'DONE') return;
    const transitionTrigger: TaskTransitionTrigger = trigger === 'approve_merge' ? 'approve_merge' : 'enter_analyze';
    applyTaskStatusTransition(task, 'ANALYZE', transitionTrigger);
    task.analyze_state = {
      started_at: this.now(),
      phase: 'starting',
      trigger: trigger === 'approve_merge' ? 'approve_merge' : 'no_human_review',
    };
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    await this.afterTaskReachedDone(task.project_id, task.task_id);
    await this.beginTaskAnalyzeGapAudit(task.project_id, task.task_id);
    void this.autoDispatchReadyTasks(task.project_id);
  }

  private async completeTaskAnalyzeToDone(projectId: string, taskId: string): Promise<void> {
    const task = await this.requireTaskById(taskId);
    if (task.status !== 'ANALYZE') return;
    if (task.analyze_state) {
      task.analyze_state = { ...task.analyze_state, phase: 'completing' };
    }
    applyTaskStatusTransition(task, 'DONE', 'analyze_complete');
    task.analyze_state = undefined;
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    void this.autoDispatchReadyTasks(projectId);
  }

  private async tryFinishTaskAnalyzePhase(projectId: string, taskId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    const gap = project.graph_orchestration?.gap_audit;
    const structural = gap?.pending_structural;
    if (structural?.status === 'pending') {
      const task = await this.requireTaskById(taskId);
      if (task.status !== 'ANALYZE') return;
      task.analyze_state = {
        started_at: task.analyze_state?.started_at ?? this.now(),
        phase: 'awaiting_structural',
        audit_id: structural.audit_id,
        trigger: task.analyze_state?.trigger,
      };
      task.updated_at = this.now();
      await this.repo.saveTask(task);
      return;
    }
    await this.completeTaskAnalyzeToDone(projectId, taskId);
  }

  private async finalizeAnalyzePhaseForTriggerTasks(
    projectId: string,
    triggerTaskIds: string[],
  ): Promise<void> {
    for (const taskId of triggerTaskIds) {
      const task = await this.repo.getTask(taskId);
      if (task?.status === 'ANALYZE') {
        await this.tryFinishTaskAnalyzePhase(projectId, taskId);
      }
    }
  }

  private async completeAnalyzeTasksAfterStructuralDecision(
    projectId: string,
    auditId: string,
  ): Promise<void> {
    const tasks = await this.listTasks(projectId);
    for (const task of tasks) {
      if (task.status !== 'ANALYZE') continue;
      const waiting = task.analyze_state?.phase === 'awaiting_structural';
      const sameAudit = !task.analyze_state?.audit_id || task.analyze_state.audit_id === auditId;
      if (waiting && sameAudit) {
        await this.completeTaskAnalyzeToDone(projectId, task.task_id);
      }
    }
  }

  private async flushDeferredTaskAnalyzeGapAudits(projectId: string): Promise<void> {
    let project = await this.requireProject(projectId);
    let run = project.graph_orchestration;
    if (!run?.gap_audit?.deferred_analyze_task_ids?.length) return;
    let gap = { ...run.gap_audit };
    while (gap.deferred_analyze_task_ids?.length) {
      if (gap.in_flight || gap.pending_structural?.status === 'pending') break;
      const shifted = shiftDeferredAnalyzeTaskId(gap);
      gap = shifted.gap;
      run = { ...run, gap_audit: gap, updated_at: this.now() };
      project = { ...project, graph_orchestration: run, updated_at: this.now() };
      await this.repo.saveProject(project);
      if (shifted.taskId) {
        const task = await this.repo.getTask(shifted.taskId);
        if (task?.status === 'ANALYZE') {
          await this.beginTaskAnalyzeGapAudit(projectId, shifted.taskId);
        }
      }
      project = await this.requireProject(projectId);
      run = project.graph_orchestration;
      if (!run?.gap_audit) break;
      gap = { ...run.gap_audit };
    }
  }

  private async beginTaskAnalyzeGapAudit(projectId: string, taskId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    const task = await this.requireTaskById(taskId);
    if (task.status !== 'ANALYZE') return;

    task.analyze_state = {
      ...(task.analyze_state ?? { started_at: this.now(), phase: 'starting' }),
      phase: 'audit_in_flight',
    };
    task.updated_at = this.now();
    await this.repo.saveTask(task);

    const run = project.graph_orchestration;
    let gap = run ? this.gapAuditState(run) : defaultOrchestrationGapAuditState();
    if (!gap.auto_gap_audit_enabled || !run) {
      await this.tryFinishTaskAnalyzePhase(projectId, taskId);
      return;
    }
    const tasks = await this.listTasks(projectId);
    const edges = graphEdgesForRun(project, tasks);
    const analyzeHost = buildAnalyzePhaseGapAuditScope(project, tasks, edges, run, taskId)?.host ?? task;
    const graphKey = gapAuditGraphKeyForHost(analyzeHost);
    const structuralBlocked = orchestrationStructuralBlockSet(project, run, tasks, edges);
    if (gapAuditInFlightForGraph(gap, graphKey) || structuralBlocked.has(taskId)) {
      gap = appendDeferredAnalyzeTaskId(gap, taskId);
      project.graph_orchestration = { ...run, gap_audit: gap, updated_at: this.now() };
      await this.repo.saveProject(project);
      return;
    }
    if (gap.audits_started >= gap.auto_gap_audit_max_runs_per_orchestration) {
      await this.tryFinishTaskAnalyzePhase(projectId, taskId);
      return;
    }
    await this.runOrchestrationGapAudit(projectId, [taskId], gap, { analyzePhase: true });
  }

  private async resumeStaleTaskAnalyzePhases(projectId: string): Promise<void> {
    const tasks = await this.listTasks(projectId);
    for (const task of tasks) {
      if (task.status !== 'ANALYZE') continue;
      const phase = task.analyze_state?.phase;
      if (phase === 'awaiting_structural') continue;
      const project = await this.requireProject(projectId);
      const inFlight = project.graph_orchestration?.gap_audit?.in_flight;
      if (inFlight?.trigger_task_ids.includes(task.task_id)) continue;
      await this.beginTaskAnalyzeGapAudit(projectId, task.task_id);
    }
  }

  private async decisionPromptExtras(
    task: ProjectTask,
    project: Project,
  ): Promise<{ block: string; ids: string[] }> {
    const entries = await readDecisionLedgerEntries(this.repo, project.project_id);
    return taskAgentDecisionExtras(entries, task, project);
  }

  private async persistTaskDispatchDecisionIds(task: ProjectTask, decisionIds: string[]): Promise<void> {
    task.last_dispatch_decision_ids = decisionIds;
    task.updated_at = this.now();
    await this.repo.saveTask(task);
  }

  private async wrapTaskScopedCursorPrompt(
    task: ProjectTask,
    project: Project,
    body: string,
    branches: { baseBranch: string; agentBranch: string },
    options?: { includeContract?: boolean; persistDecisionIds?: boolean },
  ): Promise<{ promptText: string; decisionIds: string[] }> {
    const entries = await readDecisionLedgerEntries(this.repo, project.project_id);
    const extras = taskAgentDecisionExtras(entries, task, project);
    const enriched = composeTaskAgentMessageBody(body, extras, {
      includeContract: options?.includeContract,
    });
    const persist = options?.persistDecisionIds !== false;
    if (persist) {
      await this.persistTaskDispatchDecisionIds(task, extras.ids);
    }
    return {
      promptText: wrapAgentRunPromptForProject(enriched, branches, project),
      decisionIds: extras.ids,
    };
  }

  private async dispatchTaskScopedCursorRun(
    task: ProjectTask,
    project: Project,
    body: string,
    input: {
      agentId: string;
      mode?: 'agent' | 'plan';
      apiKey?: string;
      delivery?: 'steer';
      baseBranch: string;
      agentBranch: string;
      includeContract?: boolean;
      orchTrace?: {
        projectId: string;
        taskId?: string;
        orchestrationRunId?: string;
        label: string;
      };
    },
  ): Promise<CursorRun> {
    const { promptText } = await this.wrapTaskScopedCursorPrompt(
      task,
      project,
      body,
      { baseBranch: input.baseBranch, agentBranch: input.agentBranch },
      { includeContract: input.includeContract },
    );
    return this.createCursorRunWithBusySteer(input.agentId, {
      text: promptText,
      mode: input.mode,
      apiKey: input.apiKey,
      delivery: input.delivery,
      orchTrace: input.orchTrace,
    });
  }

  private async captureGrillingDecisionsFromFeedback(
    task: ProjectTask,
    project: Project,
    feedback: string,
    priorMessages: ChatMessage[],
    sourceMessageId: string,
  ): Promise<void> {
    const assistant = [...priorMessages].reverse().find(
      (message) => message.scope === 'task' && message.task_id === task.task_id && message.role === 'assistant',
    );
    const questions = assistant?.content ? parseGrillingQuestions(assistant.content) : [];
    if (questions.length === 0) return;
    const incoming = decisionsFromGrillingAnswers(task, questions, feedback, {
      decided_at: this.now(),
      source_message_id: sourceMessageId,
    });
    await this.appendProjectDecisionEntries(project, incoming);
    void this.promoteTaskLocalDecisionsToLedger(task.project_id, task.task_id);
  }

  async sendTaskMessage(
    taskId: string,
    text: string,
    options?: { delivery?: 'steer'; mode?: 'agent' | 'plan' },
  ): Promise<ChatMessage> {
    const task = await this.requireTaskById(taskId);
    const feedback = text.trim();
    if (!feedback) throw new Error('message is required.');
    if (task.output_type === 'subproject' && task.subproject_id) {
      return this.sendProjectMessage(task.subproject_id, feedback);
    }
    const project = await this.requireProject(task.project_id);
    await this.seedAgentLibraryForProject(task.project_id);
    const agents = await this.repo.listProjectAgents(task.project_id);
    const researchAgent = findProjectAgent(agents, resolveResearchAgentId(task, project));
    const discoveryActive = project.discovery_session?.source_task_id === taskId;
    if (task.output_type === 'research' && usesResearchChatAdapter(researchAgent)) {
      if (task.status === 'TODO' && !discoveryActive) {
        throw new Error('Execute the task with its Initial Prompt before sending chat messages.');
      }
      return this.sendResearchLibraryMessage(task, project, researchAgent!, feedback, 'feedback');
    }
    if (!task.cursor_agent_id) {
      if (discoveryActive && project.cursor_agent_id) {
        task.cursor_agent_id = project.cursor_agent_id;
        if (!task.cursor_chat_link && project.cursor_chat_link) {
          task.cursor_chat_link = project.cursor_chat_link;
        }
        this.markTaskDoingOnAgentChat(task);
        task.updated_at = this.now();
        await this.repo.saveTask(task);
      } else {
        throw new Error('Execute the task with its Initial Prompt before sending chat messages.');
      }
    }
    const active = await this.requireTaskById(taskId);
    if (!active.cursor_agent_id) throw new Error('Start the task before sending feedback.');
    this.markTaskDoingOnAgentChat(active);
    await this.repo.saveTask(active);
    const output = active.output_type === 'code'
      ? await this.repo.getCodeOutput(taskId)
      : await this.repo.getResearchOutput(taskId);
    const codeAgent = findProjectAgent(agents, resolveCodeAgentId(active, project));
    const launch = cursorLaunchFromLibrary(codeAgent, project, this.cursorApiKey());
    const base = launch.startingRef?.trim() || agentSyncBaseBranch(project);
    const agentBranch = await this.taskWorkingBranch(active, project);
    const agentId = active.cursor_agent_id!;
    const priorMessages = await this.repo.listTaskMessages(taskId);
    const feedbackBody = feedbackPrompt(active, feedback, project);
    try {
      const runMode = options?.mode ?? resolveTaskCursorRunMode(active, project, launch.mode);
      const hasActiveRun = await this.cursorAgentHasActiveRun(agentId);
      const delivery = options?.delivery ?? (hasActiveRun ? 'steer' as const : undefined);
      this.cursorPendingDialog.delete(this.cursorDialogKey('task', taskId));
      const { promptText } = await this.wrapTaskScopedCursorPrompt(
        active,
        project,
        feedbackBody,
        { baseBranch: base, agentBranch },
      );
      await this.beginTaskRunDispatch(active);
      const run = await this.createCursorRunWithBusySteer(agentId, {
        text: promptText,
        mode: runMode,
        apiKey: launch.apiKey,
        delivery,
      });
      if (codeAgent) await this.bumpAgentUsage(active.project_id, codeAgent.agent_id);
      await this.completeTaskRunDispatch(taskId, run.id);
      const saved = await this.record({
        scope: 'task',
        project_id: active.project_id,
        task_id: taskId,
        role: 'user',
        content: feedback,
        run_id: run.id,
        intent: 'feedback',
        cursor_agent_id: agentId,
        cursor_run_mode: runMode,
      });
      await this.captureGrillingDecisionsFromFeedback(active, project, feedback, priorMessages, saved.message_id);
      return saved;
    } catch (error) {
      if (isTransientOperationError(error)) {
        await this.failTaskRunDispatch(taskId);
      } else {
        await this.failTaskRunDispatch(taskId, { toReview: true });
      }
      throw error;
    }
  }

  private static readonly APPROVE_MERGE_USER_MESSAGE = 'Approved. Merging pull request into the base branch.';

  private async findLatestApproveMergeMessage(taskId: string): Promise<ChatMessage | undefined> {
    const messages = await this.repo.listTaskMessages(taskId);
    return [...messages].reverse().find((message) => (
      message.role === 'user'
      && message.intent === 'approve'
      && message.content === LocalEngine.APPROVE_MERGE_USER_MESSAGE
    ));
  }

  async prepareApprove(taskId: string): Promise<{ task: ProjectTask; message: ChatMessage }> {
    const task = await this.requireTaskById(taskId);
    if (task.status === 'DOING' && task.pending_action === 'merge') {
      const existing = await this.findLatestApproveMergeMessage(taskId);
      if (existing) return { task, message: existing };
    }
    if (task.status !== 'REVIEW') throw new Error('Only a task in REVIEW can be approved.');
    applyTaskStatusTransition(task, 'DOING', 'approve_start');
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    const output = task.output_type === 'code'
      ? await this.repo.getCodeOutput(taskId)
      : await this.repo.getResearchOutput(taskId);
    if (!output) throw new Error('This task has no saved output to merge.');
    applyTaskStatusTransition(task, 'DOING', 'execute_or_send');
    task.pending_action = 'merge';
    const project = await this.requireProject(task.project_id);
    const working = preferConfiguredTaskWorkingBranch(task, project, output.branch)
      ?? output.branch?.trim()
      ?? '';
    task.merge_recovery = initialTaskMergeRecoveryState({
      intent: 'approve_merge',
      sourceBranch: sourceBranch(project),
      workingBranch: working,
      at: this.now(),
    });
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    const message = await this.record({
      scope: 'task',
      project_id: task.project_id,
      task_id: taskId,
      role: 'user',
      content: LocalEngine.APPROVE_MERGE_USER_MESSAGE,
      intent: 'approve',
    });
    return { task: await this.requireTaskById(taskId), message };
  }

  private mergeSourceBranchKey(projectId: string, project: Project): string {
    return `${projectId}:${sourceBranch(project)}`;
  }

  private async withMergeBySourceBranchLock<T>(
    projectId: string,
    fn: (held: MergeSourceBranchLockHandle) => Promise<T>,
    held?: MergeSourceBranchLockHandle,
  ): Promise<T> {
    const project = await this.requireProject(projectId);
    const branchKey = this.mergeSourceBranchKey(projectId, project);
    if (
      held
      && held.branchKey === branchKey
      && this.mergeBySourceBranchLockTokens.get(branchKey) === held.token
    ) {
      return fn(held);
    }
    return this.mergeBySourceBranchMutex.run(branchKey, async () => {
      const token = Symbol('merge-source-branch');
      const handle: MergeSourceBranchLockHandle = { branchKey, token };
      this.mergeBySourceBranchLockTokens.set(branchKey, token);
      try {
        return await fn(handle);
      } finally {
        if (this.mergeBySourceBranchLockTokens.get(branchKey) === token) {
          this.mergeBySourceBranchLockTokens.delete(branchKey);
        }
      }
    });
  }

  private async withTaskMergeBySourceBranchLock<T>(
    taskId: string,
    fn: (held: MergeSourceBranchLockHandle) => Promise<T>,
    held?: MergeSourceBranchLockHandle,
  ): Promise<T> {
    const task = await this.requireTaskById(taskId);
    return this.withMergeBySourceBranchLock(task.project_id, fn, held);
  }

  async executeApproveMerge(taskId: string): Promise<ProjectTask> {
    return this.withTaskMergeBySourceBranchLock(taskId, (held) => this.executeApproveMergeSerial(taskId, held));
  }

  private async executeApproveMergeSerial(
    taskId: string,
    mergeLockHeld: MergeSourceBranchLockHandle,
  ): Promise<ProjectTask> {
    let task = await this.requireTaskById(taskId);
    if (task.status === 'REVIEW') {
      await this.prepareApprove(taskId);
      task = await this.requireTaskById(taskId);
    }
    if (task.status !== 'DOING' || task.pending_action !== 'merge') {
      throw new Error('Task is not waiting to merge.');
    }
    try {
      return await this.executeApproveMergeWhilePending(taskId, mergeLockHeld);
    } catch (error) {
      if (!this.isDeferrableMergeRecoveryError(error)) {
        await this.restoreTaskReviewAfterMergeFailure(taskId);
      }
      throw error;
    }
  }

  private isDeferrableMergeRecoveryError(error: unknown): boolean {
    if (isBranchNotSyncedError(error)) return true;
    const message = error instanceof Error ? error.message : String(error);
    return message.includes(BRANCH_SYNC_AGENT_SENTINEL)
      || message.includes(MERGE_CONFLICT_AGENT_RECOVERY_SENTINEL);
  }

  async retryTaskMergeRecovery(taskId: string): Promise<ProjectTask> {
    const task = await this.requireTaskById(taskId);
    if (task.merge_recovery?.phase !== 'needs_attention') {
      throw new Error('This task is not waiting on merge recovery attention.');
    }
    const recovery = task.merge_recovery;
    task.merge_recovery = {
      ...recovery,
      phase: 'merge_requested',
      attempt_count: 0,
      last_error: undefined,
      updated_at: this.now(),
    };
    applyTaskStatusTransition(task, 'DOING', 'manual');
    task.pending_action = 'merge';
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    return this.executeApproveMerge(taskId);
  }

  private async restoreTaskReviewAfterMergeFailure(taskId: string): Promise<void> {
    const task = await this.repo.getTask(taskId);
    if (!task) return;
    if (task.merge_recovery && task.merge_recovery.phase !== 'needs_attention') return;
    if (task.status === 'DOING' && task.pending_action === 'merge') {
      applyTaskStatusTransition(task, 'REVIEW', 'manual');
      task.pending_action = undefined;
      task.merge_recovery = undefined;
      task.updated_at = this.now();
      await this.repo.saveTask(task);
    }
  }

  private async markMergeRecoveryNeedsAttention(taskId: string, reason: string): Promise<void> {
    const task = await this.requireTaskById(taskId);
    const recovery = task.merge_recovery ?? initialTaskMergeRecoveryState({
      intent: 'approve_merge',
      sourceBranch: sourceBranch(await this.requireProject(task.project_id)),
      workingBranch: '',
      at: this.now(),
    });
    task.merge_recovery = {
      ...recovery,
      phase: 'needs_attention',
      last_error: reason,
      updated_at: this.now(),
      awaiting_run_id: undefined,
    };
    applyTaskStatusTransition(task, 'REVIEW', 'manual');
    task.pending_action = undefined;
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    this.orchTrace(task.project_id, {
      kind: 'event',
      fn: 'markMergeRecoveryNeedsAttention',
      task_id: taskId,
      detail: mergeRecoveryNeedsAttentionReason(task.merge_recovery),
    });
  }

  private async enterMergeSyncing(
    task: ProjectTask,
    input: {
      working: string;
      base: string;
      intent?: TaskMergeRecoveryIntent;
      lastError?: string;
      awaitingRunId?: string;
    },
  ): Promise<ProjectTask> {
    const at = this.now();
    const recovery = task.merge_recovery ?? initialTaskMergeRecoveryState({
      intent: input.intent ?? 'approve_merge',
      sourceBranch: input.base,
      workingBranch: input.working,
      at,
    });
    task.merge_recovery = {
      ...recovery,
      phase: 'syncing',
      source_branch: input.base,
      working_branch: input.working,
      updated_at: at,
      last_error: input.lastError,
      awaiting_run_id: input.awaitingRunId ?? recovery.awaiting_run_id,
    };
    applyTaskStatusTransition(task, 'DOING', 'execute_or_send');
    task.pending_action = 'merge';
    task.updated_at = at;
    await this.repo.saveTask(task);
    return task;
  }

  private async handleMergeBehindDuringApprove(
    taskId: string,
    working: string,
    base: string,
    options?: { conflict?: boolean; intent?: TaskMergeRecoveryIntent },
  ): Promise<void> {
    let task = await this.requireTaskById(taskId);
    const project = await this.requireProject(task.project_id);
    const instructions = mergeSyncSteerPrompt(base, working, Boolean(options?.conflict));
    task = await this.enterMergeSyncing(task, {
      working,
      base,
      intent: options?.intent ?? task.merge_recovery?.intent ?? 'approve_merge',
      lastError: options?.conflict ? 'merge_conflict' : 'branch_behind',
    });
    if (!task.cursor_agent_id) {
      await this.record({
        scope: 'task',
        project_id: task.project_id,
        task_id: taskId,
        role: 'user',
        content: instructions,
        intent: 'feedback',
      });
      return;
    }
    this.markTaskDoingOnAgentChat(task);
    const run = await this.dispatchTaskScopedCursorRun(task, project, instructions, {
      agentId: task.cursor_agent_id,
      mode: 'agent',
      baseBranch: base,
      agentBranch: working,
    });
    task = await this.requireTaskById(taskId);
    task.latest_run_id = run.id;
    task.merge_recovery = {
      ...task.merge_recovery!,
      awaiting_run_id: run.id,
      updated_at: this.now(),
    };
    await this.repo.saveTask(task);
    await this.record({
      scope: 'task',
      project_id: task.project_id,
      task_id: taskId,
      role: 'user',
      content: instructions,
      run_id: run.id,
      intent: 'feedback',
    });
  }

  private async continueTaskMergeRecovery(
    taskId: string,
    runId?: string,
    mergeLockHeld?: MergeSourceBranchLockHandle,
  ): Promise<void> {
    let task = await this.repo.getTask(taskId);
    if (!task?.merge_recovery) return;
    const recovery = task.merge_recovery;
    if (recovery.phase !== 'syncing' && recovery.phase !== 'merge_retry') return;
    if (recovery.awaiting_run_id && runId && recovery.awaiting_run_id !== runId) return;

    const project = await this.requireProject(task.project_id);
    const token = project.github_pat?.trim();
    const slug = projectRepoSlug(project);
    if (!token || !slug) return;

    const branch = recovery.working_branch;
    const base = recovery.source_branch;
    if (!branch) return;

    let measured;
    try {
      measured = await this.measureBranchAheadWithNotFoundRetry(slug.owner, slug.repo, base, branch, token);
    } catch {
      return;
    }

    const messages = await this.repo.listTaskMessages(taskId);
    const assistant = orchestrationAutoApproveAssistant(messages, taskId, task.latest_run_id)
      ?? messages.filter((m) => m.role === 'assistant').at(-1);
    const replyBody = mergeAgentTurnText(assistant?.content ?? '', undefined);
    const declared = agentDeclaresNoHumanReviewNeeded(replyBody);

    if (measured.behindBy > 0 && !declared) return;

    if (measured.aheadBy <= 0 && measured.behindBy <= 0 && declared) {
      const output = task.output_type === 'code'
        ? await this.repo.getCodeOutput(taskId)
        : await this.repo.getResearchOutput(taskId);
      await this.completeTaskWhenAgentDeclaresNoReviewAndBranchOnSource(task, project, output, branch);
      task = await this.requireTaskById(taskId);
      task.merge_recovery = undefined;
      await this.repo.saveTask(task);
      return;
    }

    if (measured.behindBy > 0 || measured.aheadBy <= 0) return;

    const nextAttempt = recovery.attempt_count + 1;
    if (nextAttempt > TASK_MERGE_RECOVERY_MAX_ATTEMPTS) {
      await this.markMergeRecoveryNeedsAttention(
        taskId,
        'Exceeded automatic merge retry attempts after branch sync.',
      );
      return;
    }

    task = await this.requireTaskById(taskId);
    task.merge_recovery = {
      ...recovery,
      phase: 'merge_retry',
      attempt_count: nextAttempt,
      updated_at: this.now(),
      awaiting_run_id: undefined,
    };
    task.pending_action = 'merge';
    await this.repo.saveTask(task);
    await this.record({
      scope: 'task',
      project_id: task.project_id,
      task_id: taskId,
      role: 'change',
      content: MERGE_SYNC_RETRY_CHAT_NOTICE,
      intent: 'chat',
    });

    const delay = mergeRecoveryBackoffMs(nextAttempt);
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));

    try {
      const merged = await this.withTaskMergeBySourceBranchLock(
        taskId,
        (held) => this.executeApproveMergeWhilePending(taskId, held),
        mergeLockHeld,
      );
      const done = await this.repo.getTask(merged.task_id);
      if (done) {
        done.merge_recovery = undefined;
        done.pending_action = undefined;
        await this.repo.saveTask(done);
      }
    } catch (error) {
      if (this.isDeferrableMergeRecoveryError(error)) return;
      await this.markMergeRecoveryNeedsAttention(
        taskId,
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  private async executeApproveMergeWhilePending(
    taskId: string,
    _mergeLockHeld?: MergeSourceBranchLockHandle,
  ): Promise<ProjectTask> {
    let task = await this.requireTaskById(taskId);
    let output = task.output_type === 'code'
      ? await this.repo.getCodeOutput(taskId)
      : await this.repo.getResearchOutput(taskId);
    if (!output) throw new Error('This task has no saved output to merge.');
    const project = await this.requireProject(task.project_id);
    const token = requireProjectGithubPat(project);
    const preferredBranch = preferConfiguredTaskWorkingBranch(task, project, output.branch)
      ?? (await this.taskWorkingBranch(task, project));
    output = { ...output, branch: preferredBranch };
    if (!isTaskWorkingBranchConfigured(task, project)) {
      output = await this.refreshTaskMergeOutputFromAgent(task, project, output);
    } else if (!output.branch?.trim()) {
      throw new Error('This task has no configured working branch to merge.');
    }
    const { prRepo, headRepo } = resolveApprovePullRequestRepo(project, output);
    const runBranches = await this.collectTaskRunGitBranches(task);
    const compareHead = (branch: string) => this.mergeCompareHeadRef(branch, prRepo, headRepo, runBranches);
    const base = sourceBranch(project);
    const head = await this.resolveTaskMergeBranch(
      task, project, output, base, token, prRepo, compareHead, runBranches,
    );
    const prHead = compareHead(head);
    await refreshApproveMergeBranchTips({
      prRepo,
      headRepo,
      base,
      pullRequestHead: prHead,
      token,
    });
    if (output.branch !== head) {
      output = { ...output, branch: head };
      if (task.output_type === 'code') await this.repo.saveCodeOutput(output as TaskCodeOutput);
      else await this.repo.saveResearchOutput(output as TaskResearchOutput);
    }
    const onMergeBehind = async () => {
      await this.handleMergeBehindDuringApprove(taskId, head, base, {
        conflict: false,
        intent: task.merge_recovery?.intent,
      });
    };
    await this.guardWorkingBranchSyncedForMerge({
      owner: prRepo.owner,
      repo: prRepo.repo,
      base,
      head: head,
      headLabel: prHead,
      token,
      onBehind: onMergeBehind,
    });
    const pull = await this.createPullRequestForApprove({
      owner: prRepo.owner,
      repo: prRepo.repo,
      head: prHead,
      base,
      title: task.title,
      body: output.pr_message || task.title,
      token,
      headLabel: prHead,
      onBehind: onMergeBehind,
    });
    let commits: GithubCompareCommit[];
    try {
      await mergePullRequestWithWorkingSync({
        owner: prRepo.owner,
        repo: prRepo.repo,
        pullNumber: pull.number,
        token,
        source: base,
        working: head,
        onBehind: onMergeBehind,
      });
      commits = await listPullCommits(prRepo.owner, prRepo.repo, pull.number, token);
    } catch (error) {
      if (isGithubMergeConflictError(error)) {
        await this.handleMergeBehindDuringApprove(taskId, head, base, {
          conflict: true,
          intent: task.merge_recovery?.intent,
        });
        throw new Error(
          `Pull request has merge conflicts. Battleplan ${MERGE_CONFLICT_AGENT_RECOVERY_SENTINEL} and resolve conflicts. `
          + 'Try Approve and merge again after the agent finishes.',
        );
      }
      applyTaskStatusTransition(task, 'REVIEW', 'manual');
      task.updated_at = this.now();
      await this.repo.saveTask(task);
      throw error;
    }
    const mergedOutput = {
      ...output,
      pr_link: pull.html_url,
      pr_message: output.pr_message || task.title,
    };
    if (task.output_type === 'code') await this.repo.saveCodeOutput(mergedOutput);
    else await this.repo.saveResearchOutput(mergedOutput as import('../core/models').TaskResearchOutput);
    await this.recomputePendingChanges(task.project_id);
    const researchPath = task.output_type === 'research'
      ? (mergedOutput as TaskResearchOutput).path
      : undefined;
    task.handoff = buildTaskHandoff({
      summary: output.pr_message || task.title,
      branch: mergedOutput.branch,
      headSha: commits[0]?.sha,
      artifacts: [researchPath ?? mergedOutput.pr_link].filter(Boolean) as string[],
      memoryPointerIds: task.context_manifest?.memory_pointer_ids,
      metadata: { pr_link: pull.html_url, output_type: task.output_type },
      completedAt: this.now(),
    });
    await this.record({
      scope: 'task',
      project_id: task.project_id,
      task_id: taskId,
      role: 'user',
      content: 'Approved. Merged pull request into the base branch.',
      intent: 'approve',
    });
    await this.transitionTaskToAnalyzePhase(task, 'approve_merge');
    const finished = await this.requireTaskById(taskId);
    finished.merge_recovery = undefined;
    finished.pending_action = undefined;
    await this.repo.saveTask(finished);
    return finished;
  }

  async approve(taskId: string): Promise<ProjectTask> {
    await this.prepareApprove(taskId);
    return this.executeApproveMerge(taskId);
  }

  async prepareReleaseProjectChanges(projectId: string): Promise<Project> {
    const project = await this.requireProject(projectId);
    const pending = await this.repo.listPendingChanges(projectId);
    if (pending.length === 0) throw new Error('No pending changes to release.');
    applyProjectStatusTransition(project, 'DOING', 'manual');
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    await this.record({
      scope: 'project',
      project_id: projectId,
      role: 'change',
      content: `Releasing pending changes from \`${releaseSourceBranch(project)}\` into \`${releaseTargetBranch(project)}\`…`,
      intent: 'chat',
    });
    return this.requireProject(projectId);
  }

  async listProjectRepoBranches(projectId: string): Promise<string[]> {
    const project = await this.requireProject(projectId);
    const token = project.github_pat?.trim();
    const { owner, repo } = repoSlugFromProject(project);
    const configured = [releaseSourceBranch(project), releaseTargetBranch(project)]
      .filter((name, index, list) => name && list.indexOf(name) === index);
    if (!token) return configured;
    try {
      const listed = await listGithubBranches(owner, repo, token);
      return [...new Set([...listed, ...configured])].sort((left, right) => left.localeCompare(right));
    } catch {
      return configured;
    }
  }

  async executeReleaseProjectChanges(projectId: string): Promise<ChatMessage> {
    const project = await this.requireProject(projectId);
    const pending = await this.repo.listPendingChanges(projectId);
    if (pending.length === 0 && rootProjectStatus(project) !== 'DOING') {
      throw new Error('No pending changes to release.');
    }
    const token = requireProjectGithubPat(project);
    const { owner, repo } = repoSlugFromProject(project);
    const source = releaseSourceBranch(project);
    const target = releaseTargetBranch(project);
    try {
      const preSync = await ensureSourceSyncedWithTargetForRelease({
        owner,
        repo,
        source,
        target,
        token,
      });
      if (preSync === 'synced') {
        await this.record({
          scope: 'project',
          project_id: projectId,
          role: 'change',
          content: `Synced \`${target}\` into \`${source}\` on GitHub before Release Changes.`,
          intent: 'chat',
        });
      }
      await createAndMergePullRequest({
        owner,
        repo,
        head: source,
        base: target,
        title: `Release: ${project.title}`,
        body: `Merge accumulated \`${source}\` changes into \`${target}\`.`,
        token,
        readiness: 'releasePromotion',
      });
    } catch (error) {
      if (isGithubMergeConflictError(error)) {
        const fresh = await this.requireProject(projectId);
        await this.dispatchProjectReleaseSourceSync(fresh, source, target);
        throw new Error(
          `Pull request has merge conflicts. Battleplan ${MERGE_CONFLICT_AGENT_RECOVERY_SENTINEL} and resolve conflicts. `
          + 'Try Release Changes again after the agent finishes.',
        );
      }
      if (isBranchNotSyncedError(error)) {
        const measured = await measureBranchAhead(owner, repo, target, source, token);
        const fresh = await this.requireProject(projectId);
        await this.dispatchProjectReleaseSourceSync(fresh, source, target);
        throw new BranchNotSyncedError(formatBranchNotSyncedError({
          headLabel: source,
          base: target,
          owner,
          repo,
          behindBy: measured.behindBy,
          context: 'release',
          agentDispatched: true,
        }));
      }
      throw error;
    }
    await this.repo.savePendingChanges(projectId, []);
    const postMerge = resolveReleasePostMergeAgentPrompt(project);
    if (!postMerge.dispatch) {
      applyProjectStatusTransition(project, 'DONE', 'manual');
      project.updated_at = this.now();
      await this.repo.saveProject(project);
      return this.record({
        scope: 'project',
        project_id: projectId,
        role: 'change',
        content: `Released pending changes from \`${source}\` into \`${target}\`. `
          + 'No post-release agent prompt is configured for this project.',
        intent: 'chat',
      });
    }
    const releaseDocGit = (await this.repo.readTaskGraphsDocument(projectId))?.git ?? null;
    let withWorking = project;
    if (!isProjectWorkingBranchConfigured(project, releaseDocGit)) {
      withWorking = ensureProjectWorkingBranchField(project, releaseDocGit);
      const workingBranch = currentWorkingBranchProject(withWorking, releaseDocGit);
      withWorking = { ...withWorking, release_version_branch: workingBranch };
    }
    const workingBranch = storedProjectWorkingBranchRaw(withWorking, releaseDocGit)
      ?? currentWorkingBranchProject(withWorking, releaseDocGit);
    const agentPrompt = wrapAgentRunPromptForProject(postMerge.transcript, {
      baseBranch: source,
      agentBranch: workingBranch,
    }, withWorking);
    if (rootProjectStatus(withWorking) !== 'DOING') {
      applyProjectStatusTransition(withWorking, 'DOING', 'manual');
    }
    withWorking.updated_at = this.now();
    await this.repo.saveProject(withWorking);
    return this.dispatchProject(
      projectId,
      agentPrompt,
      'release_version_bump',
      postMerge.transcript,
    );
  }

  async releaseProjectChanges(projectId: string): Promise<ChatMessage> {
    await this.prepareReleaseProjectChanges(projectId);
    return this.executeReleaseProjectChanges(projectId);
  }

  async approveProjectRelease(projectId: string): Promise<Project> {
    const context = await this.getProjectContext(projectId);
    const project = context.project;
    if (project.parent_task_id || project.parent_project_id) {
      throw new Error('Approve and merge is only available on the root project.');
    }
    if (rootProjectStatus(project) !== 'REVIEW') {
      throw new Error('Project must be in REVIEW before merging the project working branch.');
    }
    const token = requireProjectGithubPat(project);
    const { owner, repo } = repoSlugFromProject(project);
    const base = sourceBranch(project, context.docGit);
    let bumpRunBranches: string[] = [];
    if (project.cursor_agent_id && project.latest_run_id) {
      try {
        const latest = await this.cursor.getRun(project.cursor_agent_id, project.latest_run_id);
        bumpRunBranches = branchNamesFromRun(latest);
      } catch {
        // ignore missing run metadata
      }
    }
    const head = await resolveProjectMergeBranch({
      project,
      docGit: context.docGit,
      token,
      extraBranches: bumpRunBranches,
    });
    await refreshRemoteBranchesForMerge(owner, repo, [base, head], token);
    await this.guardWorkingBranchSyncedForMerge({
      owner,
      repo,
      base,
      head,
      headLabel: head,
      token,
      onBehind: () => this.dispatchProjectWorkingBranchSync(project, head, base),
    });
    const pull = await this.createPullRequestForApprove({
      owner,
      repo,
      head,
      base,
      title: `Release version bump: ${project.title}`,
      body: `Merge project working branch into \`${base}\` after Release Changes.`,
      token,
      headLabel: head,
      onBehind: () => this.dispatchProjectWorkingBranchSync(project, head, base),
    });
    try {
      await mergePullRequestWithWorkingSync({
        owner,
        repo,
        pullNumber: pull.number,
        token,
        source: base,
        working: head,
        onBehind: () => this.dispatchProjectWorkingBranchSync(project, head, base),
      });
    } catch (error) {
      if (isGithubMergeConflictError(error)) {
        await this.dispatchProjectWorkingBranchSync(project, head, base);
        throw new Error(
          `Pull request has merge conflicts. Battleplan ${MERGE_CONFLICT_AGENT_RECOVERY_SENTINEL} and resolve conflicts. `
          + 'Try Approve and merge again after the agent finishes.',
        );
      }
      throw error;
    }
    applyProjectStatusTransition(project, 'DONE', 'approve_merge');
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    await this.record({
      scope: 'project',
      project_id: projectId,
      role: 'user',
      content: `Approved. Merged project working branch \`${head}\` into \`${base}\`.`,
      intent: 'approve',
    });
    return project;
  }

  private async dispatchProject(
    projectId: string,
    text: string,
    intent: ChatMessage['intent'],
    transcriptContent = text.trim(),
    runOptions?: { delivery?: 'steer'; mode?: 'agent' | 'plan' },
  ): Promise<ChatMessage> {
    const projectIdResolved = projectId;
    const projectBase = await this.requireProject(projectIdResolved);
    const dispatchDocGit = (await this.repo.readTaskGraphsDocument(projectIdResolved))?.git ?? null;
    let project = ensureProjectWorkingBranchField(projectBase, dispatchDocGit);
    const content = text.trim();
    if (!content) throw new Error('message is required.');
    if (!project.cursor_agent_id) throw new Error('This project is not linked to a Cursor agent.');
    await this.markProjectDoingOnAgentChat(project);
    await this.repo.saveProject(project);
    const base = agentSyncBaseBranch(project, dispatchDocGit);
    const working = currentWorkingBranchProject(project, dispatchDocGit);
    const runText = content.includes('Git workflow (required):')
      ? content
      : wrapAgentRunPromptForProject(content, { baseBranch: base, agentBranch: working }, project);
    const agentId = project.cursor_agent_id;
    const runMode = runOptions?.mode ?? resolveProjectCursorRunMode(project);
    const run = await this.createCursorRunWithBusySteer(agentId, {
      text: runText,
      mode: runMode,
      delivery: runOptions?.delivery,
    });
    project.latest_run_id = run.id;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    const message = await this.record({
      scope: 'project',
      project_id: projectId,
      role: 'user',
      content: transcriptContent,
      run_id: run.id,
      intent,
      cursor_run_mode: runMode,
    });
    await this.markSubprojectTaskDoing(project, run.id);
    return message;
  }

  /**
   * Cursor 409 agent_busy: retry once with delivery steer (injects into the active run).
   * Steer requests omit mode per Cursor API rules.
   */
  private async createCursorRunWithBusySteer(
    agentId: string,
    input: {
      text: string;
      mode?: 'agent' | 'plan';
      apiKey?: string;
      delivery?: 'steer';
      orchTrace?: {
        projectId: string;
        taskId?: string;
        orchestrationRunId?: string;
        label: string;
      };
    },
  ): Promise<CursorRun> {
    const trace = input.orchTrace;
    const logCursor = (
      kind: GraphOrchestrationTraceEntry['kind'],
      detail: string,
      extra?: { cursor_run_id?: string },
    ) => {
      if (!trace) return;
      this.orchTrace(trace.projectId, {
        kind,
        fn: trace.label,
        detail,
        task_id: trace.taskId,
        orchestration_run_id: trace.orchestrationRunId,
        cursor_agent_id: agentId,
        cursor_run_id: extra?.cursor_run_id,
        meta: {
          mode: input.mode,
          delivery: input.delivery,
          prompt_preview: truncateTraceText(input.text),
        },
      });
    };
    logCursor('cursor', 'cursor.createRun');
    try {
      const run = await this.cursor.createRun(agentId, input);
      logCursor('cursor', `cursor.createRun ok status=${run.status}`, { cursor_run_id: run.id });
      return run;
    } catch (error) {
      if (!isCursorAgentBusyError(error) || input.delivery === 'steer') {
        logCursor('error', error instanceof Error ? error.message : String(error));
        throw error;
      }
      logCursor('event', 'agent_busy → retry delivery=steer');
      const run = await this.cursor.createRun(agentId, {
        text: input.text,
        apiKey: input.apiKey,
        delivery: 'steer',
      });
      logCursor('cursor', `cursor.createRun steer ok status=${run.status}`, { cursor_run_id: run.id });
      return run;
    }
  }

  private enqueueCursorRun(agentId: string, item: QueuedCursorRun): void {
    const queue = this.queuedCursorRuns.get(agentId) ?? [];
    queue.push(item);
    this.queuedCursorRuns.set(agentId, queue);
  }

  async flushQueuedCursorRuns(agentId: string): Promise<void> {
    const queue = this.queuedCursorRuns.get(agentId);
    if (!queue?.length) return;
    while (queue.length > 0) {
      if (await this.cursorAgentHasActiveRun(agentId)) return;
      const item = queue[0];
      try {
        let promptText = item.promptText;
        if (item.scope === 'task' && item.taskId && item.rawBody && item.baseBranch && item.agentBranch) {
          const task = await this.requireTaskById(item.taskId);
          const project = await this.requireProject(item.projectId);
          ({ promptText } = await this.wrapTaskScopedCursorPrompt(
            task,
            project,
            item.rawBody,
            { baseBranch: item.baseBranch, agentBranch: item.agentBranch },
          ));
        }
        const run = await this.createCursorRunWithBusySteer(agentId, {
          text: promptText,
          mode: item.mode,
          apiKey: item.apiKey,
          delivery: item.delivery ?? 'steer',
        });
        queue.shift();
        await this.applyQueuedRunDelivery(item, run);
      } catch (error) {
        if (isCursorAgentBusyError(error)) return;
        throw error;
      }
    }
    if (queue.length === 0) this.queuedCursorRuns.delete(agentId);
  }

  private async cursorAgentHasActiveRun(agentId: string): Promise<boolean> {
    const runs = await this.cursor.listRuns(agentId);
    return runs.some((run) => !TERMINAL_RUN.has(run.status) && !isTerminalAgentRunStatus(run.status));
  }

  private async applyQueuedRunDelivery(item: QueuedCursorRun, run: CursorRun): Promise<void> {
    const messages = item.scope === 'project'
      ? await this.repo.listProjectMessages(item.projectId)
      : await this.repo.listTaskMessages(item.taskId!);
    const user = messages.find((message) => message.message_id === item.userMessageId);
    if (user) {
      await this.repo.saveMessage({
        ...user,
        run_id: run.id,
        cursor_run_mode: item.mode,
      });
    }
    if (item.scope === 'task' && item.taskId) {
      const task = await this.repo.getTask(item.taskId);
      if (task) {
        task.latest_run_id = run.id;
        task.updated_at = this.now();
        await this.repo.saveTask(task);
      }
    } else {
      const project = await this.repo.getProject(item.projectId);
      if (project) {
        project.latest_run_id = run.id;
        project.updated_at = this.now();
        await this.repo.saveProject(project);
        await this.markSubprojectTaskDoing(project, run.id);
      }
    }
  }

  /** Import partial assistant text for RUNNING / WAITING runs via getRun + stream (Cursor v1 API). */
  private async importActiveRunTranscript(
    agentId: string,
    runId: string,
    target: { scope: 'project'; projectId: string } | { scope: 'task'; projectId: string; taskId: string },
  ): Promise<void> {
    let run: CursorRun;
    try {
      run = await this.cursor.getRun(agentId, runId);
    } catch {
      return;
    }
    if (TERMINAL_RUN.has(run.status)) return;
    const existing = target.scope === 'project'
      ? await this.repo.listProjectMessages(target.projectId)
      : await this.repo.listTaskMessages(target.taskId);
    const user = existing.find((message) => message.run_id === runId && message.role === 'user');
    const assistant = existing.find((message) => message.run_id === runId && message.role === 'assistant');
    let content = run.result?.trim() ?? '';
    const stream = await this.cursor.streamRunSnapshot(agentId, runId);
    if (!content) {
      content = stream?.text?.trim() ?? '';
    }
    const dialogKey = target.scope === 'task'
      ? this.cursorDialogKey('task', target.taskId)
      : this.cursorDialogKey('project', target.projectId);
    if (stream?.pendingQuestions.length) {
      this.cursorPendingDialog.set(dialogKey, stream.pendingQuestions);
    } else if (!TERMINAL_RUN.has(run.status)) {
      this.cursorPendingDialog.delete(dialogKey);
    }
    if (!content || !isSubstantiveAgentResponse(content, run)) return;
    if (!assistant) {
      const saved = await this.record({
        scope: target.scope,
        project_id: target.projectId,
        task_id: target.scope === 'task' ? target.taskId : undefined,
        role: 'assistant',
        content,
        run_id: runId,
        intent: user?.intent ?? 'chat',
      });
      existing.push(saved);
      return;
    }
    if (assistant.content !== content && shouldReplaceAssistantText(assistant.content, content)) {
      const saved = { ...assistant, content };
      await this.repo.saveMessage(saved);
    }
  }

  private importFinishedRunsThrottleKey(
    agentId: string,
    target: { scope: 'project'; projectId: string } | { scope: 'task'; projectId: string; taskId: string },
  ): string {
    if (target.scope === 'task') return `${agentId}:task:${target.taskId}`;
    return `${agentId}:project:${target.projectId}`;
  }

  private async importFinishedRuns(
    agentId: string,
    target: { scope: 'project'; projectId: string } | { scope: 'task'; projectId: string; taskId: string },
  ): Promise<void> {
    const existing = target.scope === 'project'
      ? await this.repo.listProjectMessages(target.projectId)
      : await this.repo.listTaskMessages(target.taskId);
    const pendingRun = existing.some((message) => message.role === 'user'
      && message.run_id
      && !existing.some((item) => item.role === 'assistant' && item.run_id === message.run_id));
    const throttleKey = this.importFinishedRunsThrottleKey(agentId, target);
    const lastImport = importFinishedRunsLastAt.get(throttleKey) ?? 0;
    if (!pendingRun && Date.now() - lastImport < IMPORT_FINISHED_RUNS_MIN_MS) return;
    importFinishedRunsLastAt.set(throttleKey, Date.now());
    const runs = await this.cursor.listRuns(agentId);
    for (const summary of [...runs].reverse()) {
      const run = await this.resolveTerminalRun(agentId, summary);
      if (!TERMINAL_RUN.has(run.status)) continue;
      const user = existing.find((message) => message.run_id === run.id && message.role === 'user');
      const assistant = existing.find((message) => message.run_id === run.id && message.role === 'assistant');
      const content = await this.assistantText(agentId, run);
      if (!assistant) {
        if (!isSubstantiveAgentResponse(content, run)) continue;
        const saved = await this.record({
          scope: target.scope,
          project_id: target.projectId,
          task_id: target.scope === 'task' ? target.taskId : undefined,
          role: 'assistant',
          content,
          run_id: run.id,
          intent: user?.intent ?? 'chat',
        });
        existing.push(saved);
        if (target.scope === 'task') {
          const taskRow = await this.repo.getTask(target.taskId);
          if (taskRow) {
            await this.captureAssistantDecisionBlocks(taskRow, content);
            await this.recordAssistantIngestSideEffects(
              taskRow.project_id,
              taskRow.task_id,
              content,
              saved.message_id,
            );
          }
        }
      } else if (assistant.content !== content && shouldReplaceAssistantText(assistant.content, content)) {
        const saved = { ...assistant, content };
        await this.repo.saveMessage(saved);
        const index = existing.findIndex((message) => message.message_id === assistant.message_id);
        if (index >= 0) existing[index] = saved;
      }
      const assistantAfter = existing.find((message) => message.run_id === run.id && message.role === 'assistant');
      const replyText = assistantAfter?.content ?? content;
      const runSource = { ...run, status: normalizeAgentRunStatus(run.status) };
      if (target.scope === 'task') {
        const taskRow = await this.repo.getTask(target.taskId);
        if (!taskRow || taskRow.latest_run_id !== run.id || taskRow.run_dispatch_in_flight) continue;
        if (runSource.status === 'FINISHED' && authoritativeWorkflowMayComplete(replyText, runSource)) {
          await this.scheduleAuthoritativeTaskRunCompletion(taskRow, run);
        } else if (authoritativeAgentRunFailed(runSource) && substantiveTerminalErrorReply(replyText, runSource)) {
          await this.failTaskRunDispatch(target.taskId, {
            toReview: true,
            errorMessage: replyText.slice(0, 500) || `Agent run ${runSource.status}`,
            runId: run.id,
          });
        }
      } else if (agentTurnMayCompleteWorkflow(replyText, runSource)) {
        await this.applySubprojectParentRun(target.projectId, run);
        await this.applyRootProjectRun(target.projectId, run);
      }
    }
  }

  private async applyRootProjectRun(projectId: string, run: CursorRun): Promise<void> {
    const project = await this.repo.getProject(projectId);
    if (!project || project.parent_task_id || project.parent_project_id) return;
    if (project.latest_run_id !== run.id || run.status !== 'FINISHED') return;
    if (rootProjectStatus(project) !== 'DOING') return;
    const messages = await this.repo.listProjectMessages(projectId);
    const assistant = messages.find((message) => message.role === 'assistant' && message.run_id === run.id);
    const assistantText = assistant?.content ?? await this.assistantText(project.cursor_agent_id!, run);
    if (!isWorkflowTerminalAgentReply(assistantText, run)) return;
    const user = messages.find((message) => message.run_id === run.id && message.role === 'user');
    if (user?.intent === 'release_version_bump') {
      const doc = await this.repo.readTaskGraphsDocument(projectId);
      const docGit = doc?.git ?? null;
      if (!isProjectWorkingBranchConfigured(project, docGit)) {
        const reply = await this.assistantText(project.cursor_agent_id!, run);
        const branch = await resolveProjectWorkingBranchAfterVersionBump({
          project,
          docGit,
          replyText: reply,
          run,
        });
        project.release_version_branch = branch;
        if ((project.task_graphs_format_version ?? 0) >= TASK_GRAPHS_FORMAT_VERSION) {
          try {
            await this.syncTaskGraphsToGitMirror(projectId);
          } catch {
            // Non-fatal when git sync is unavailable.
          }
        }
      }
    }
    applyProjectStatusTransition(project, 'REVIEW', 'agent_finished');
    project.updated_at = this.now();
    await this.repo.saveProject(project);
  }

  private async importReferencedRuns(
    target: { scope: 'task'; projectId: string; taskId: string },
  ): Promise<void> {
    const existing = await this.repo.listTaskMessages(target.taskId);
    const pending = existing.filter((message) => message.role === 'user'
      && message.run_id
      && message.cursor_agent_id
      && !existing.some((item) => item.role === 'assistant' && item.run_id === message.run_id));
    for (const message of pending) {
      const agentId = message.cursor_agent_id;
      const runId = message.run_id;
      if (!agentId || !runId) continue;
      let run: CursorRun;
      try {
        run = await this.cursor.getRun(agentId, runId);
      } catch {
        continue;
      }
      if (!TERMINAL_RUN.has(run.status)) continue;
      const resolved = await this.resolveTerminalRun(agentId, run);
      const content = await this.assistantText(agentId, resolved);
      const assistant = existing.find((item) => item.role === 'assistant' && item.run_id === resolved.id);
      if (!assistant) {
        existing.push(await this.record({
          scope: 'task',
          project_id: target.projectId,
          task_id: target.taskId,
          role: 'assistant',
          content,
          run_id: resolved.id,
          intent: message.intent ?? 'chat',
          cursor_agent_id: agentId,
        }));
      } else if (assistant.content !== content && shouldReplaceAssistantText(assistant.content, content)) {
        const saved = { ...assistant, content };
        await this.repo.saveMessage(saved);
        const index = existing.findIndex((item) => item.message_id === assistant.message_id);
        if (index >= 0) existing[index] = saved;
      }
      const replyText = assistant?.content ?? content;
      const runSource = { ...resolved, status: normalizeAgentRunStatus(resolved.status) };
      const mayApply = (runSource.status === 'FINISHED' && isSubstantiveAgentResponse(replyText, runSource))
        || isWorkflowTerminalAgentReply(replyText, runSource);
      if (!mayApply) continue;
      await this.applyTaskRun(target.taskId, resolved);
    }
  }

  private async syncArtifacts(
    agentId: string,
    target: { scope: 'project'; projectId: string } | { scope: 'task'; projectId: string; taskId: string },
  ): Promise<void> {
    let remote;
    try {
      remote = await this.cursor.listArtifacts(agentId);
    } catch {
      return;
    }
    const ownerId = target.scope === 'project' ? target.projectId : target.taskId;
    const stored = await this.repo.listArtifacts(target.scope, ownerId);
    for (const item of remote) {
      const kind = artifactKind(item.path, item.sizeBytes);
      const previous = stored.find((artifact) => artifact.path === item.path);
      if (previous && previous.updated_at === item.updatedAt && previous.size_bytes === item.sizeBytes) {
        if (kind === 'text' && previous.text) continue;
        if (kind !== 'text' && urlFresh(previous.url_expires_at, this.now())) continue;
      }
      const artifact: ChatArtifact = {
        scope: target.scope,
        project_id: target.projectId,
        task_id: target.scope === 'task' ? target.taskId : undefined,
        path: item.path,
        name: item.path.split('/').filter(Boolean).at(-1) || item.path,
        size_bytes: item.sizeBytes,
        updated_at: item.updatedAt,
        content_type: kind,
      };
      try {
        const download = await this.cursor.downloadArtifact(agentId, item.path);
        if (kind === 'text') artifact.text = await readArtifactText(download.url);
        else {
          artifact.url = download.url;
          artifact.url_expires_at = download.expiresAt;
        }
      } catch {
        if (previous?.text) artifact.text = previous.text;
        if (previous?.url) {
          artifact.url = previous.url;
          artifact.url_expires_at = previous.url_expires_at;
        }
      }
      await this.repo.saveArtifact(artifact);
    }
  }

  private async beginTaskRunDispatch(task: ProjectTask): Promise<void> {
    task.run_dispatch_in_flight = true;
    task.agent_run_error = undefined;
    task.updated_at = this.now();
    await this.repo.saveTask(task);
  }

  private async completeTaskRunDispatch(taskId: string, runId: string): Promise<void> {
    const task = await this.requireTaskById(taskId);
    task.latest_run_id = runId;
    task.run_dispatch_in_flight = false;
    task.updated_at = this.now();
    await this.repo.saveTask(task);
  }

  private async failTaskRunDispatch(
    taskId: string,
    options?: { toReview?: boolean; errorMessage?: string; runId?: string },
  ): Promise<void> {
    const task = await this.repo.getTask(taskId);
    if (!task) return;
    task.run_dispatch_in_flight = false;
    if (options?.errorMessage) {
      task.agent_run_error = {
        run_id: options.runId ?? task.latest_run_id ?? '',
        message: options.errorMessage,
        at: this.now(),
      };
    }
    if (options?.toReview && task.status === 'DOING') {
      applyTaskStatusTransition(task, 'REVIEW', 'manual');
    }
    task.updated_at = this.now();
    await this.repo.saveTask(task);
  }

  private async agentHasNewerNonTerminalRun(agentId: string, runId: string): Promise<boolean> {
    try {
      const runs = await this.cursor.listRuns(agentId);
      for (const candidate of runs) {
        if (candidate.id === runId) continue;
        const status = normalizeAgentRunStatus(candidate.status);
        if (status === 'RUNNING' || status === 'CREATING' || status === 'PENDING') return true;
      }
    } catch {
      // Ignore list failures — treat as no newer run.
    }
    return false;
  }

  private async scheduleAuthoritativeTaskRunCompletion(task: ProjectTask, run: CursorRun): Promise<void> {
    const taskId = task.task_id;
    const agentId = task.cursor_agent_id;
    const runId = run.id;
    if (!agentId || !runId) return;
    const key = `${taskId}:${runId}`;
    const prev = this.pendingRunCompletionTimers.get(key);
    if (prev) clearTimeout(prev);
    const settleMs = battleplanTestSettleMs() ?? AUTHORITATIVE_RUN_SETTLE_MS;
    if (settleMs <= 0) {
      await this.finishAuthoritativeTaskRunCompletion(taskId, agentId, runId);
      return;
    }
    const timer = setTimeout(() => {
      this.pendingRunCompletionTimers.delete(key);
      void this.finishAuthoritativeTaskRunCompletion(taskId, agentId, runId);
    }, settleMs);
    this.pendingRunCompletionTimers.set(key, timer);
  }

  private async finishAuthoritativeTaskRunCompletion(
    taskId: string,
    agentId: string,
    runId: string,
  ): Promise<void> {
    let task = await this.repo.getTask(taskId);
    if (!task || task.latest_run_id !== runId || task.run_dispatch_in_flight) return;
    let run: CursorRun;
    try {
      run = await this.cursor.getRun(agentId, runId);
    } catch {
      return;
    }
    const runStatus = normalizeAgentRunStatus(run.status);
    if (runStatus !== 'FINISHED') return;
    if (await this.agentHasNewerNonTerminalRun(agentId, runId)) {
      if (task.status !== 'DOING' && task.status !== 'REVIEW') return;
      try {
        applyTaskStatusTransition(task, 'DOING', 'execute_or_send');
        task.updated_at = this.now();
        await this.repo.saveTask(task);
      } catch {
        // ignore illegal transition
      }
      return;
    }
    const messages = await this.repo.listTaskMessages(taskId);
    const assistant = messages.find((message) => message.role === 'assistant' && message.run_id === runId);
    const runSource: AgentRunTextSource = { ...run, status: runStatus };
    const assistantText = assistant?.content ?? await this.assistantText(agentId, run);
    const project = await this.requireProject(task.project_id);
    const artifacts = await this.repo.listArtifacts('task', taskId);
    const shouldAutoBuild = orchestrationShouldAutoExecutePlanBuild({
      orchestrationRunning: project.graph_orchestration?.status === 'running',
      messages,
      taskId,
      taskStatus: task.status,
      latestAgentRun: runSource,
      artifacts,
    });
    if (!shouldAutoBuild && !authoritativeWorkflowMayComplete(assistantText, runSource)) return;
    await this.applyTaskRun(taskId, { ...run, status: runStatus });
  }

  async clearAgentRunError(taskId: string): Promise<ProjectTask> {
    const task = await this.requireTaskById(taskId);
    task.agent_run_error = undefined;
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    return task;
  }

  private async applyTaskRun(taskId: string, run: CursorRun): Promise<void> {
    const runStatus = normalizeAgentRunStatus(run.status);
    let task = await this.repo.getTask(taskId);
    if (!task || task.latest_run_id !== run.id || runStatus !== 'FINISHED' || task.run_dispatch_in_flight) return;
    if (task.output_type === 'subproject') return;
    const runSource: AgentRunTextSource = { ...run, status: runStatus };
    const transcript = await this.repo.listTaskMessages(taskId);
    let assistant = transcript.find((message) => message.role === 'assistant' && message.run_id === run.id);
    const replyText = assistant?.content ?? await this.assistantText(task.cursor_agent_id!, run);
    if (isSubstantiveAgentResponse(replyText, runSource)) {
      if (await this.tryCompleteOrchestrationGapAudit(task, replyText, run)) return;
    }
    if (task.status === 'REVIEW' && !task.pending_action) {
      if (assistant && agentTurnMayCompleteWorkflow(assistant.content, runSource)) {
        await this.tryOrchestrationAutoApproveFromReview(task, assistant.content, runSource);
      }
      return;
    }
    if (task.status !== 'DOING' || task.pending_action) return;
    if (!assistant && isSubstantiveAgentResponse(replyText, runSource)) {
      const user = transcript.find((message) => message.role === 'user' && message.run_id === run.id);
      assistant = await this.record({
        scope: 'task',
        project_id: task.project_id,
        task_id: taskId,
        role: 'assistant',
        content: replyText,
        run_id: run.id,
        intent: user?.intent ?? 'chat',
      });
    }
    const project = await this.requireProject(task.project_id);
    const artifacts = await this.repo.listArtifacts('task', taskId);
    const shouldAutoBuild = assistant && orchestrationShouldAutoExecutePlanBuild({
      orchestrationRunning: project.graph_orchestration?.status === 'running',
      messages: transcript,
      taskId,
      taskStatus: task.status,
      latestAgentRun: runSource,
      artifacts,
    });
    if (shouldAutoBuild) {
      this.orchTrace(task.project_id, {
        kind: 'event',
        fn: 'applyTaskRun',
        task_id: taskId,
        orchestration_run_id: project.graph_orchestration?.run_id,
        cursor_agent_id: task.cursor_agent_id,
        cursor_run_id: run.id,
        detail: 'orchestration auto-build (CURSOR_EXECUTE_PLAN_USER_MESSAGE)',
        meta: { mode: 'agent' },
      });
      try {
        this.orchHandoff(task.project_id, 'applyTaskRun', 'sendTaskMessage', 'auto-build', {
          task_id: taskId,
          orchestration_run_id: project.graph_orchestration?.run_id,
        });
        await this.sendTaskMessage(taskId, CURSOR_EXECUTE_PLAN_USER_MESSAGE, { mode: 'agent' });
        return;
      } catch (error) {
        this.orchTrace(task.project_id, {
          kind: 'error',
          fn: 'applyTaskRun',
          task_id: taskId,
          orchestration_run_id: project.graph_orchestration?.run_id,
          detail: `auto-build failed: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }
    if (!assistant || !agentTurnMayCompleteWorkflow(assistant.content, runSource)) return;
    const mergedTurn = mergeAgentTurnText(assistant.content, runSource);
    if (looksLikeGrillingAwaitingHuman(mergedTurn)) return;
    const base = sourceBranch(project);
    const existingOutput = task.output_type === 'code'
      ? await this.repo.getCodeOutput(taskId)
      : await this.repo.getResearchOutput(taskId);
    const token = project.github_pat?.trim();
    const slug = projectRepoSlug(project);
    const branchNames = branchNamesFromRun(run);
    const configuredTaskBranch = storedTaskWorkingBranchRaw(task, project);
    let branch = preferConfiguredTaskWorkingBranch(task, project, existingOutput?.branch);
    if (!configuredTaskBranch && token && slug && branchNames.length > 0) {
      const picked = await pickTaskAgentBranch({
        branchNames,
        preferred: existingOutput?.branch,
        owner: slug.owner,
        repo: slug.repo,
        base,
        token,
      });
      if (picked?.branch && isProjectWorkingBranchDistinct(picked.branch, base)) {
        branch = picked.branch;
      }
    } else if (branchNames.length > 0 && !configuredTaskBranch) {
      const last = branchNames[branchNames.length - 1];
      if (isProjectWorkingBranchDistinct(last, base)) branch = last;
    }
    const branchInfo = pickBranchInfoFromRun(run.git?.branches, branch);
    const resolvedBranch = branch ?? branchInfo?.branch;
    if (resolvedBranch) {
      const shared = {
        task_id: task.task_id,
        repo: normalizeRepoUrl(branchInfo?.repoUrl || project.repo_url || ''),
        branch: resolvedBranch,
        pr_message: (run.result ?? task.title).slice(0, 500),
        pr_link: '',
      };
      let hasChanges = false;
      if (token && slug) {
        try {
          const measured = await measureBranchAhead(slug.owner, slug.repo, base, resolvedBranch, token);
          hasChanges = measured.aheadBy > 0;
        } catch {
          hasChanges = true;
        }
      } else {
        hasChanges = true;
      }
      if (hasChanges) {
        if (task.output_type === 'code') await this.repo.saveCodeOutput(shared);
        else {
          await this.repo.saveResearchOutput({
            ...shared,
            path: `research/${task.project_id}/${task.task_id}/`,
          });
        }
        if (!isTaskWorkingBranchConfigured(task, project)) {
          await this.syncTaskBriefWorkingBranch(task, resolvedBranch);
        }
      }
    }
    const taskBeforeReview = await this.repo.getTask(taskId);
    if (!taskBeforeReview) return;
    if (
      taskBeforeReview.pending_action === 'merge'
      && taskBeforeReview.merge_recovery
      && (taskBeforeReview.merge_recovery.phase === 'syncing'
        || taskBeforeReview.merge_recovery.phase === 'merge_retry')
    ) {
      await this.continueTaskMergeRecovery(taskId, run.id);
      return;
    }
    if (taskBeforeReview.status !== 'DOING' || taskBeforeReview.pending_action) return;
    task = taskBeforeReview;

    let transitionedToReview = false;
    if (task.status === 'DOING') {
      applyTaskStatusTransition(task, 'REVIEW', 'agent_finished');
      transitionedToReview = true;
      if (project.graph_orchestration?.status === 'running') {
        this.orchTrace(task.project_id, {
          kind: 'status',
          fn: 'applyTaskRun',
          task_id: taskId,
          orchestration_run_id: project.graph_orchestration.run_id,
          cursor_run_id: run.id,
          detail: 'DOING → REVIEW',
        });
      }
    }
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    if (transitionedToReview) {
      const saved = await this.repo.getTask(task.task_id);
      if (saved) {
        await this.tryAutoApproveAfterAgentRun(saved, assistant.content, runSource);
      }
    } else {
      const saved = await this.repo.getTask(taskId);
      if (
        saved?.merge_recovery
        && (saved.merge_recovery.phase === 'syncing' || saved.merge_recovery.phase === 'merge_retry')
      ) {
        await this.continueTaskMergeRecovery(taskId, run.id);
      }
    }
  }

  private async tryAutoApproveAfterAgentRun(
    task: ProjectTask,
    assistantContent: string,
    run?: AgentRunTextSource,
  ): Promise<void> {
    const replyBody = mergeAgentTurnText(assistantContent, run);
    if (!agentDeclaresNoHumanReviewNeeded(replyBody)) return;
    if (task.output_type !== 'code' && task.output_type !== 'research') return;
    const fresh = await this.repo.getTask(task.task_id);
    if (!fresh || fresh.status !== 'REVIEW' || fresh.pending_action === 'merge') return;
    const project = await this.requireProject(fresh.project_id);
    const token = project.github_pat?.trim();
    if (!token) return;
    const slug = projectRepoSlug(project);
    if (!slug) return;
    let output = fresh.output_type === 'code'
      ? await this.repo.getCodeOutput(fresh.task_id)
      : await this.repo.getResearchOutput(fresh.task_id);
    let branch = preferConfiguredTaskWorkingBranch(fresh, project, output?.branch);
    if (!branch) {
      try {
        branch = (await this.taskWorkingBranch(fresh, project)).trim();
      } catch {
        return;
      }
    }
    if (!branch) return;
    const preferredBranch = branch;
    if (!output?.branch?.trim() || output.branch.trim() !== preferredBranch) {
      const stub = {
        task_id: fresh.task_id,
        repo: output?.repo?.trim() ? normalizeRepoUrl(output.repo) : normalizeRepoUrl(project.repo_url || ''),
        branch: preferredBranch,
        pr_message: output?.pr_message || fresh.title.slice(0, 500),
        pr_link: output?.pr_link ?? '',
      };
      if (fresh.output_type === 'code') await this.repo.saveCodeOutput(stub);
      else {
        await this.repo.saveResearchOutput({
          ...stub,
          path: (output as TaskResearchOutput | null)?.path
            ?? `research/${fresh.project_id}/${fresh.task_id}/`,
        });
      }
      output = stub;
    }
    const base = sourceBranch(project);
    let measured;
    try {
      measured = await this.measureBranchAheadWithNotFoundRetry(slug.owner, slug.repo, base, branch, token);
    } catch (error) {
      if (isGithubNotFoundError(error)) {
        this.orchTrace(fresh.project_id, {
          kind: 'event',
          fn: 'tryAutoApproveAfterAgentRun',
          task_id: fresh.task_id,
          orchestration_run_id: project.graph_orchestration?.run_id,
          detail: 'GitHub compare not ready for auto-approve (will retry merge once)',
          meta: {
            hint: formatGithubMergeRefsForDiagnostics(slug.owner, slug.repo, base, branch),
          },
        });
      }
      measured = undefined;
    }
    if (measured && measured.aheadBy <= 0 && measured.behindBy <= 0) {
      await this.completeTaskWhenAgentDeclaresNoReviewAndBranchOnSource(
        fresh,
        project,
        output,
        branch,
      );
      return;
    }
    const at = this.now();
    fresh.merge_recovery = initialTaskMergeRecoveryState({
      intent: 'no_human_review',
      sourceBranch: base,
      workingBranch: branch,
      at,
    });
    fresh.updated_at = at;
    await this.repo.saveTask(fresh);
    try {
      await this.executeApproveMerge(fresh.task_id);
    } catch (error) {
      if (
        measured
        && measured.aheadBy <= 0
        && measured.behindBy <= 0
        && agentDeclaresNoHumanReviewNeeded(replyBody)
      ) {
        await this.completeTaskWhenAgentDeclaresNoReviewAndBranchOnSource(
          await this.requireTaskById(fresh.task_id),
          project,
          output,
          branch,
        );
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      const hint = formatGithubMergeRefsForDiagnostics(slug.owner, slug.repo, base, branch);
      this.orchTrace(fresh.project_id, {
        kind: 'error',
        fn: 'tryAutoApproveAfterAgentRun',
        task_id: fresh.task_id,
        orchestration_run_id: project.graph_orchestration?.run_id,
        detail: isGithubNotFoundError(error) ? `${message} — ${hint}` : message,
      });
    }
  }

  private async measureBranchAheadWithNotFoundRetry(
    owner: string,
    repo: string,
    base: string,
    head: string,
    token: string,
  ): Promise<{ aheadBy: number; behindBy: number; status: string; commits: import('../core/github-client').GithubCompareCommit[] }> {
    const delays = [0, 2500, 5000];
    let lastError: unknown;
    for (const delayMs of delays) {
      if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
      try {
        return await measureBranchAhead(owner, repo, base, head, token);
      } catch (error) {
        lastError = error;
        if (!isGithubNotFoundError(error)) throw error;
      }
    }
    throw lastError;
  }

  /** Agent declared NO_HUMAN_REVIEW; working branch matches Source (nothing left to PR). */
  private async completeTaskWhenAgentDeclaresNoReviewAndBranchOnSource(
    task: ProjectTask,
    project: Project,
    output: TaskCodeOutput | TaskResearchOutput | null,
    branch: string,
  ): Promise<void> {
    if (task.status !== 'REVIEW') return;
    const mergedOutput = {
      task_id: task.task_id,
      repo: output?.repo ?? normalizeRepoUrl(project.repo_url || ''),
      branch,
      pr_message: output?.pr_message || task.title,
      pr_link: output?.pr_link ?? '',
    };
    if (task.output_type === 'code') await this.repo.saveCodeOutput(mergedOutput);
    else {
      await this.repo.saveResearchOutput({
        ...mergedOutput,
        path: (output as TaskResearchOutput | null)?.path
          ?? `research/${task.project_id}/${task.task_id}/`,
      });
    }
    task.handoff = buildTaskHandoff({
      summary: mergedOutput.pr_message,
      branch,
      artifacts: mergedOutput.pr_link ? [mergedOutput.pr_link] : [],
      memoryPointerIds: task.context_manifest?.memory_pointer_ids,
      metadata: { output_type: task.output_type, auto_complete: 'no_human_review_branch_on_source' },
      completedAt: this.now(),
    });
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    this.orchTrace(task.project_id, {
      kind: 'event',
      fn: 'completeTaskWhenAgentDeclaresNoReviewAndBranchOnSource',
      task_id: task.task_id,
      orchestration_run_id: project.graph_orchestration?.run_id,
      detail: 'ANALYZE (branch already on Source, no PR merge needed)',
      meta: { branch },
    });
    await this.transitionTaskToAnalyzePhase(task, 'enter_analyze');
  }

  private async applySubprojectParentRun(projectId: string, run: CursorRun): Promise<void> {
    const project = await this.repo.getProject(projectId);
    if (!project?.parent_task_id || project.latest_run_id !== run.id || run.status !== 'FINISHED') return;
    const task = await this.repo.getTask(project.parent_task_id);
    if (!task || task.subproject_id !== projectId || task.output_type !== 'subproject') return;
    if (task.status !== 'DOING') return;
    const messages = await this.repo.listProjectMessages(projectId);
    const assistant = messages.find((message) => message.role === 'assistant' && message.run_id === run.id);
    const content = assistant?.content ?? await this.assistantText(project.cursor_agent_id!, run);
    if (!isWorkflowTerminalAgentReply(content, run)) return;
    applyTaskStatusTransition(task, 'REVIEW', 'agent_finished');
    task.updated_at = this.now();
    await this.repo.saveTask(task);
  }

  private async markSubprojectTaskDoing(project: Project, latestRunId?: string): Promise<void> {
    if (!project.parent_task_id) return;
    const task = await this.repo.getTask(project.parent_task_id);
    if (!task || task.subproject_id !== project.project_id) return;
    if (task.status === 'TODO' || task.status === 'REVIEW') {
      applyTaskStatusTransition(task, 'DOING', 'execute_or_send');
    }
    if (latestRunId) task.latest_run_id = latestRunId;
    task.updated_at = this.now();
    await this.repo.saveTask(task);
  }

  private async collectTaskRunGitBranches(task: ProjectTask): Promise<import('../data/cursor-browser').CursorGitBranch[]> {
    const branches: import('../data/cursor-browser').CursorGitBranch[] = [];
    if (!task.cursor_agent_id) return branches;
    try {
      const runs = await this.cursor.listRuns(task.cursor_agent_id);
      for (const summary of runs) {
        if (!TERMINAL_RUN.has(summary.status)) continue;
        try {
          const run = await this.cursor.getRun(task.cursor_agent_id, summary.id);
          if (run.git?.branches?.length) branches.push(...run.git.branches);
        } catch {
          continue;
        }
      }
    } catch {
      // listRuns unavailable
    }
    return branches;
  }

  private mergeCompareHeadRef(
    branch: string,
    prRepo: RepoSlug,
    fallbackHeadRepo: RepoSlug,
    runBranches: import('../data/cursor-browser').CursorGitBranch[],
  ): string {
    const trimmed = branch.trim();
    const info = runBranches.find((item) => item.branch?.trim() === trimmed);
    const headRepo = repoSlugFromRepoUrl(normalizeRepoUrl(info?.repoUrl || '')) ?? fallbackHeadRepo;
    return formatPullRequestHeadRef(trimmed, headRepo, prRepo);
  }

  private async refreshTaskMergeOutputFromAgent(
    task: ProjectTask,
    project: Project,
    output: TaskCodeOutput | TaskResearchOutput,
  ): Promise<TaskCodeOutput | TaskResearchOutput> {
    const configured = storedTaskWorkingBranchRaw(task, project);
    if (output.branch?.trim()) return output;
    if (configured) {
      const next = { ...output, branch: configured };
      if (task.output_type === 'code') await this.repo.saveCodeOutput(next);
      else await this.repo.saveResearchOutput(next as TaskResearchOutput);
      return next;
    }
    const token = project.github_pat?.trim();
    if (!token || !task.cursor_agent_id) return output;
    const base = resolveTaskMergeBase(project, output, DEFAULT_DEVELOP_BRANCH);
    const { prRepo: baseRepo, headRepo } = resolveApprovePullRequestRepo(project, output);
    const runBranches = await this.collectTaskRunGitBranches(task);
    if (task.latest_run_id) {
      try {
        const run = await this.cursor.getRun(task.cursor_agent_id, task.latest_run_id);
        if (run.git?.branches?.length) runBranches.push(...run.git.branches);
      } catch {
        // use collected branches only
      }
    }
    const compareHead = (branch: string) => this.mergeCompareHeadRef(branch, baseRepo, headRepo, runBranches);
    const branchNames: string[] = [];
    for (const entry of runBranches) {
      if (entry.branch?.trim()) branchNames.push(entry.branch.trim());
    }
    if (output.branch?.trim() && !branchNames.includes(output.branch.trim())) {
      branchNames.push(output.branch.trim());
    }
    if (branchNames.length === 0) return output;
    const picked = await pickTaskAgentBranch({
      branchNames,
      preferred: output.branch,
      owner: baseRepo.owner,
      repo: baseRepo.repo,
      base,
      token,
      compareHead,
    });
    if (!picked?.branch || picked.aheadBy <= 0) return output;
    const branchInfo = pickBranchInfoFromRun(runBranches, picked.branch);
    const repoUrl = normalizeRepoUrl(branchInfo?.repoUrl || output.repo || project.repo_url || '');
    const next = { ...output, branch: picked.branch, repo: repoUrl };
    if (next.branch === output.branch && next.repo === output.repo) return output;
    if (task.output_type === 'code') await this.repo.saveCodeOutput(next);
    else await this.repo.saveResearchOutput(next as TaskResearchOutput);
    if (!isTaskWorkingBranchConfigured(task, project)) {
      await this.syncTaskBriefWorkingBranch(task, next.branch);
    }
    return next;
  }

  private async resolveTaskMergeBranch(
    task: ProjectTask,
    project: Project,
    output: { repo?: string; branch?: string },
    base: string,
    token: string,
    baseRepo: RepoSlug,
    compareHead: (branch: string) => string,
    runBranches: import('../data/cursor-browser').CursorGitBranch[],
  ): Promise<string> {
    const storedBranch = preferConfiguredTaskWorkingBranch(task, project, output.branch) ?? output.branch;
    if (isTaskWorkingBranchConfigured(task, project) && storedBranch?.trim()) {
      const headRef = compareHead(storedBranch.trim());
      const measured = await measureBranchAhead(
        baseRepo.owner,
        baseRepo.repo,
        base,
        headRef,
        token,
      );
      if (measured.aheadBy > 0) return storedBranch.trim();
      throw new Error(
        formatBranchAheadError({
          headLabel: storedBranch.trim(),
          base,
          owner: baseRepo.owner,
          repo: baseRepo.repo,
          aheadBy: measured.aheadBy,
          behindBy: measured.behindBy,
          status: measured.status,
        }),
      );
    }
    if (storedBranch?.trim()) {
      const measured = await measureBranchAhead(
        baseRepo.owner,
        baseRepo.repo,
        base,
        compareHead(storedBranch.trim()),
        token,
      );
      if (measured.aheadBy > 0) return storedBranch.trim();
    }
    const names = new Set<string>();
    if (storedBranch?.trim()) names.add(storedBranch.trim());
    for (const entry of runBranches) {
      if (entry.branch?.trim()) names.add(entry.branch.trim());
    }
    const picked = await pickTaskAgentBranch({
      branchNames: [...names],
      preferred: storedBranch,
      owner: baseRepo.owner,
      repo: baseRepo.repo,
      base,
      token,
      compareHead,
    });
    if (!picked?.branch) throw new Error('This task has no agent branch to merge.');
    if (picked.aheadBy <= 0) {
      const measured = await measureBranchAhead(
        baseRepo.owner,
        baseRepo.repo,
        base,
        compareHead(picked.branch),
        token,
      );
      let baseTip: string | undefined;
      let headTip: string | undefined;
      try {
        const tips = await refreshApproveMergeBranchTips({
          prRepo: baseRepo,
          headRepo: baseRepo,
          base,
          pullRequestHead: compareHead(picked.branch),
          token,
        });
        baseTip = tips[base];
        headTip = tips[compareHead(picked.branch)] ?? tips[picked.branch];
      } catch {
        // branch refresh already failed or branch missing
      }
      throw new Error(formatBranchAheadError({
        headLabel: picked.branch,
        base,
        owner: baseRepo.owner,
        repo: baseRepo.repo,
        aheadBy: measured.aheadBy,
        behindBy: measured.behindBy,
        status: measured.status,
        baseTip,
        headTip,
      }));
    }
    return picked.branch;
  }

  /**
   * Align persisted task workflow status with the live Cursor run for latest_run_id
   * (AgentCommunications polls via listTaskMessages).
   */
  private async reconcileTaskStatusWithLatestAgentRun(
    task: ProjectTask,
    messages: ChatMessage[],
  ): Promise<ProjectTask> {
    if (task.output_type === 'subproject' || !task.cursor_agent_id || !task.latest_run_id) return task;
    if (task.status === 'ABANDONED') return task;
    if (task.status === 'DONE' && !taskHasUnansweredCursorRun(messages, task)) return task;
    if (task.status === 'DOING' && task.pending_action === 'merge') return task;
    const userRun = messages.some(
      (message) => message.scope === 'task'
        && message.task_id === task.task_id
        && message.role === 'user'
        && message.run_id === task.latest_run_id,
    );
    if (!userRun) return task;
    let run: CursorRun;
    try {
      run = await this.cursor.getRun(task.cursor_agent_id, task.latest_run_id);
    } catch {
      return task;
    }
    const assistant = messages.find(
      (message) => message.role === 'assistant'
        && message.run_id === task.latest_run_id
        && message.scope === 'task'
        && message.task_id === task.task_id,
    );
    const runStatus = normalizeAgentRunStatus(run.status);
    const runSource: AgentRunTextSource = { ...run, status: runStatus };
    const assistantText = assistant?.content ?? await this.assistantText(task.cursor_agent_id, run);
    const newerRun = await this.agentHasNewerNonTerminalRun(task.cursor_agent_id, task.latest_run_id);
    const terminalReply = authoritativeWorkflowMayComplete(assistantText, runSource, {
      agentHasNewerNonTerminalRun: newerRun,
    });
    let action = planTaskWorkflowReconcile({
      status: task.status,
      pendingAction: task.pending_action,
      runStatus,
      terminalReply,
    });
    if (
      !terminalReply
      && authoritativeAgentRunFailed(runSource)
      && substantiveTerminalErrorReply(assistantText, runSource)
      && task.status === 'DOING'
    ) {
      await this.failTaskRunDispatch(task.task_id, {
        toReview: true,
        errorMessage: assistantText.slice(0, 500) || `Agent run ${runStatus}`,
        runId: task.latest_run_id,
      });
      return await this.requireTaskById(task.task_id);
    }
    if (
      action === 'none'
      && !terminalReply
      && runStatus === 'FINISHED'
      && task.status === 'DOING'
    ) {
      const project = await this.requireProject(task.project_id);
      const artifacts = await this.repo.listArtifacts('task', task.task_id);
      if (orchestrationShouldAutoExecutePlanBuild({
        orchestrationRunning: project.graph_orchestration?.status === 'running',
        messages,
        taskId: task.task_id,
        taskStatus: task.status,
        latestAgentRun: runSource,
        artifacts,
      })) {
        action = 'apply_finished_run';
      }
    }
    if (action === 'promote_todo_to_doing') {
      try {
        applyTaskStatusTransition(task, 'DOING', 'execute_or_send');
      } catch {
        applyTaskStatusTransition(task, 'DOING', 'manual');
      }
      task.updated_at = this.now();
      await this.repo.saveTask(task);
      return task;
    }
    if (action === 'apply_finished_run') {
      await this.scheduleAuthoritativeTaskRunCompletion(task, { ...run, status: runStatus });
      const updated = await this.repo.getTask(task.task_id);
      return updated ?? task;
    }
    if (
      action === 'none'
      && runStatus === 'FINISHED'
      && task.status === 'REVIEW'
      && !task.pending_action
      && terminalReply
    ) {
      await this.tryOrchestrationAutoApproveFromReview(task, assistantText, runSource);
      const updated = await this.repo.getTask(task.task_id);
      return updated ?? task;
    }
    return task;
  }

  /**
   * Orchestration auto-merge after agent declares no human review. Retried on poll while the
   * task stays REVIEW (e.g. first merge failed with GitHub 404, or applyTaskRun already ran).
   */
  private async tryOrchestrationAutoApproveFromReview(
    task: ProjectTask,
    assistantContent: string,
    run?: AgentRunTextSource,
  ): Promise<void> {
    const project = await this.requireProject(task.project_id);
    if (project.graph_orchestration?.status !== 'running') return;
    const replyBody = mergeAgentTurnText(assistantContent, run);
    if (!agentDeclaresNoHumanReviewNeeded(replyBody)) return;
    await this.tryAutoApproveAfterAgentRun(task, assistantContent, run);
  }

  private markTaskDoingOnAgentChat(task: ProjectTask): void {
    if (task.status === 'ABANDONED' || task.status === 'DOING') return;
    try {
      applyTaskStatusTransition(task, 'DOING', 'execute_or_send');
    } catch {
      applyTaskStatusTransition(task, 'DOING', 'manual');
    }
    task.updated_at = this.now();
  }

  private async markProjectDoingOnAgentChat(project: Project): Promise<void> {
    if (project.parent_task_id) {
      const parentTask = await this.repo.getTask(project.parent_task_id);
      if (parentTask && parentTask.subproject_id === project.project_id) {
        this.markTaskDoingOnAgentChat(parentTask);
        await this.repo.saveTask(parentTask);
      }
      return;
    }
    if (project.parent_project_id) return;
    const status = rootProjectStatus(project);
    if (status === 'DONE' || status === 'ABANDONED' || status === 'DOING') return;
    try {
      applyProjectStatusTransition(project, 'DOING', 'execute_or_send');
    } catch {
      applyProjectStatusTransition(project, 'DOING', 'manual');
    }
    project.updated_at = this.now();
    await this.repo.saveProject(project);
  }

  private async applyStatus(task: ProjectTask, status: TaskStatus, manual: boolean): Promise<void> {
    assertTaskTransition(task.status, status, manual ? 'manual' : 'execute_or_send');
    if (status === 'DOING' && !task.cursor_agent_id && task.output_type !== 'subproject' && !manual) {
      await this.assertDependenciesDone(task);
    }
    if (manual) {
      applyTaskStatusTransition(task, status, 'manual');
    } else {
      applyTaskStatusTransition(task, status, 'execute_or_send');
    }
  }

  private async assertDependenciesDone(task: ProjectTask): Promise<void> {
    const project = await this.requireProject(task.project_id);
    const tasks = await this.repo.listTasks(task.project_id);
    const edges = ensureProjectTaskGraph(project, tasks);
    const orchestrationRunning = project.graph_orchestration?.status === 'running';
    if (!prerequisitesMet(task, tasks, edges, { includeTree: false, excludeCycle: orchestrationRunning })) {
      throw new Error(
        orchestrationRunning
          ? 'Task graph prerequisites are not satisfied (ordering/fork/join upstream tasks must be DONE).'
          : 'Task graph prerequisites are not satisfied (ordering/fork/join/cycle upstream tasks must be DONE, or cycle break must apply).',
      );
    }
  }

  private async guardWorkingBranchSyncedForMerge(input: {
    owner: string;
    repo: string;
    base: string;
    head: string;
    headLabel: string;
    token: string;
    onBehind: () => Promise<void>;
  }): Promise<void> {
    await preflightWorkingBranchForApprove(input);
  }

  private async createPullRequestForApprove(input: {
    owner: string;
    repo: string;
    head: string;
    base: string;
    title: string;
    body?: string;
    token: string;
    headLabel: string;
    onBehind: () => Promise<void>;
  }): Promise<import('../core/github-client').GithubPullRequestRef> {
    try {
      return await createPullRequest({
        owner: input.owner,
        repo: input.repo,
        head: input.head,
        base: input.base,
        title: input.title,
        body: input.body,
        token: input.token,
      });
    } catch (error) {
      if (error instanceof BranchNotSyncedError && !error.message.includes(BRANCH_SYNC_AGENT_SENTINEL)) {
        await input.onBehind();
        throw new BranchNotSyncedError(formatBranchNotSyncedError({
          headLabel: input.headLabel,
          base: input.base,
          owner: input.owner,
          repo: input.repo,
          behindBy: 1,
          agentDispatched: true,
          context: 'approve',
        }));
      }
      throw error;
    }
  }

  private releaseSourceSyncInstructions(source: string, target: string, working: string): string {
    return [
      `Battleplan could not complete Release Changes: \`${source}\` must include the latest \`${target}\` before the release pull request can merge.`,
      `Merge the latest \`${target}\` branch into \`${source}\` on the repository. Work on project working branch \`${working}\` when integrating if needed, then ensure \`${source}\` is updated and pushed.`,
      'Resolve all merge conflicts, commit, and push.',
      'Do not open or merge pull requests; retry Release Changes in Battleplan after the push.',
    ].join('\n\n');
  }

  private async dispatchProjectReleaseSourceSync(
    project: Project,
    source: string,
    target: string,
  ): Promise<void> {
    const working = currentWorkingBranchProject(project);
    const instructions = this.releaseSourceSyncInstructions(source, target, working);
    if (!project.cursor_agent_id) {
      await this.record({
        scope: 'project',
        project_id: project.project_id,
        role: 'user',
        content: instructions,
        intent: 'feedback',
      });
      return;
    }
    const runText = wrapAgentRunPromptForProject(
      instructions,
      { baseBranch: target, agentBranch: working },
      project,
    );
    const run = await this.createCursorRunWithBusySteer(project.cursor_agent_id, {
      text: runText,
      mode: 'agent',
    });
    project.latest_run_id = run.id;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    await this.record({
      scope: 'project',
      project_id: project.project_id,
      role: 'user',
      content: instructions,
      run_id: run.id,
      intent: 'feedback',
    });
  }

  private async dispatchProjectWorkingBranchSync(
    project: Project,
    agentBranch: string,
    baseBranch: string,
  ): Promise<void> {
    const instructions = mergeConflictRecoveryForProject(project, { baseBranch, agentBranch });
    if (!project.cursor_agent_id) {
      await this.record({
        scope: 'project',
        project_id: project.project_id,
        role: 'user',
        content: instructions,
        intent: 'feedback',
      });
      return;
    }
    const runText = wrapAgentRunPromptForProject(instructions, { baseBranch, agentBranch }, project);
    const run = await this.createCursorRunWithBusySteer(project.cursor_agent_id, {
      text: runText,
      mode: 'agent',
    });
    project.latest_run_id = run.id;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    await this.record({
      scope: 'project',
      project_id: project.project_id,
      role: 'user',
      content: instructions,
      run_id: run.id,
      intent: 'feedback',
    });
  }

  private async dispatchMergeConflictRecovery(
    task: ProjectTask,
    agentBranch: string,
    baseBranch: string,
  ): Promise<void> {
    const project = await this.requireProject(task.project_id);
    const instructions = mergeConflictRecoveryForProject(project, { baseBranch, agentBranch });
    if (!task.cursor_agent_id) {
      await this.record({
        scope: 'task',
        project_id: task.project_id,
        task_id: task.task_id,
        role: 'user',
        content: instructions,
        intent: 'feedback',
      });
      return;
    }
    this.markTaskDoingOnAgentChat(task);
    await this.repo.saveTask(task);
    const run = await this.dispatchTaskScopedCursorRun(task, project, instructions, {
      agentId: task.cursor_agent_id!,
      mode: 'agent',
      baseBranch,
      agentBranch,
    });
    task.latest_run_id = run.id;
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    await this.record({
      scope: 'task',
      project_id: task.project_id,
      task_id: task.task_id,
      role: 'user',
      content: instructions,
      run_id: run.id,
      intent: 'feedback',
    });
  }

  private async launchWithFirstMessage(task: ProjectTask, userMessage: string): Promise<ChatMessage> {
    const project = await this.requireProject(task.project_id);
    const orchRunId = project.graph_orchestration?.run_id;
    const orchActive = project.graph_orchestration?.status === 'running';
    const agents = await this.repo.listProjectAgents(task.project_id);
    const codeAgent = findProjectAgent(agents, resolveCodeAgentId(task, project));
    const launch = cursorLaunchFromLibrary(codeAgent, project, this.cursorApiKey());
    const repoUrl = launch.repoUrl;
    if (!repoUrl) throw new Error('Add a repository to the project before starting a task.');
    const base = launch.startingRef?.trim() || agentSyncBaseBranch(project);
    const taskWithBranch = ensureTaskBriefWorkingBranch(task, project);
    const workingBranch = currentWorkingBranchTask(taskWithBranch, project);
    task.brief = taskWithBranch.brief;
    const workflow = inferWorkflowKindFromTask(task);
    const lines = [
      `You are executing a battleplan ${task.output_type} task.`,
      gitPolicyMarkdownBlock(project, { workingBranch, role: 'task' }),
      ...agentBranchPolicyLines({ baseBranch: base, agentBranch: workingBranch }),
      `Repository: ${repoUrl}.`,
    ];
    if (workflow) {
      lines.push(workflowExecutionPreamble(workflow, task, project));
    } else if (task.output_type === 'research') {
      lines.push(
        `Write the research into the git repository under \`${task.repo_path ?? `research/${project.project_id}/${task.task_id}/`}\`.`,
        'Use markdown, JSON, CSV, or YAML, whichever fits the findings.',
        'Do not change application source code.',
      );
      lines.push('When finished, summarize findings and list artifact paths.');
    } else {
      lines.push(
        'Implement the task in code on the agent branch.',
        'When finished, summarize the code changes you committed and name the branch you pushed.',
      );
    }
    if (task.output_type === 'code') {
      lines.push(codeTaskAgentCompletionPolicy());
    }
    lines.push(`Task title: ${task.title}`);
    if (task.brief) {
      lines.push('Task brief:', formatTaskBriefMarkdown(task.brief));
    }
    const tasks = await this.repo.listTasks(task.project_id);
    const edges = graphEdgesForRun(project, tasks);
    const inputDocs = buildInputDocumentsSection(task, tasks, edges);
    if (inputDocs) lines.push(inputDocs);
    const upstream = this.upstreamHandoffMarkdown(task, tasks);
    if (upstream) lines.push(upstream);
    const decisionExtras = await this.decisionPromptExtras(task, project);
    if (decisionExtras.block) lines.push(decisionExtras.block);
    lines.push(DECISION_LEDGER_AGENT_CONTRACT);
    await this.persistTaskDispatchDecisionIds(task, decisionExtras.ids);
    const siblingIds = siblingDependencyIds(task);
    if (siblingIds.length > 0) {
      lines.push(`This task depends on these completed task ids: ${siblingIds.join(', ')}.`);
    }
    lines.push(NO_HUMAN_REVIEW_GRILLING_INSTRUCTION);
    const dar = joinDarSections(await collectTaskDarSections(task, this.darLookup()));
    const firstChat = joinDarSections([dar, userMessage]);
    const fullPrompt = joinDarSections([lines.join('\n\n'), firstChat]);
    const runMode = resolveTaskCursorRunMode(task, project, launch.mode);
    if (orchActive) {
      this.orchTrace(task.project_id, {
        kind: 'cursor',
        fn: 'launchWithFirstMessage',
        task_id: task.task_id,
        orchestration_run_id: orchRunId,
        detail: 'cursor.createAgent',
        meta: {
          mode: runMode,
          repoUrl,
          startingRef: base,
          workingBranch,
          user_message_preview: truncateTraceText(userMessage),
          system_prompt_preview: truncateTraceText(lines.join('\n\n'), 400),
        },
      });
    }
    const created = await this.cursor.createAgent({
      prompt: fullPrompt,
      name: task.title,
      mode: runMode,
      repoUrl,
      startingRef: base,
      autoCreatePr: false,
      envVars: launch.envVars,
      apiKey: launch.apiKey,
    });
    if (codeAgent) await this.bumpAgentUsage(project.project_id, codeAgent.agent_id);
    task.cursor_agent_id = created.agent.id;
    task.cursor_chat_link = created.agent.url;
    task.latest_run_id = created.run.id;
    if (task.cursor_use_plan_mode === undefined) {
      task.cursor_use_plan_mode = runMode === 'plan';
    }
    const previousStatus = task.status;
    applyTaskStatusTransition(task, 'DOING', 'execute_or_send');
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    if (orchActive) {
      this.orchTrace(task.project_id, {
        kind: 'status',
        fn: 'launchWithFirstMessage',
        task_id: task.task_id,
        orchestration_run_id: orchRunId,
        cursor_agent_id: created.agent.id,
        cursor_run_id: created.run.id,
        detail: `${previousStatus} → DOING`,
        meta: { task: summarizeTaskForOrchestrationTrace(task) },
      });
    }
    return this.record({
      scope: 'task',
      project_id: task.project_id,
      task_id: task.task_id,
      role: 'user',
      content: userMessage,
      run_id: created.run.id,
      intent: 'chat',
      cursor_run_mode: runMode,
    });
  }

  private async seedAgentLibraryForProject(projectId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    const agents = await this.repo.listProjectAgents(projectId);
    const tasks = await this.repo.listTasks(projectId);
    const migrated = migrateAgentLibrary({
      project,
      agents,
      tasks,
      now: this.now(),
      newId: this.newId,
    });
    if (!migrated.changed) return;
    await this.repo.saveProject(migrated.project);
    await this.repo.saveProjectAgents(projectId, migrated.agents);
    if (migrated.tasks !== tasks) {
      await this.repo.saveTasks(migrated.tasks);
    }
  }

  private async bumpAgentUsage(projectId: string, agentId: string, tokens?: number): Promise<void> {
    const ledger = await this.repo.getAgentUsageLedger(projectId);
    const next = recordAgentUsageEntry(ledger, agentId, { tokens, now: this.now() });
    await this.repo.saveAgentUsageLedger(projectId, next);
  }

  private async launchResearchLibraryFirstMessage(
    task: ProjectTask,
    project: Project,
    agent: import('../core/models').ProjectAgent,
    userMessage: string,
  ): Promise<ChatMessage> {
    return this.sendResearchLibraryMessage(task, project, agent, userMessage, 'chat', { isFirstExecute: true });
  }

  private async sendResearchLibraryMessage(
    task: ProjectTask,
    project: Project,
    agent: import('../core/models').ProjectAgent,
    userMessage: string,
    intent: ChatMessage['intent'],
    options?: { isFirstExecute?: boolean },
  ): Promise<ChatMessage> {
    this.markTaskDoingOnAgentChat(task);
    const dar = joinDarSections(await collectTaskDarSections(task, this.darLookup()));
    const briefSection = task.brief ? formatTaskBriefMarkdown(task.brief) : '';
    const workflow = inferWorkflowKindFromTask(task);
    const workflowSection = workflow ? workflowExecutionPreamble(workflow, task, project) : '';
    const systemPrompt = joinDarSections([
      optionString(agent.options, 'system_prompt'),
      workflowSection,
      dar,
      briefSection,
    ]);
    const prior = await this.repo.listTaskMessages(task.task_id);
    const turns = researchTurnsFromMessages(prior);
    const restart = shouldRestartBrainstormSession(task, project);
    const roundNote = options?.isFirstExecute
      ? undefined
      : workflowUserMessagePreamble(task, project, { restartBrainstormSession: restart });
    const content = options?.isFirstExecute
      ? joinDarSections([dar, briefSection, userMessage])
      : joinDarSections([roundNote, userMessage].filter(Boolean) as string[]);
    turns.push({ role: 'user', content });
    try {
      const result = await sendResearchAgentChat(agent, turns, systemPrompt);
      await this.bumpAgentUsage(project.project_id, agent.agent_id, result.usage.totalTokens);
      const userRecord = await this.record({
        scope: 'task',
        project_id: task.project_id,
        task_id: task.task_id,
        role: 'user',
        content: userMessage,
        intent,
      });
      await this.record({
        scope: 'task',
        project_id: task.project_id,
        task_id: task.task_id,
        role: 'assistant',
        content: result.assistantText,
        intent,
      });
      if (task.status === 'DOING') {
        applyTaskStatusTransition(task, 'REVIEW', 'agent_finished');
      }
      task.updated_at = this.now();
      await this.repo.saveTask(task);
      return userRecord;
    } catch (error) {
      if (!isTransientOperationError(error) && task.status === 'DOING') {
        applyTaskStatusTransition(task, 'REVIEW', 'manual');
        task.updated_at = this.now();
        await this.repo.saveTask(task);
      }
      throw error;
    }
  }

  private darLookup() {
    return {
      getProject: (projectId: string) => this.repo.getProject(projectId),
      getTask: (taskId: string) => this.repo.getTask(taskId),
      listTasks: (projectId: string) => this.repo.listTasks(projectId),
    };
  }

  private async createNestedProject(
    rootProjectId: string,
    input: { title: string; parentTaskId?: string },
  ): Promise<Project> {
    const root = await this.requireProject(rootProjectId);
    const timestamp = this.now();
    const nested: Project = {
      project_id: this.newId(),
      title: input.title,
      initial_prompt: '',
      cursor_chat_link: '',
      parent_project_id: rootProjectId,
      parent_task_id: input.parentTaskId,
      subproject_ids: [],
      repo_url: root.repo_url,
      starting_ref: root.starting_ref,
      created_at: timestamp,
      updated_at: timestamp,
    };
    await this.repo.saveProject(nested);
    return nested;
  }

  private async attachSubproject(
    parentProjectId: string,
    subprojectId: string,
    attachTo: { kind: 'project' } | { kind: 'task'; taskId: string },
  ): Promise<void> {
    const parentProject = await this.requireProject(parentProjectId);
    const projectIds = new Set(parentProject.subproject_ids ?? []);
    projectIds.add(subprojectId);
    parentProject.subproject_ids = [...projectIds];
    parentProject.updated_at = this.now();
    await this.repo.saveProject(parentProject);
    if (attachTo.kind === 'task') {
      const parentTask = await this.requireTask(parentProjectId, attachTo.taskId);
      const taskIds = new Set(parentTask.subproject_ids ?? []);
      taskIds.add(subprojectId);
      parentTask.subproject_ids = [...taskIds];
      parentTask.updated_at = this.now();
      await this.repo.saveTask(parentTask);
    }
  }

  private async cascadeAbandonChildren(projectId: string, parent: ProjectTask): Promise<void> {
    const tasks = await this.repo.listTasks(projectId);
    const byId = new Map(tasks.map((item) => [item.task_id, item]));
    for (const childId of normalChildIds(parent, byId)) {
      const child = byId.get(childId);
      if (!child || child.status === 'ABANDONED') continue;
      child.status = 'ABANDONED';
      child.pending_action = undefined;
      child.updated_at = this.now();
      await this.repo.saveTask(child);
      await this.repo.saveMessage(this.taskNote(child, 'Status: ABANDONED (parent task abandoned).'));
      await this.cascadeAbandonChildren(projectId, child);
    }
  }

  private taskNote(task: ProjectTask, content: string): ChatMessage {
    return {
      message_id: this.newId(),
      scope: 'task',
      project_id: task.project_id,
      task_id: task.task_id,
      role: 'change',
      content,
      created_at: this.now(),
      intent: 'chat',
    };
  }

  private async resolveTerminalRun(agentId: string, summary: CursorRun): Promise<CursorRun> {
    if (!TERMINAL_RUN.has(summary.status)) return summary;
    const detailed = summary.result?.trim() ? summary : await this.cursor.getRun(agentId, summary.id);
    if (detailed.result?.trim()) return detailed;
    const streamed = await this.cursor.streamRunText(agentId, summary.id);
    return streamed ? { ...detailed, result: streamed } : detailed;
  }

  private async assistantText(agentId: string, run: CursorRun): Promise<string> {
    const result = run.result?.trim();
    if (result) return result;
    if (run.status === 'FINISHED') return ASSISTANT_PLACEHOLDER;
    return `The agent run ended (${run.status}).`;
  }

  private gapAuditState(run: GraphOrchestrationRunState): OrchestrationGapAuditState {
    return run.gap_audit ?? {
      auto_gap_audit_enabled: true,
      auto_gap_audit_cadence_completions: 1,
      auto_gap_audit_max_amendments_per_run: 25,
      auto_gap_audit_max_runs_per_orchestration: 200,
      auto_gap_audit_max_new_tasks_per_audit: DEFAULT_GAP_AUDIT_MAX_NEW_TASKS_PER_AUDIT,
      auto_gap_audit_notify: 'notice',
      completions_since_last_audit: 0,
      audits_started: 0,
      amendment_log: [],
    };
  }

  private async scheduleOrchestrationGapAuditAfterCompletions(
    projectId: string,
    triggerTaskIds: string[],
  ): Promise<void> {
    const project = await this.requireProject(projectId);
    const run = project.graph_orchestration;
    if (!run) return;
    const gap = this.gapAuditState(run);
    if (!gap.auto_gap_audit_enabled) return;
    gap.completions_since_last_audit += triggerTaskIds.length;
    const tasks = await this.listTasks(projectId);
    const host = resolveGapAuditHostTask(project, tasks, run);
    const graphKey = host ? gapAuditGraphKeyForHost(host) : 'project';
    if (host && gapAuditInFlightForGraph(gap, graphKey)) {
      const queue = [...(gap.gap_audit_queue ?? []), { graph_key: graphKey, trigger_task_ids: triggerTaskIds }];
      gap.gap_audit_queue = queue;
      gap.deferred_after_in_flight = true;
      project.graph_orchestration = { ...run, gap_audit: gap, updated_at: this.now() };
      await this.repo.saveProject(project);
      return;
    }
    if (gap.audits_started >= gap.auto_gap_audit_max_runs_per_orchestration) return;
    if (gap.completions_since_last_audit < gap.auto_gap_audit_cadence_completions) {
      project.graph_orchestration = { ...run, gap_audit: gap, updated_at: this.now() };
      await this.repo.saveProject(project);
      return;
    }
    await this.runOrchestrationGapAudit(projectId, triggerTaskIds, gap);
  }

  private buildOrchestrationGapAuditAppendix(
    project: Project,
    tasks: ProjectTask[],
    run: GraphOrchestrationRunState,
    triggerTaskIds: string[],
  ): string {
    const scope = orchestrationScopeForRun(run, tasks);
    const scoped = tasksInOrchestrationScope(tasks, scope);
    const done = scoped.filter((t) => t.status === 'DONE' || t.status === 'ABANDONED');
    const lines = [
      '### Orchestration context',
      `Scope task ids (${scope.size}): ${[...scope].slice(0, 40).join(', ')}${scope.size > 40 ? '…' : ''}`,
      `Just finished: ${triggerTaskIds.join(', ')}`,
      `Active / in-flight: ${run.active_task_ids.join(', ') || '(none)'}`,
      '',
      'Completed scoped tasks:',
      ...done.slice(0, 30).map((t) => `- ${t.task_id} | ${t.title} | ${t.status} | graph ${t.graph_id ?? '(ungrouped)'}`),
    ];
    return lines.join('\n');
  }

  private async runOrchestrationGapAudit(
    projectId: string,
    triggerTaskIds: string[],
    gapInput: OrchestrationGapAuditState,
    options?: { analyzePhase?: boolean },
  ): Promise<void> {
    const project = await this.requireProject(projectId);
    const run = project.graph_orchestration;
    if (!run) return;
    const tasks = await this.listTasks(projectId);
    const edges = graphEdgesForRun(project, tasks);
    const triggerTaskId = triggerTaskIds[0] ?? '';
    const analyzeScope = options?.analyzePhase && triggerTaskId
      ? buildAnalyzePhaseGapAuditScope(project, tasks, edges, run, triggerTaskId)
      : null;
    const host = analyzeScope?.host ?? resolveGapAuditHostTask(project, tasks, run);
    if (!host) {
      this.orchTrace(projectId, {
        kind: 'event',
        fn: 'runOrchestrationGapAudit',
        orchestration_run_id: run.run_id,
        detail: 'no_host',
      });
      for (const taskId of triggerTaskIds) {
        await this.tryFinishTaskAnalyzePhase(projectId, taskId);
      }
      return;
    }
    try {
      await this.syncTaskGraphsToGitMirror(projectId);
    } catch {
      // continue with local mirror
    }
    const auditId = this.newId();
    let gap = { ...gapInput };
    gap.completions_since_last_audit = 0;
    gap.audits_started += 1;
    const graphKey = gapAuditGraphKeyForHost(host);
    const inFlightEntry = {
      audit_id: auditId,
      host_task_id: host.task_id,
      started_at: this.now(),
      trigger_task_ids: triggerTaskIds,
      graph_key: graphKey,
      analyze_phase: analyzeScope ? persistAnalyzePhaseGapAuditScope(analyzeScope) : undefined,
    };
    gap = setGapAuditInFlightForGraph(gap, graphKey, inFlightEntry);
    let nextRun = appendOrchestrationTransition(run, 'gap_audit_start', {
      detail: auditId,
      to_task_id: host.task_id,
    });
    nextRun = { ...nextRun, gap_audit: gap, updated_at: this.now() };
    project.graph_orchestration = nextRun;
    await this.repo.saveProject(project);
    this.touchWorkspace(projectId, ['project', 'orchestration', 'needs_attention']);
    const appendix = this.buildOrchestrationGapAuditAppendix(project, tasks, run, triggerTaskIds);
    const ledger = await readDecisionLedgerEntries(this.repo, projectId);
    const ledgerBlock = ledger.filter((e) => e.status === 'active').slice(0, 50).map(
      (e) => `- ${e.decision_id}: ${e.chosen_option}`,
    ).join('\n');
    const orchestrationAppendix = [appendix, ledgerBlock ? `Active decisions:\n${ledgerBlock}` : ''].filter(Boolean).join('\n\n');
    const prompt = analyzeScope
      ? buildAnalyzePhaseOrchestrationGapAuditMarkdown({
        gitTaskGraphsPath: battleplanTaskGraphsGitRelativePath(projectId),
        sourceBranch: sourceBranch(project),
        graphRootTaskId: analyzeScope.graphRoot.task_id,
        triggerTaskId: analyzeScope.triggerTaskId,
        changeableTaskLines: analyzeScope.searchTaskIds
          .map((id) => tasks.find((t) => t.task_id === id))
          .filter((t): t is ProjectTask => Boolean(t))
          .filter((t) => analyzeScope.amendTaskIds.includes(t.task_id))
          .map((t) => formatAnalyzePhaseTaskAuditLine(t, {
            downstreamOfTrigger: analyzeScope.downstreamOfTriggerIds.has(t.task_id),
            amendEligible: true,
          }))
          .join('\n'),
        completedTaskLines: analyzeScope.completedTaskIds
          .map((id) => tasks.find((t) => t.task_id === id))
          .filter((t): t is ProjectTask => Boolean(t))
          .map((t) => formatAnalyzePhaseTaskAuditLine(t, {
            downstreamOfTrigger: analyzeScope.downstreamOfTriggerIds.has(t.task_id),
            amendEligible: false,
          }))
          .join('\n'),
        orchestrationAppendix,
      })
      : (() => {
        const { searchGraphIds, amendGraphIds } = gapAuditPartitionsForOrchestration(project, tasks, run, host);
        return buildOrchestrationScopedGapAuditMarkdown({
          gitTaskGraphsPath: battleplanTaskGraphsGitRelativePath(projectId),
          sourceBranch: sourceBranch(project),
          searchGraphIds,
          amendGraphIds,
          orchestrationAppendix,
        });
      })();
    try {
      await this.sendOrchestrationGapAuditMessage(host, prompt);
    } catch (error) {
      gap = clearGapAuditInFlightForGraph(gap, graphKey);
      project.graph_orchestration = {
        ...nextRun,
        gap_audit: gap,
        updated_at: this.now(),
      };
      await this.repo.saveProject(project);
      this.orchTrace(projectId, {
        kind: 'error',
        fn: 'runOrchestrationGapAudit',
        orchestration_run_id: run.run_id,
        detail: error instanceof Error ? error.message : String(error),
      });
      for (const taskId of triggerTaskIds) {
        await this.tryFinishTaskAnalyzePhase(projectId, taskId);
      }
    }
  }

  private async sendOrchestrationGapAuditMessage(host: ProjectTask, prompt: string): Promise<void> {
    const text = prompt.trim();
    if (!text) return;
    const taskId = host.task_id;
    const project = await this.requireProject(host.project_id);
    let active = await this.requireTaskById(taskId);
    if (!active.cursor_agent_id && project.cursor_agent_id) {
      active.cursor_agent_id = project.cursor_agent_id;
      if (!active.cursor_chat_link && project.cursor_chat_link) {
        active.cursor_chat_link = project.cursor_chat_link;
      }
      await this.repo.saveTask(active);
    }
    if (!active.cursor_agent_id) {
      throw new Error('Gap audit host has no Cursor agent; execute the host task first.');
    }
    await this.seedAgentLibraryForProject(active.project_id);
    const agents = await this.repo.listProjectAgents(active.project_id);
    const codeAgent = findProjectAgent(agents, resolveCodeAgentId(active, project));
    const launch = cursorLaunchFromLibrary(codeAgent, project, this.cursorApiKey());
    const agentId = active.cursor_agent_id;
    const hasActiveRun = await this.cursorAgentHasActiveRun(agentId);
    const baseBranch = launch.startingRef?.trim() || agentSyncBaseBranch(project);
    const agentBranch = await this.taskWorkingBranch(active, project);
    const run = await this.dispatchTaskScopedCursorRun(active, project, text, {
      agentId,
      mode: 'agent',
      delivery: hasActiveRun ? 'steer' : undefined,
      apiKey: launch.apiKey,
      baseBranch,
      agentBranch,
    });
    active.latest_run_id = run.id;
    active.updated_at = this.now();
    await this.repo.saveTask(active);
    await this.record({
      scope: 'task',
      project_id: active.project_id,
      task_id: taskId,
      role: 'user',
      content: text,
      run_id: run.id,
      intent: 'orchestration_gap_audit',
      cursor_agent_id: agentId,
    });
  }

  private async tryCompleteOrchestrationGapAudit(
    task: ProjectTask,
    replyText: string,
    run: CursorRun,
  ): Promise<boolean> {
    const project = await this.requireProject(task.project_id);
    const orch = project.graph_orchestration;
    const inFlight = orch?.gap_audit?.in_flight;
    if (!inFlight || inFlight.host_task_id !== task.task_id) return false;
    const user = (await this.repo.listTaskMessages(task.task_id)).find(
      (m) => m.run_id === run.id && m.role === 'user',
    );
    if (user?.intent !== 'orchestration_gap_audit') return false;
    await this.onOrchestrationGapAuditReply(project.project_id, inFlight.audit_id, replyText, inFlight.trigger_task_ids);
    return true;
  }

  private async onOrchestrationGapAuditReply(
    projectId: string,
    auditId: string,
    replyText: string,
    triggerTaskIds: string[],
  ): Promise<void> {
    const project = await this.requireProject(projectId);
    const run = project.graph_orchestration;
    if (!run?.gap_audit) return;
    let gap = { ...run.gap_audit };
    const parsed = tryParseOrchestrationGapAuditBlocks(replyText);
    const tasks = await this.listTasks(projectId);
    const edges = graphEdgesForRun(project, tasks);
    const scope = orchestrationScopeForRun(run, tasks);
    const autoProposal = parsed.autoAmendments;
    const structuralProposal = parsed.structuralProposal;
    let autoCount = 0;
    let structuralCount = 0;
    const analyzePersisted = gap.in_flight?.analyze_phase;
    if (autoProposal?.ops.length) {
      let classified = classifyGraphDeltaOps(autoProposal, tasks, edges, scope);
      if (analyzePersisted) {
        classified = enforceAnalyzePhaseAmendRules(
          classified,
          tasks,
          new Set(analyzePersisted.amend_task_ids),
        );
      }
      autoCount = await this.applyOrchestrationAutoAmendments(
        project,
        run,
        gap,
        classified.autoAmendments,
        autoProposal,
        auditId,
        triggerTaskIds,
      );
      if (classified.structuralOps.length) {
        const extra = buildStructuralProposal(classified.structuralOps, autoProposal);
        await this.queueStructuralGapAuditProposal(project, gap, extra, auditId, replyText);
        structuralCount = extra.ops.length;
      }
    }
    if (structuralProposal?.ops.length) {
      await this.queueStructuralGapAuditProposal(project, gap, structuralProposal, auditId, replyText);
      structuralCount += structuralProposal.ops.length;
    }
    gap.consecutive_empty_amendments = autoCount + structuralCount === 0
      ? (gap.consecutive_empty_amendments ?? 0) + 1
      : 0;
    const deferred = gap.deferred_after_in_flight;
    const completedGraphKey = gap.in_flight?.graph_key
      ?? tasks.find((t) => triggerTaskIds.includes(t.task_id))?.graph_id?.trim()
      ?? triggerTaskIds[0]
      ?? 'project';
    gap = clearGapAuditInFlightForGraph(gap, completedGraphKey);
    gap.deferred_after_in_flight = false;
    let nextRun = appendOrchestrationTransition(run, 'gap_audit_complete', {
      detail: `${auditId} auto=${autoCount} structural=${structuralCount}`,
    });
    nextRun = { ...nextRun, gap_audit: gap, updated_at: this.now() };
    project.graph_orchestration = nextRun;
    const graphKey = tasks.find((t) => triggerTaskIds.includes(t.task_id))?.graph_id?.trim()
      ?? run.root_task_id
      ?? 'project';
    const analyzePhase = Boolean(analyzePersisted);
    let outcome: GapAuditHistoryOutcome = 'auto_done';
    if (
      gap.pending_structural?.status === 'pending'
      && gap.pending_structural.audit_id === auditId
    ) {
      outcome = 'awaiting_approval';
    } else {
      const triggersStillAnalyze = triggerTaskIds.some((id) => {
        const row = tasks.find((t) => t.task_id === id);
        return row?.status === 'ANALYZE';
      });
      if (triggersStillAnalyze) outcome = 'awaiting_approval';
    }
    this.appendGapAuditHistory(project, {
      audit_id: auditId,
      at: this.now(),
      trigger_task_ids: triggerTaskIds,
      auto_patch_count: autoCount,
      structural_op_count: structuralCount,
      analyze_phase: analyzePhase,
      outcome,
      graph_key: graphKey,
    }, graphKey);
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    await this.flushTaskGraphsDocument(projectId);
    this.touchWorkspace(projectId, ['project', 'tasks', 'orchestration', 'needs_attention']);
    if (deferred) {
      gap.completions_since_last_audit = Math.max(1, gap.auto_gap_audit_cadence_completions);
      nextRun = { ...nextRun, gap_audit: gap };
      project.graph_orchestration = nextRun;
      await this.repo.saveProject(project);
    }
    await this.finalizeAnalyzePhaseForTriggerTasks(projectId, triggerTaskIds);
    await this.flushDeferredTaskAnalyzeGapAudits(projectId);
    void this.autoDispatchReadyTasks(projectId);
  }

  private appendGapAuditHistory(project: Project, entry: GapAuditHistoryEntry, graphKey = 'project'): void {
    const cap = 500;
    const history = [...(project.gap_audit_history ?? []), entry];
    project.gap_audit_history = history.length > cap ? history.slice(-cap) : history;
    project.gap_audit_history_by_graph = appendGapAuditHistoryForGraph(
      project.gap_audit_history_by_graph,
      graphKey,
      entry,
    );
  }

  private async applyOrchestrationAutoAmendments(
    project: Project,
    run: GraphOrchestrationRunState,
    gap: OrchestrationGapAuditState,
    patches: import('../core/graph-delta-classify').ClassifiedBriefPatch[],
    sourceProposal: GraphDeltaProposal,
    auditId: string,
    triggerTaskIds: string[],
  ): Promise<number> {
    const max = Math.min(
      gap.auto_gap_audit_max_amendments_per_run,
      gap.auto_gap_audit_max_new_tasks_per_audit ?? DEFAULT_GAP_AUDIT_MAX_NEW_TASKS_PER_AUDIT,
    );
    const allowed = patches.slice(0, max);
    const logPatches: GapAuditAmendmentLogEntry['patches'] = [];
    for (const item of allowed) {
      const task = await this.repo.getTask(item.op.task_id);
      if (!task) continue;
      const merged = mergeTaskBriefFields(task.brief ?? emptyTaskBrief(), item.after);
      task.brief = completeTaskBriefForPersist(task, project, merged);
      task.cross_graph_edit_rationale = [
        task.cross_graph_edit_rationale,
        `GAP auto-amend ${auditId}: ${item.fields.join(', ')} (${item.tier})`,
      ].filter(Boolean).join('\n');
      task.updated_at = this.now();
      await this.repo.saveTask(task);
      logPatches.push({
        task_id: task.task_id,
        title: task.title,
        fields_changed: briefFieldDiffs(item.before, item.after),
        before: item.before,
        after: item.after,
        blast_radius_tier: item.tier,
        deterministic_score: item.deterministic_score,
      });
    }
    if (logPatches.length) {
      const entry: GapAuditAmendmentLogEntry = {
        audit_id: auditId,
        at: this.now(),
        trigger_task_ids: triggerTaskIds,
        proposal_id: sourceProposal.proposal_id,
        patches: logPatches,
      };
      gap.amendment_log = [...gap.amendment_log, entry].slice(-100);
    }
    return logPatches.length;
  }

  private async queueStructuralGapAuditProposal(
    project: Project,
    gap: OrchestrationGapAuditState,
    proposal: GraphDeltaProposal,
    auditId: string,
    summaryMarkdown: string,
  ): Promise<void> {
    if (!proposal.ops.length) return;
    const impact = evaluatePlanningImpactGate({
      before: summaryMarkdown.slice(0, 200),
      after: summaryMarkdown,
    });
    const summary = impact.needs_impact_analysis
      ? `${summaryMarkdown.slice(0, 7500)}\n\n(Impact analysis gate: E-review may be required.)`
      : summaryMarkdown.slice(0, 8000);
    if (impact.needs_impact_analysis) {
      project.impact_analysis_attention = {
        status: 'pending',
        summary: 'Gap-audit structural proposal triggered Decision 7 impact analysis gate. Create an E-review sub-branch before merging planning files.',
        at: this.now(),
        source_task_id: project.graph_orchestration?.gap_audit?.in_flight?.trigger_task_ids?.[0],
      };
      project.updated_at = this.now();
      await this.repo.saveProject(project);
    }
    gap.pending_structural = {
      proposal_id: proposal.proposal_id,
      audit_id: auditId,
      created_at: this.now(),
      summary_markdown: summary,
      proposal,
      status: 'pending',
    };
  }

  async approveOrchestrationStructuralProposal(
    projectId: string,
    selectedOpIndexes?: number[],
  ): Promise<void> {
    const project = await this.requireProject(projectId);
    const pending = project.graph_orchestration?.gap_audit?.pending_structural;
    if (!pending || pending.status !== 'pending') {
      throw new Error('No pending structural gap-audit proposal.');
    }
    const indexes = selectedOpIndexes ?? pending.proposal.ops.map((_, i) => i);
    const ops = pending.proposal.ops.filter((_, i) => indexes.includes(i));
    if (!ops.length) {
      const gap = { ...project.graph_orchestration!.gap_audit! };
      gap.pending_structural = { ...pending, status: 'rejected' };
      patchGapAuditHistoryOutcome(project, pending.audit_id, 'rejected');
      project.graph_orchestration = {
        ...project.graph_orchestration!,
        gap_audit: gap,
        updated_at: this.now(),
      };
      project.updated_at = this.now();
      await this.repo.saveProject(project);
      this.touchWorkspace(projectId, ['project', 'orchestration', 'needs_attention']);
      await this.completeAnalyzeTasksAfterStructuralDecision(projectId, pending.audit_id);
      if (project.graph_orchestration?.status === 'running') {
        void this.autoDispatchReadyTasks(projectId);
      }
      return;
    }
    const filtered: GraphDeltaProposal = { ...pending.proposal, ops };
    await this.applyGraphDeltaProposal(projectId, filtered);
    const refreshed = await this.requireProject(projectId);
    const gap = { ...refreshed.graph_orchestration!.gap_audit! };
    gap.pending_structural = undefined;
    refreshed.graph_orchestration = appendOrchestrationTransition(
      { ...refreshed.graph_orchestration!, gap_audit: gap },
      'gap_audit_apply_structural',
      { detail: pending.proposal_id },
    );
    patchGapAuditHistoryOutcome(refreshed, pending.audit_id, 'auto_done');
    refreshed.updated_at = this.now();
    await this.repo.saveProject(refreshed);
    this.touchWorkspace(projectId, ['project', 'tasks', 'orchestration', 'needs_attention']);
    await this.completeAnalyzeTasksAfterStructuralDecision(projectId, pending.audit_id);
    await this.flushDeferredTaskAnalyzeGapAudits(projectId);
    if (refreshed.graph_orchestration?.status === 'running') {
      void this.autoDispatchReadyTasks(projectId);
    }
  }

  async rejectOrchestrationStructuralProposal(projectId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    const pending = project.graph_orchestration?.gap_audit?.pending_structural;
    if (!pending) return;
    const gap = { ...project.graph_orchestration!.gap_audit! };
    gap.pending_structural = { ...pending, status: 'rejected' };
    patchGapAuditHistoryOutcome(project, pending.audit_id, 'rejected');
    project.graph_orchestration = { ...project.graph_orchestration!, gap_audit: gap, updated_at: this.now() };
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    this.touchWorkspace(projectId, ['project', 'orchestration', 'needs_attention']);
    await this.completeAnalyzeTasksAfterStructuralDecision(projectId, pending.audit_id);
    await this.flushDeferredTaskAnalyzeGapAudits(projectId);
    if (project.graph_orchestration?.status === 'running') {
      void this.autoDispatchReadyTasks(projectId);
    }
  }

  async runOnDemandGraphAnalysis(projectId: string, graphId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    const run = project.graph_orchestration;
    if (!run) {
      throw new Error('Start graph orchestration before running analysis.');
    }
    if (!isGapAuditPartitionSelectable(graphId)) {
      throw new Error('Invalid graph id for analysis.');
    }
    const gap = this.gapAuditState(run);
    if (!gap.auto_gap_audit_enabled) {
      throw new Error('Automatic gap audit is disabled for this orchestration run.');
    }
    if (gap.in_flight) {
      throw new Error('A gap audit is already in flight.');
    }
    if (gap.pending_structural?.status === 'pending') {
      throw new Error('Approve or reject the pending structural proposal first.');
    }
    if (gap.audits_started >= gap.auto_gap_audit_max_runs_per_orchestration) {
      throw new Error('Gap audit run cap reached for this orchestration run.');
    }
    const tasks = await this.listTasks(projectId);
    const triggerTaskId = this.resolveOnDemandGraphAnalysisTrigger(project, tasks, run, graphId);
    if (!triggerTaskId) {
      throw new Error('No task found to anchor analysis for this graph.');
    }
    await this.runOrchestrationGapAudit(projectId, [triggerTaskId], gap, { analyzePhase: true });
  }

  private resolveOnDemandGraphAnalysisTrigger(
    project: Project,
    tasks: ProjectTask[],
    run: GraphOrchestrationRunState,
    graphId: string,
  ): string | null {
    const host = resolveGapAuditHostTask(project, tasks, run);
    if (!host) return null;
    const partitions = summarizeTaskGraphPartitions(project, tasks, { brainstormRootTaskId: host.task_id });
    const row = partitions.find((item) => item.graph_id === graphId);
    if (!row) return null;
    const memberIds = new Set(
      tasks
        .filter((task) => (task.graph_id?.trim() || '__ungrouped__') === graphId)
        .map((task) => task.task_id),
    );
    if (row.root_task_id) {
      for (const id of collectSubtreeTaskIds(row.root_task_id, tasks)) memberIds.add(id);
      memberIds.add(row.root_task_id);
    }
    const candidates = tasks.filter((task) => memberIds.has(task.task_id));
    const orchestrationRoot = tasks.find((task) => task.task_id === run.root_task_id);
    if (orchestrationRoot && memberIds.has(orchestrationRoot.task_id)) {
      return orchestrationRoot.task_id;
    }
    const open = candidates.find((task) => task.status !== 'DONE' && task.status !== 'ABANDONED');
    return open?.task_id ?? row.root_task_id ?? candidates[0]?.task_id ?? null;
  }

  async revertOrchestrationGapAuditAmendment(projectId: string, auditId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    const gap = project.graph_orchestration?.gap_audit;
    const entry = gap?.amendment_log.find((row) => row.audit_id === auditId && !row.reverted_at);
    if (!entry) throw new Error('Amendment log entry not found or already reverted.');
    for (const patch of entry.patches) {
      const task = await this.repo.getTask(patch.task_id);
      if (!task) continue;
      task.brief = completeTaskBriefForPersist(task, project, patch.before);
      task.updated_at = this.now();
      await this.repo.saveTask(task);
    }
    entry.reverted_at = this.now();
    project.graph_orchestration = {
      ...project.graph_orchestration!,
      gap_audit: { ...gap!, amendment_log: [...gap!.amendment_log] },
    };
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    await this.flushTaskGraphsDocument(projectId);
    this.touchWorkspace(projectId, ['project', 'tasks', 'orchestration']);
  }

  private async captureAssistantDecisionBlocks(task: ProjectTask, content: string): Promise<void> {
    const project = await this.requireProject(task.project_id);
    const entries = tryParseBattleplanDecisionFromAssistant(content, {
      task,
      decided_by: 'agent',
      at: this.now(),
    });
    if (entries.length) {
      await this.appendProjectDecisionEntries(project, entries);
    }
    void this.promoteTaskLocalDecisionsToLedger(task.project_id, task.task_id);
  }

  private async record(message: Omit<ChatMessage, 'message_id' | 'created_at'>): Promise<ChatMessage> {
    const saved: ChatMessage = { ...message, message_id: this.newId(), created_at: this.now() };
    await this.repo.saveMessage(saved);
    return saved;
  }

  private upstreamHandoffMarkdown(task: ProjectTask, tasks: ProjectTask[]): string {
    const blocks: string[] = [];
    for (const parentId of normalParentIds(task.task_id, tasks)) {
      const parent = tasks.find((item) => item.task_id === parentId);
      const handoff = parent?.handoff;
      if (!handoff?.summary?.trim()) continue;
      blocks.push([
        `Upstream handoff from "${parent!.title}":`,
        handoff.summary,
        handoff.branch ? `branch: ${handoff.branch}` : '',
        handoff.head_sha ? `head_sha: ${handoff.head_sha}` : '',
        handoff.memory_pointer_ids.length ? `memory: ${handoff.memory_pointer_ids.join(', ')}` : '',
      ].filter(Boolean).join('\n'));
    }
    return blocks.join('\n\n');
  }

  private async persistGraphAfterTaskChange(projectId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    const tasks = await this.repo.listTasks(projectId);
    const taskIds = new Set(tasks.map((task) => task.task_id));
    const edges = filterGraphEdgesToTaskIds(canonicalTaskGraphEdges(project, tasks), taskIds);
    validateTaskGraphEdges(edges, taskIds);
    project.task_graph_edges = edges;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    const synced = applyGraphEdgesToLegacyFields(tasks, edges);
    const beforeById = new Map(tasks.map((task) => [task.task_id, task]));
    for (const task of synced) {
      const before = beforeById.get(task.task_id);
      if (!before) continue;
      const depsChanged = before.dependencies.join(',') !== task.dependencies.join(',');
      const siblingsChanged = (before.sibling_dependencies ?? []).join(',') !== (task.sibling_dependencies ?? []).join(',');
      if (!depsChanged && !siblingsChanged) continue;
      task.updated_at = this.now();
      await this.repo.saveTask(task);
    }
    await this.flushTaskGraphsDocument(projectId);
  }

  private async flushTaskGraphsDocument(projectId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    const tasks = await this.repo.listTasks(projectId);
    const existing = await this.repo.readTaskGraphsDocument(projectId);
    await this.repo.writeTaskGraphsDocument(
      projectId,
      buildTaskGraphsDocument(project, tasks, { existingGit: existing?.git }),
    );
  }

  /** Write mindmap pins into task_graphs.json and push when the project uses git-backed graphs. */
  private async persistMindmapCoordsToTaskGraphs(projectId: string): Promise<void> {
    await this.flushTaskGraphsDocument(projectId);
    const project = await this.requireProject(projectId);
    if ((project.task_graphs_format_version ?? 0) < TASK_GRAPHS_FORMAT_VERSION) return;
    try {
      await this.syncTaskGraphsToGitMirror(projectId);
    } catch {
      // Local pins are saved even when git push is unavailable.
    }
  }

  private async autoDispatchReadyTasks(projectId: string): Promise<void> {
    try {
    const project = await this.requireProject(projectId);
    const orchStatus = project.graph_orchestration?.status;
    if (orchStatus !== 'running' && orchStatus !== 'paused') return;
    this.orchTrace(projectId, {
      kind: 'enter',
      fn: 'autoDispatchReadyTasks',
      orchestration_run_id: project.graph_orchestration!.run_id,
    });
    this.orchHandoff(projectId, 'autoDispatchReadyTasks', 'recordOrchestrationCompletions', undefined, {
      orchestration_run_id: project.graph_orchestration!.run_id,
    });
    await this.resumeStaleTaskAnalyzePhases(projectId);
    await this.recordOrchestrationCompletions(projectId);
    const fresh = await this.requireProject(projectId);
    if (orchestrationGlobalDispatchBlocked(fresh)) {
      this.orchTrace(projectId, {
        kind: 'event',
        fn: 'autoDispatchReadyTasks',
        orchestration_run_id: fresh.graph_orchestration!.run_id,
        detail: 'advance skipped (decision conflicts pending)',
      });
      return;
    }
    if (fresh.graph_orchestration?.status !== 'running') return;
    this.orchHandoff(projectId, 'recordOrchestrationCompletions', 'advanceGraphOrchestration', undefined, {
      orchestration_run_id: fresh.graph_orchestration.run_id,
    });
    await this.advanceGraphOrchestration(projectId);
    this.orchTrace(projectId, {
      kind: 'exit',
      fn: 'autoDispatchReadyTasks',
      orchestration_run_id: fresh.graph_orchestration!.run_id,
    });
    } finally {
      this.touchWorkspace(projectId, ['project', 'tasks', 'orchestration', 'needs_attention']);
    }
  }

  private async recordOrchestrationCompletions(projectId: string): Promise<string[]> {
    const project = await this.requireProject(projectId);
    const run = project.graph_orchestration;
    if (!run || (run.status !== 'running' && run.status !== 'paused')) return [];
    const tasks = await this.listTasks(projectId);
    const completed = run.active_task_ids.filter((taskId) => {
      const task = tasks.find((item) => item.task_id === taskId);
      return task?.status === 'DONE' || task?.status === 'ANALYZE';
    });
    if (completed.length === 0) {
      this.orchTrace(projectId, {
        kind: 'event',
        fn: 'recordOrchestrationCompletions',
        orchestration_run_id: run.run_id,
        detail: 'no new completions',
        meta: { active_task_ids: run.active_task_ids },
      });
      return [];
    }
    let next = run;
    for (const taskId of completed) {
      next = appendOrchestrationTransition(next, 'complete', { from_task_id: taskId });
    }
    next = {
      ...next,
      active_task_ids: next.active_task_ids.filter((id) => !completed.includes(id)),
      updated_at: this.now(),
    };
    project.graph_orchestration = next;
    await this.repo.saveProject(project);
    this.orchTrace(projectId, {
      kind: 'event',
      fn: 'recordOrchestrationCompletions',
      orchestration_run_id: next.run_id,
      detail: `completed: ${completed.join(', ')}`,
      meta: { completed, active_task_ids: next.active_task_ids },
    });
    return completed;
  }

  private async readMaxParallelTasksForProject(projectId: string): Promise<number> {
    const config = await this.readProjectScoringConfig(projectId);
    return maxParallelTasksFromScoringConfig(config);
  }

  private async recordOrchestrationDispatchBatch(
    projectId: string,
    batch: ProjectTask[],
    dispatchResults: PromiseSettledResult<void>[],
  ): Promise<void> {
    const freshProject = await this.requireProject(projectId);
    let nextRun = freshProject.graph_orchestration;
    if (!nextRun) return;
    for (let index = 0; index < batch.length; index += 1) {
      const candidate = batch[index]!;
      if (dispatchResults[index]?.status !== 'fulfilled') continue;
      const freshTask = await this.requireTask(projectId, candidate.task_id);
      nextRun = appendOrchestrationTransition(nextRun, 'dispatch', {
        to_task_id: candidate.task_id,
        detail: freshTask.cursor_agent_id ?? freshTask.backend_run_id,
      });
      nextRun = {
        ...nextRun,
        last_agent_runs: [
          ...nextRun.last_agent_runs.filter((item) => item.task_id !== candidate.task_id),
          {
            task_id: candidate.task_id,
            cursor_agent_id: freshTask.cursor_agent_id,
            backend_run_id: freshTask.backend_run_id,
            dispatched_at: this.now(),
          },
        ],
        active_task_ids: [...new Set([...nextRun.active_task_ids, candidate.task_id])],
        updated_at: this.now(),
      };
      this.orchTrace(projectId, {
        kind: 'event',
        fn: 'advanceGraphOrchestration',
        task_id: candidate.task_id,
        orchestration_run_id: nextRun.run_id,
        detail: 'dispatch recorded',
        cursor_agent_id: freshTask.cursor_agent_id,
        meta: { status: freshTask.status },
      });
    }
    nextRun = reconcileRunningTasks(await this.listTasks(projectId), nextRun);
    freshProject.graph_orchestration = nextRun;
    freshProject.updated_at = this.now();
    await this.repo.saveProject(freshProject);
  }

  private async advanceGraphOrchestration(projectId: string): Promise<void> {
    await this.orchestrationProjectMutex.run(projectId, () => this.advanceGraphOrchestrationUnlocked(projectId));
  }

  private async advanceGraphOrchestrationUnlocked(projectId: string): Promise<void> {
    const project = await this.requireProject(projectId);
    let run = project.graph_orchestration;
    if (!run || run.status !== 'running') return;
    if (orchestrationGlobalDispatchBlocked(project)) return;
    this.orchTrace(projectId, {
      kind: 'enter',
      fn: 'advanceGraphOrchestration',
      orchestration_run_id: run.run_id,
      meta: {
        active_task_ids: run.active_task_ids,
        paused_task_ids: run.paused_task_ids,
      },
    });
    const tasks = await this.listTasks(projectId);
    const edges = graphEdgesForRun(project, tasks);
    const scope = orchestrationScopeForRun(run, tasks);
    const scoped = tasksInOrchestrationScope(tasks, scope);
    const dispatchContext = orchestrationDispatchContext(project, tasks, edges, run);
    const maxParallel = await this.readMaxParallelTasksForProject(projectId);
    const executable = orchestrationExecutableTasks(tasks, edges, run, dispatchContext);
    this.orchTrace(projectId, {
      kind: 'event',
      fn: 'advanceGraphOrchestration',
      orchestration_run_id: run.run_id,
      detail: `scoped=${scoped.length} executable=${executable.length}`,
      meta: {
        scoped_summary: scoped.map((t) => ({
          task_id: t.task_id,
          title: t.title,
          status: t.status,
          order: t.order,
        })),
        executable: executable.map(summarizeTaskForOrchestrationTrace),
      },
    });
    if (isOrchestrationRunComplete(tasks, edges, run)) {
      run = appendOrchestrationTransition({ ...run, status: 'completed' }, 'finish', {});
      project.graph_orchestration = run;
      project.updated_at = this.now();
      await this.repo.saveProject(project);
      this.orchTrace(projectId, {
        kind: 'event',
        fn: 'advanceGraphOrchestration',
        orchestration_run_id: run.run_id,
        detail: 'run completed (finish)',
      });
      this.orchTrace(projectId, {
        kind: 'exit',
        fn: 'advanceGraphOrchestration',
        orchestration_run_id: run.run_id,
      });
      return;
    }
    const batch = orchestrationDispatchBatch(tasks, edges, run, {
      maxParallelTasks: maxParallel,
      context: dispatchContext,
    });
    if (batch.length === 0) {
      const blockHints = [...scoped]
        .sort(compareOrchestrationDispatchOrder)
        .slice(0, 8)
        .map((task) => {
          const reason = orchestrationDispatchBlockReason(task, tasks, edges, run!, dispatchContext);
          if (!reason) return null;
          const unmet = orchestrationUnmetDependencies(task, tasks, edges, run!).map((dep) => ({
            from_task_id: dep.from_task_id,
            from_title: dep.from_title,
            from_status: dep.from_status,
            edge_kind: dep.edge_kind,
            block_kind: dep.block_kind,
            needs_approval: dep.needs_approval,
            summary: formatOrchestrationUnmetDependency(dep),
          }));
          return { task_id: task.task_id, title: task.title, reason, unmet_dependencies: unmet };
        })
        .filter((row) => row !== null);
      this.orchTrace(projectId, {
        kind: 'event',
        fn: 'advanceGraphOrchestration',
        orchestration_run_id: run.run_id,
        detail: executable.length > 0 && batch.length === 0
          ? `no dispatch (at parallel limit ${maxParallel})`
          : executable.length === 0
            ? 'no dispatch (no executable tasks)'
            : 'no dispatch',
        meta: { dispatch_block_hints: blockHints, max_parallel: maxParallel },
      });
      this.orchTrace(projectId, {
        kind: 'exit',
        fn: 'advanceGraphOrchestration',
        orchestration_run_id: run.run_id,
        meta: { active_task_ids: run.active_task_ids },
      });
      return;
    }
    for (const candidate of batch) {
      this.orchHandoff(projectId, 'advanceGraphOrchestration', 'executeTask', candidate.title, {
        task_id: candidate.task_id,
        orchestration_run_id: run.run_id,
        meta: { task: summarizeTaskForOrchestrationTrace(candidate) },
      });
      run = {
        ...run,
        active_task_ids: [...new Set([...run.active_task_ids, candidate.task_id])],
        updated_at: this.now(),
      };
    }
    project.graph_orchestration = run;
    project.updated_at = this.now();
    await this.repo.saveProject(project);

    const runId = run.run_id;
    const dispatchResults = await Promise.allSettled(
      batch.map(async (candidate) => {
        try {
          await this.executeTask(candidate.task_id);
        } catch (error) {
          this.orchTrace(projectId, {
            kind: 'error',
            fn: 'advanceGraphOrchestration',
            task_id: candidate.task_id,
            orchestration_run_id: runId,
            detail: error instanceof Error ? error.message : String(error),
          });
          throw error;
        }
      }),
    );
    await this.recordOrchestrationDispatchBatch(projectId, batch, dispatchResults);
    this.orchTrace(projectId, {
      kind: 'exit',
      fn: 'advanceGraphOrchestration',
      orchestration_run_id: runId,
      meta: { batch: batch.map((t) => t.task_id) },
    });
  }

  private async taskWorkingBranch(task: ProjectTask, project: Project): Promise<string> {
    const output = task.output_type === 'code'
      ? await this.repo.getCodeOutput(task.task_id)
      : await this.repo.getResearchOutput(task.task_id);
    return currentWorkingBranchTask(task, project, { codeOutput: output });
  }

  private async syncTaskBriefWorkingBranch(task: ProjectTask, branch: string): Promise<void> {
    const trimmed = branch.trim();
    if (!trimmed) return;
    const project = await this.requireProject(task.project_id);
    const base = sourceBranch(project);
    if (!isProjectWorkingBranchDistinct(trimmed, base)) return;
    if (isTaskWorkingBranchConfigured(task, project)) return;
    if (task.brief?.git?.working_branch?.trim() === trimmed) return;
    const withDefaults = ensureTaskBriefWorkingBranch(task, project);
    task.brief = {
      ...(withDefaults.brief ?? task.brief ?? emptyTaskBrief()),
      git: { working_branch: trimmed },
    };
    task.updated_at = this.now();
    await this.repo.saveTask(task);
  }

  private async maybeUpgradeGitPolicy(
    project: Project,
    tasks: ProjectTask[],
  ): Promise<{ project: Project; tasks: ProjectTask[] }> {
    if ((project.task_graphs_format_version ?? 0) < TASK_GRAPHS_FORMAT_VERSION) {
      return { project, tasks };
    }
    if ((project.task_graphs_format_version ?? 0) >= TASK_GRAPHS_GIT_POLICY_FORMAT_VERSION) {
      return { project, tasks };
    }
    const existing = await this.repo.readTaskGraphsDocument(project.project_id);
    const codeBranches: Record<string, string | undefined> = {};
    for (const row of tasks) {
      const code = await this.repo.getCodeOutput(row.task_id);
      if (code?.branch?.trim()) codeBranches[row.task_id] = code.branch.trim();
    }
    const baseDoc = existing ?? buildTaskGraphsDocument(project, tasks);
    const doc = migrateTaskGraphsDocumentGitPolicy(project, tasks, baseDoc, {
      codeOutputBranchByTaskId: codeBranches,
    });
    const applied = mergeTaskGraphsIntoProject(project, tasks, doc);
    applied.project.task_graphs_format_version = TASK_GRAPHS_GIT_POLICY_FORMAT_VERSION;
    applied.project.updated_at = this.now();
    await this.repo.saveProject(applied.project);
    for (const task of applied.tasks) {
      task.updated_at = this.now();
      await this.repo.saveTask(task);
    }
    await this.repo.writeTaskGraphsDocument(project.project_id, doc);
    return { project: applied.project, tasks: applied.tasks };
  }

  private async ensureTaskBrief(task: ProjectTask): Promise<void> {
    const project = await this.requireProject(task.project_id);
    const next = completeBriefForTask(task, project, task.brief);
    assertTaskBriefReadyForRelease(next);
    const unchanged = task.brief && JSON.stringify(task.brief) === JSON.stringify(next);
    task.brief = next;
    if (!unchanged) {
      task.updated_at = this.now();
      await this.repo.saveTask(task);
    }
  }

  private async requireProject(projectId: string): Promise<Project> {
    const project = await this.repo.getProject(projectId);
    if (!project) throw new Error('Project not found.');
    return project;
  }

  private async requireTask(projectId: string, taskId: string): Promise<ProjectTask> {
    const task = await this.repo.getTask(taskId);
    if (!task || task.project_id !== projectId) throw new Error('Task not found.');
    return task;
  }

  private async requireTaskById(taskId: string): Promise<ProjectTask> {
    const task = await this.repo.getTask(taskId);
    if (!task) throw new Error('Task not found.');
    return task;
  }

  private async runExecuteTask(task: ProjectTask): Promise<ChatMessage> {
    const config = task.execute_config;
    if (!config?.mode) {
      throw new Error('Configure execute mode (script or workflow) before running this task.');
    }
    const project = await this.requireProject(task.project_id);
    const tasks = await this.repo.listTasks(task.project_id);
    const edges = graphEdgesForRun(project, tasks);
    const inputDocs = buildInputDocumentsSection(task, tasks, edges);
    let summary: string;
    if (config.mode === 'script') {
      if (!config.script?.trim()) throw new Error('Script text is required for execute tasks.');
      summary = [
        'Execute task (script mode) — v1 records intent; run the script in your environment or via a future Battleplan runner.',
        inputDocs,
        'Script:',
        config.script.trim(),
      ].filter(Boolean).join('\n\n');
    } else {
      const workflow = project.workflows?.find((w) => w.workflow_id === config.workflow_id);
      if (!workflow) throw new Error('Select a workflow from the project catalog.');
      summary = [
        'Execute task (n8n workflow mode) — trigger on local n8n instance.',
        `Workflow: ${workflow.name} (n8n id: ${workflow.n8n_workflow_id})`,
        `Parameters: ${JSON.stringify(config.workflow_parameters ?? {})}`,
        inputDocs,
      ].filter(Boolean).join('\n\n');
    }
    applyTaskStatusTransition(task, 'DOING', 'execute_or_send');
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    applyTaskStatusTransition(task, 'REVIEW', 'agent_finished');
    task.updated_at = this.now();
    await this.repo.saveTask(task);
    return this.record({
      scope: 'task',
      project_id: task.project_id,
      task_id: task.task_id,
      role: 'assistant',
      content: summary,
      intent: 'chat',
    });
  }

  async registerWorkflow(projectId: string, workflow: N8nWorkflowDefinition): Promise<Project> {
    const project = await this.requireProject(projectId);
    const list = [...(project.workflows ?? [])];
    const index = list.findIndex((w) => w.workflow_id === workflow.workflow_id);
    if (index >= 0) list[index] = workflow;
    else list.push(workflow);
    project.workflows = list;
    project.updated_at = this.now();
    await this.repo.saveProject(project);
    return project;
  }
}

function isAllowedOutputType(value: OutputType): boolean {
  return value === 'code' || value === 'research' || value === 'subproject'
    || value === 'execute' || value === 'add_workflow';
}

function isStatus(value: string): value is TaskStatus {
  return (TASK_STATUSES as readonly string[]).includes(value);
}

function normalizeDrafts(raw: TaskDraft[]): NormalizedDraft[] {
  if (raw.length === 0) throw new Error('The task list is empty.');
  const normalized: NormalizedDraft[] = [];
  raw.forEach((item, index) => {
    const title = item.title?.trim();
    const prompt = item.prompt?.trim();
    if (!title) throw new Error(`Task ${index + 1} title is required.`);
    if (!prompt) throw new Error(`Task ${index + 1} prompt is required.`);
    const types = outputTypesOf(item.output_type, index + 1);
    const depends = item.depends_on ?? [];
    const sequential = item.sequential_with ?? [];
    const meta = {
      node_kind: item.node_kind,
      loop_mode: item.loop_mode,
      brief: item.brief,
      connector_kind: item.connector_kind,
      lifecycle_phase: item.lifecycle_phase,
      repo_path: item.repo_path,
      brief_path: item.brief_path,
      git_paths: item.git_paths,
      discovery_task_slug: item.discovery_task_slug,
      graph_type: item.graph_type,
      research_mode: item.research_mode,
      decision_mode: item.decision_mode,
      discovery_outputs: item.discovery_outputs,
    };
    if (types.length === 1) {
      normalized.push({ title, prompt, output_type: types[0], depends_on: depends, sequential_with: sequential, ...meta });
      return;
    }
    normalized.push({
      title: `${title} (research)`,
      prompt,
      output_type: 'research',
      depends_on: depends,
      sequential_with: [],
      ...meta,
    });
    normalized.push({
      title: `${title} (code)`,
      prompt,
      output_type: 'code',
      depends_on: [...depends, `${title} (research)`],
      sequential_with: sequential,
      ...meta,
    });
  });
  return normalized;
}

function outputTypesOf(value: string, index: number): OutputType[] {
  const tokens = value.split(/[+,/]/).map((item) => item.trim().toLowerCase()).filter(Boolean);
  if (tokens.length === 0) throw new Error(`Task ${index} output_type must be "code" or "research".`);
  const types = new Set<OutputType>();
  for (const token of tokens) {
    if (token === 'both' || token === 'code+research' || token === 'research+code') {
      types.add('research');
      types.add('code');
      continue;
    }
    if (token === 'execute' || token === 'add_workflow' || token === 'subproject') {
      types.add(token);
      continue;
    }
    if (token !== 'code' && token !== 'research') {
      throw new Error(`Task ${index} output_type must be "code", "research", "execute", or "add_workflow".`);
    }
    types.add(token);
  }
  return [...types];
}

function feedbackPrompt(task: ProjectTask, feedback: string, project?: Project | null): string {
  const workflowKind = inferWorkflowKindFromTask(task);
  const restart = project ? shouldRestartBrainstormSession(task, project) : false;
  const workflowNote = project
    ? workflowUserMessagePreamble(task, project, { restartBrainstormSession: restart })
    : workflowFeedbackPreamble(task);
  if (workflowNote) {
    return [
      `The user sent a message on the "${task.title}" ${workflowKind ?? 'workflow'} task.`,
      workflowNote,
      '',
      feedback,
    ].join('\n');
  }
  if (task.output_type === 'code') {
    return [
      `The user reviewed the work for "${task.title}" and sent feedback.`,
      codeTaskFeedbackFollowUp(project ?? null),
      '',
      feedback,
    ].join('\n');
  }
  return [
    `The user reviewed the work for "${task.title}" and sent feedback.`,
    genericTaskFeedbackFollowUp(project ?? null),
    '',
    feedback,
  ].join('\n');
}

function shouldReplaceAssistantText(previous: string, next: string): boolean {
  if (previous === next) return false;
  if (previous === ASSISTANT_PLACEHOLDER) return true;
  if (!previous.trim()) return Boolean(next.trim());
  const prev = previous.trim();
  const nxt = next.trim();
  if (nxt.startsWith(prev)) return true;
  return nxt.length > prev.length;
}

function artifactKind(path: string, sizeBytes: number): ChatArtifact['content_type'] {
  if (IMAGE_ARTIFACT.test(path)) return 'image';
  if (TEXT_ARTIFACT.test(path) && sizeBytes <= MAX_TEXT_BYTES) return 'text';
  return 'file';
}

function urlFresh(expiresAt: string | undefined, nowIso: string): boolean {
  if (!expiresAt) return false;
  const expires = Date.parse(expiresAt);
  const now = Date.parse(nowIso);
  return Number.isFinite(expires) && Number.isFinite(now) && expires > now + 60_000;
}

async function readArtifactText(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Artifact download failed (${response.status}).`);
  const text = await response.text();
  if (text.length <= MAX_TEXT_CHARS) return text;
  return `${text.slice(0, MAX_TEXT_CHARS)}\n\n…truncated…`;
}
