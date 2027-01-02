import { Injectable, computed, inject, signal } from '@angular/core';
import { upsertProjectTaskInList } from './task-store-list';
import { BattleplanApi } from '../api/battleplan-api.service';
import { mergeWorkspaceAreas, type WorkspaceChangeArea } from '../core/workspace-change';
import type { DecisionLedgerEntry } from '../core/decision-ledger';
import { ledgerEntriesForTaskAnalyze } from '../core/decision-ledger-ui';
import { suggestMindmapPinForNewTask } from '../core/mindmap-pin-suggest';
import { graphEdgesForRun } from '../core/task-ready';
import { AppPreferences } from '../data/app-preferences.service';
import { ProjectService } from './project.service';
import { MindmapPlacementService } from './mindmap-placement.service';
import type {
  AgentKind,
  AgentOptionValue,
  AgentType,
  ChatArtifact,
  ChatMessage,
  ConversationPage,
  OutputType,
  PendingChange,
  Project,
  ProjectAgent,
  ProjectTask,
  Selection,
  TaskCodeOutput,
  TaskResearchOutput,
  TaskStatus,
} from '../core/models';
import { defaultOptionValues, getAgentTypeDefinition } from '../core/agent-types';
import { isAgentDraftId, newDraftAgentId } from '../core/agent-id';
import type { AgentEditorSaveInput } from '../api/battleplan-api.service';
import { sourceBranch as projectSourceBranch } from '../core/git-branch-policy';
import { fieldsFromTaskEditorKind } from '../core/task-editor-kind';
import {
  canAutoResumeDiscoveryOnOpen,
  isBrainstormRootTask,
  isBrainstormingAbandoned,
} from '../core/brainstorm-session';
import {
  isGapAuditPartitionSelectable,
  summarizeTaskGraphPartitions,
} from '../core/task-graphs-document';
import { resolveGapAuditHostTask } from '../core/gap-audit-host';
import { computeMindmapPlacementPatch, type MindmapPlacementPatch } from '../core/mindmap-drag-pipeline';
import {
  captureMindmapPlacementLegacySnapshot,
  mindmapNeedsInteractivePlacementMigration,
  mindmapPlacementPendingRevertSnapshot,
  mindmapPlacementRevertPatch,
  mindmapPlacementVersionOnlyPatch,
  type MindmapPlacementLegacySnapshot,
} from '../core/mindmap-placement-migration';
import {
  layoutMindmap,
  layoutMindmapOptionsForProject,
  MINDMAP_PLACEMENT_VERSION,
  resolvePersistedMindmapPin,
  positionConnectedNode,
  type CardinalDirection,
} from '../core/mindmap';
import { mindmapShapeForTask } from '../core/mindmap-shape';
import {
  findLastAssistantTaskGraph,
  generateTasksSourceTaskId,
  prepareGeneratedDraftsForDiscovery,
} from '../core/generate-task-links';
import {
  buildDepthFirstDescentProposalMessage,
  buildDiscoveryArchitectureFanInMessage,
  buildDiscoveryClusterReviewMessage,
  buildPartitionProposalMessage,
  isGenerateTasksEndCommand,
  isGraphCompleteCommand,
  tryParseGeneratedTasksFromSources,
  type GenerateTasksSessionState,
} from '../core/generate-tasks-layered';
import { splitDiscoveryDrafts } from '../core/discovery-cross-graph';
import {
  canOfferDiscoveryJsonImport,
  pendingDiscoveryImportMessage,
  reconcileDiscoverySessionFromChat,
} from '../core/discovery-session-recovery';
import { discoverySessionAfterPartitionGraphImport } from '../core/discovery-session-advance';
import {
  buildDiscoveryCompleteSummary,
  type DiscoveryCompleteSummary,
} from '../core/discovery-summary';
import {
  describeDiscoveryNextAction,
  discoveryMessageKey,
  generateTasksSessionFromPersisted,
  persistedDiscoverySessionFromGenerateTasks,
} from '../core/discovery-session-persist';
import {
  canOfferLegacyDiscoveryResume,
  inferLegacyDiscoverySession,
} from '../core/discovery-legacy-resume';
import {
  appendGraphIndexEntry,
  newDiscoveryGraphId,
  type GraphDiscoveryIndexEntry,
} from '../core/graph-discovery';
import {
  canRunGenerateTasks,
  isDiscoveryRootTask,
} from '../core/task-generate-eligibility';
import { parseGeneratedTasksFromSources } from '../core/parse-tasks';
import {
  assertGeneratedTasksReady,
  validateAndRepairGeneratedTasks,
} from '../core/validate-generated-tasks';
import { buildTaskForest, reorderTaskIds, type TaskNode } from '../core/task-tree';
import {
  BRANCH_SYNC_AGENT_SENTINEL,
  MERGE_CONFLICT_AGENT_RECOVERY_SENTINEL,
} from '../core/github-client';
import {
  cloneProjectTask,
  coalesceCachedTaskStatus,
  shouldCoalesceInboundTaskStatus,
  taskBackgroundPollActive,
} from '../core/task-status-coalesce';
import type { MindmapViewState, ProjectWorkspaceUiState } from '../core/project-ui-state';
import type { MindmapLinkRef } from '../core/link-relocation';
import { mindmapViewFromProjectUiState, projectWorkspaceUiFromMindmap } from '../core/project-ui-state';
import { agentTurnMayCompleteWorkflow, taskTurnAwaitingCompletion } from '../core/agent-run-completion';
import { isWorkflowTerminalAgentReply, type AgentRunTextSource } from '../core/agent-run-response';
import { AgentCommunicationsService } from './agent-communications.service';
import {
  CURSOR_EXECUTE_PLAN_USER_MESSAGE,
  formatGrillingReplyAcceptRecommendations,
  type GrillingQuestion,
} from '../core/agent-interaction-prompt';
import { buildGrillingFullDetailsSteerMessage } from '../core/grilling-format-contract';
import type { AgentLivePhase } from '../core/cursor-agent-sse';
import { electronBridge } from '../data/electron-bridge';
import {
  compareOrchestrationDispatchOrder,
  isOrchestrationRunActive,
  orchestrationDispatchBlockReason,
  orchestrationDispatchContext,
  orchestrationParallelLimitWaitingLabel,
  orchestrationParallelSnapshot,
  orchestrationRunLabel,
  orchestrationScopeForRun,
  tasksInOrchestrationScope,
} from '../core/graph-orchestration';
import {
  orchestrationTaskDispatchDiagnostics,
  summarizeOrchestrationDispatchBlockers,
  type OrchestrationTaskDispatchDiagnostics,
} from '../core/orchestration-dispatch-diagnostics';
import { canonicalTaskGraphEdges } from '../core/task-graph';
import {
  logGraphTabError,
  logGraphTabTrace,
  summarizeTaskGraphEdges,
} from '../core/task-graph-tab-debug';
const POLL_INTERVAL_MS = 3000;
const POLL_ATTEMPTS = 300;
const GENERATE_TASKS_JSON_REPAIR_ATTEMPTS = 2;

export interface ProjectTabSnapshot {
  selection: Selection;
  tasks: ProjectTask[];
  messages: ChatMessage[];
  artifacts: ChatArtifact[];
  agents: ProjectAgent[];
  codeOutputs: Record<string, TaskCodeOutput | null>;
  researchOutputs: Record<string, TaskResearchOutput | null>;
  pendingChanges: PendingChange[];
  paneWidth: number;
  mindmapView: MindmapViewState | null;
}

export interface ProjectWorkspaceSnapshot {
  paneWidth: number;
  mindmapView: MindmapViewState | null;
}

export interface ProjectTabRestore {
  paneWidth: number;
  mindmapView: MindmapViewState | null;
}

export interface TaskPanelErrorState {
  message: string;
  connectionFailed: boolean;
}

@Injectable({ providedIn: 'root' })
export class BattleplanStore {
  private readonly api = inject(BattleplanApi);
  private readonly preferences = inject(AppPreferences);
  private readonly agentComms = inject(AgentCommunicationsService);
  readonly projectService = inject(ProjectService);
  private readonly mindmapPlacement = inject(MindmapPlacementService);

  constructor() {
    this.agentComms.attachBridge({
      tasks: () => this.tasks(),
      projectId: () => this.projectId(),
      selection: () => this.selection(),
      subprojectCursorAgentId: (id) => this.subprojectCursorAgentId(id),
      rootProject: () => {
        const project = this.project();
        if (!project || project.parent_task_id || project.parent_project_id) return null;
        return project;
      },
      isWatchingTaskChat: (taskId) => this.watchingTaskChat(taskId, this.selection()),
      isWatchingProjectChat: (projectId) => this.watchingProjectChat(projectId),
      onTaskConversation: (result) => {
        this.applyTaskConversation(result);
        if (this.watchingTaskChat(result.task.task_id, this.selection())) {
          void this.refreshOutput(result.task);
        }
        const orchestration = this.project()?.graph_orchestration;
        if (orchestration?.status && orchestration.status !== 'idle') {
          void this.refreshOrchestrationUiState();
        }
      },
      onProjectConversation: (page) => this.applyConversation(page),
      onSubprojectTaskBundle: (taskId, page, task) => {
        this.upsertTask(task);
        this.cacheSubprojectTaskChat(taskId, page, task);
      },
      reloadProjects: () => this.reloadProjects(),
      refreshOutput: (task) => this.refreshOutput(task),
    });
    this.api.onWorkspaceChange((event) => this.scheduleWorkspaceIngest(event.project_id, event.areas));
    const bridge = electronBridge();
    if (bridge) {
      bridge.on('battleplan:agent-live', (payload) => this.ingestAgentLiveEvent(payload));
    }
  }

  private ingestAgentLiveEvent(payload: unknown): void {
    const record = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {};
    const taskId = typeof record['taskId'] === 'string' ? record['taskId'] : '';
    const phase = typeof record['phase'] === 'string' ? record['phase'] as AgentLivePhase : 'idle';
    const at = typeof record['at'] === 'string' ? record['at'] : new Date().toISOString();
    if (!taskId) return;
    this.agentLiveByTaskId.update((current) => ({ ...current, [taskId]: { phase, at } }));
    if (phase === 'finished' || phase === 'error' || phase === 'running' || phase === 'thinking' || phase === 'tool_call') {
      void this.api.listTaskMessages(taskId, { syncAgent: true }).then((result) => {
        if (this.watchingTaskChat(taskId, this.selection()) || result.task.status === 'DOING') {
          this.applyTaskConversation(result);
        }
      }).catch(() => undefined);
    }
  }

  agentLiveLabel(taskId: string): string | null {
    const live = this.agentLiveByTaskId()[taskId];
    if (!live) return null;
    switch (live.phase) {
      case 'running': return 'Agent: Running';
      case 'thinking': return 'Agent: Thinking';
      case 'tool_call': return 'Agent: Tool call';
      case 'finished': return 'Agent: Finished';
      case 'error': return 'Agent: Error';
      default: return null;
    }
  }

  async clearAgentRunError(taskId: string): Promise<void> {
    await this.run(async () => {
      const updated = await this.api.clearAgentRunError(taskId);
      this.replaceTask(updated);
    });
  }

  readonly mindmapHighlightedTaskIds = signal<string[]>([]);
  private workspaceIngestTimer: ReturnType<typeof setTimeout> | undefined;
  private pendingWorkspaceAreas: WorkspaceChangeArea[] = [];
  private workspaceIngestProjectId: string | null = null;
  private mindmapHighlightTimer: ReturnType<typeof setTimeout> | undefined;

  readonly projects = signal<Project[]>([]);
  readonly projectId = signal<string | null>(null);
  readonly tasks = signal<ProjectTask[]>([]);
  readonly codeOutputs = signal<Record<string, TaskCodeOutput | null>>({});
  readonly researchOutputs = signal<Record<string, TaskResearchOutput | null>>({});
  readonly messages = signal<ChatMessage[]>([]);
  readonly artifacts = signal<ChatArtifact[]>([]);
  readonly selection = signal<Selection>({ kind: 'empty' });
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly busy = signal(false);
  readonly agentLiveByTaskId = signal<Record<string, { phase: AgentLivePhase; at: string }>>({});
  /** Cursor chat wait UI: idle | waiting on agent reply. */
  readonly chatAgentWaitMode = signal<'idle' | 'waiting'>('idle');
  readonly pendingReply = computed(() => this.chatAgentWaitMode() !== 'idle');
  readonly editorLoading = signal(false);
  readonly chatAgentSyncing = signal(false);
  readonly chatLatestAgentRun = signal<import('../core/agent-run-response').AgentRunTextSource | undefined>(undefined);
  readonly cursorUsePlanMode = signal(false);
  readonly cursorPlanModeSaving = signal(false);
  readonly chatPendingCursorDialog = signal<import('../core/agent-interaction-prompt').GrillingQuestion[]>([]);
  readonly chatActionPending = signal<'send' | 'execute' | 'merge' | null>(null);
  private readonly pendingChangesByProject = signal<Record<string, PendingChange[]>>({});
  private readonly pendingSyncGeneration = new Map<string, number>();
  readonly pendingChangesSyncing = signal(false);
  /** Inline pending-changes panel status (Saving… / Refreshing…). */
  readonly pendingChangesPhase = signal<'idle' | 'saving' | 'refreshing'>('idle');
  readonly editorSaveError = signal<string | null>(null);
  readonly pendingChanges = computed(() => {
    const projectId = this.projectId();
    if (!projectId) return [];
    return this.pendingChangesByProject()[projectId] ?? [];
  });
  readonly agents = signal<ProjectAgent[]>([]);
  readonly openTabs = signal<string[]>([]);
  readonly taskPanelErrors = signal<Record<string, TaskPanelErrorState>>({});
  readonly generateTasksSession = signal<GenerateTasksSessionState | null>(null);
  readonly taskGraphsFormatUpgradeProjectId = signal<string | null>(null);
  /** Legacy mindmap coords detected — user must confirm one-time conversion. */
  readonly mindmapPlacementMigrateOfferProjectId = signal<string | null>(null);
  /** After conversion, holds legacy snapshot until accept or revert. */
  readonly mindmapPlacementMigrationReview = signal<{
    projectId: string;
    snapshot: MindmapPlacementLegacySnapshot;
  } | null>(null);
  readonly discoveryCompleteSummary = signal<DiscoveryCompleteSummary | null>(null);

  private readonly mindmapPlacementMigrateDismissed = new Set<string>();

  dismissDiscoveryCompleteSummary(): void {
    this.discoveryCompleteSummary.set(null);
  }

  hasActiveDiscoverySession(taskId: string): boolean {
    return Boolean(this.generateTasksSessionFor(taskId) ?? this.hydratedDiscoverySessionForTask(taskId));
  }

  canImportDiscoveryJsonFromChat(taskId: string): boolean {
    const session = this.generateTasksSessionFor(taskId) ?? this.hydratedDiscoverySessionForTask(taskId);
    if (!session) return this.canResumeStuckDiscovery(taskId);
    return canOfferDiscoveryJsonImport(
      session,
      this.messagesForDiscoveryResume(taskId),
      this.artifactsForDiscoveryResume(taskId),
    );
  }

  canResumeStuckDiscovery(taskId: string): boolean {
    if (this.hasActiveDiscoverySession(taskId)) return false;
    const task = this.tasks().find((item) => item.task_id === taskId);
    if (!task || isBrainstormingAbandoned(task)) return false;
    return canOfferLegacyDiscoveryResume(
      task,
      this.messagesForDiscoveryResume(taskId),
      this.artifactsForDiscoveryResume(taskId),
      this.project(),
      this.tasks(),
    );
  }

  /** Force Layer-1 partition import from the last assistant JSON (stuck legacy tasks). */
  async forceResumePartitionFromLastReply(): Promise<void> {
    const task = this.selectedTask();
    if (!task || !canRunGenerateTasks(task)) return;
    await this.resumeStuckDiscoveryForTask(task.project_id, task.task_id, { forcePartition: true });
  }

  async resumeStuckDiscovery(): Promise<void> {
    const task = this.selectedTask();
    if (!task) return;
    await this.resumeStuckDiscoveryForTask(task.project_id, task.task_id);
  }

  private messagesForDiscoveryResume(taskId: string): ChatMessage[] {
    const selection = this.selection();
    if (
      (selection.kind === 'task' || selection.kind === 'subproject')
      && selection.taskId === taskId
    ) {
      return this.messages();
    }
    return this.taskChatCache.get(taskId)?.messages ?? [];
  }

  private artifactsForDiscoveryResume(taskId: string): ChatArtifact[] {
    const selection = this.selection();
    if (
      (selection.kind === 'task' || selection.kind === 'subproject')
      && selection.taskId === taskId
    ) {
      return this.artifacts();
    }
    return this.taskChatCache.get(taskId)?.artifacts ?? [];
  }

  private async resumeStuckDiscoveryForTask(
    projectId: string,
    taskId: string,
    options?: { forcePartition?: boolean },
  ): Promise<void> {
    const task = this.tasks().find((item) => item.task_id === taskId);
    if (!task) return;
    let messages = this.messagesForDiscoveryResume(taskId);
    let artifacts = this.artifactsForDiscoveryResume(taskId);
    if (messages.length === 0) {
      const refreshed = await this.api.listTaskMessages(taskId, { syncAgent: false });
      messages = refreshed.messages;
      artifacts = refreshed.artifacts ?? [];
      this.cacheTaskConversation({ ...refreshed, task: refreshed.task });
      const selection = this.selection();
      if (
        (selection.kind === 'task' || selection.kind === 'subproject')
        && selection.taskId === taskId
      ) {
        this.applyTaskConversation(refreshed);
      }
    }
    const inferred = options?.forcePartition
      ? {
        sourceTaskId: taskId,
        phase: 'partition' as const,
        layer: 1,
        activeGraphId: newDiscoveryGraphId(),
        activeGraphGoal: task.title,
        partitionTitles: [],
        partitionIndex: 0,
      }
      : inferLegacyDiscoverySession(task, messages, artifacts, this.project(), this.tasks());
    if (!inferred) {
      this.error.set('Could not resume Start Discovery on this task.');
      this.adoptGlobalErrorAsTaskPanel(taskId);
      return;
    }
    this.clearTaskPanelError(taskId);
    const reconciled = reconcileDiscoverySessionFromChat(inferred, messages, artifacts);
    this.generateTasksSession.set(reconciled);
    await this.persistDiscoverySession(projectId, reconciled);
    await this.tryImportDiscoveryJson(projectId, taskId, undefined, { forcePartitionGraph: true, userInitiated: true });
    if (this.error()) this.adoptGlobalErrorAsTaskPanel(taskId);
    else this.notice.set('Start Discovery resumed from this task’s chat history.');
  }

  discoverySessionHint(taskId: string): string | null {
    const session = this.generateTasksSessionFor(taskId)
      ?? this.hydratedDiscoverySessionForTask(taskId);
    return session ? describeDiscoveryNextAction(session) : null;
  }

  private hydratedDiscoverySessionForTask(taskId: string): GenerateTasksSessionState | null {
    const persisted = this.project()?.discovery_session;
    if (!persisted || persisted.source_task_id !== taskId) return null;
    return generateTasksSessionFromPersisted(persisted);
  }

  private hydrateDiscoverySessionFromProject(taskId: string): void {
    const session = this.hydratedDiscoverySessionForTask(taskId);
    if (session) {
      this.generateTasksSession.set(session);
      return;
    }
    if (this.generateTasksSession()?.sourceTaskId === taskId) {
      this.generateTasksSession.set(null);
    }
  }

  private async recoverDiscoveryProgress(projectId: string, taskId: string): Promise<void> {
    const task = this.tasks().find((item) => item.task_id === taskId);
    if (!canAutoResumeDiscoveryOnOpen(task)) {
      if (task && isBrainstormingAbandoned(task)) {
        this.hydrateDiscoverySessionFromProject(taskId);
      }
      return;
    }
    this.hydrateDiscoverySessionFromProject(taskId);
    await this.reconcileDiscoverySessionForTask(projectId, taskId);
  }

  /** Stop Start Discovery / grilling without abandoning the whole task. */
  async abandonBrainstorming(): Promise<void> {
    const task = this.selectedTask();
    if (!task || !isBrainstormRootTask(task)) return;
    await this.abortDiscoverySession(task.task_id, task.project_id);
    await this.run(async () => {
      const patch: { brainstorming_abandoned: boolean; status?: TaskStatus; manual?: boolean } = {
        brainstorming_abandoned: true,
      };
      if (task.status === 'DOING') {
        patch.status = 'REVIEW';
        patch.manual = true;
      }
      this.replaceTask(await this.api.updateTask(task.project_id, task.task_id, patch));
    });
    this.notice.set('Brainstorming abandoned. Send a message or Continue Brainstorming to start fresh.');
  }

  async syncTaskGraphsToGit(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.syncTaskGraphsToGitMirror(projectId);
      await this.reloadTasks();
    });
    const project = this.project();
    const branch = project ? projectSourceBranch(project) : 'develop';
    this.notice.set(`Task graphs synced locally and pushed to Source Branch "${branch}" when GitHub credentials are configured.`);
  }

  async pullTaskGraphsFromSourceBranch(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.pullTaskGraphsFromSourceBranch(projectId);
      await this.reloadTasks();
    });
    if (!this.error()) {
      const proj = this.project();
      const branch = proj ? projectSourceBranch(proj) : 'develop';
      this.notice.set(`Task graphs loaded from Source Branch "${branch}".`);
    }
  }

  async importTaskGraphsFromGit(): Promise<void> {
    await this.pullTaskGraphsFromSourceBranch();
  }

  async checkTaskGraphsFormatUpgrade(projectId: string): Promise<void> {
    const needs = await this.api.projectNeedsTaskGraphsFormatUpgrade(projectId);
    this.taskGraphsFormatUpgradeProjectId.set(needs ? projectId : null);
  }

  async confirmTaskGraphsFormatUpgrade(): Promise<void> {
    const projectId = this.taskGraphsFormatUpgradeProjectId();
    if (!projectId) return;
    await this.run(async () => {
      const updated = await this.api.confirmTaskGraphsFormatUpgrade(projectId);
      this.projects.update((projects) => projects.map((item) => (
        item.project_id === updated.project_id ? updated : item
      )));
      await this.reloadTasks();
    });
    if (!this.error()) {
      this.taskGraphsFormatUpgradeProjectId.set(null);
      const proj = this.project();
      const branch = proj ? projectSourceBranch(proj) : 'develop';
      this.notice.set(`Project format upgraded. task_graphs.json was committed and pushed to Source Branch "${branch}".`);
    }
  }

  async continueBrainstorming(): Promise<void> {
    const task = this.selectedTask();
    if (!task || !isBrainstormRootTask(task) || !isBrainstormingAbandoned(task)) return;
    await this.run(async () => {
      const patch: { brainstorming_abandoned: boolean; status?: TaskStatus; manual?: boolean } = {
        brainstorming_abandoned: false,
      };
      if (task.status === 'DONE') {
        patch.status = 'DOING';
        patch.manual = true;
      }
      this.replaceTask(await this.api.updateTask(task.project_id, task.task_id, patch));
    });
    this.notice.set('Brainstorming ready — add a message and Send, or use Start Discovery when you are ready.');
  }

  private async reconcileDiscoverySessionForTask(projectId: string, taskId: string): Promise<void> {
    let session = this.generateTasksSessionFor(taskId) ?? this.hydratedDiscoverySessionForTask(taskId);
    if (!session) return;
    let messages = this.messagesForDiscoveryResume(taskId);
    let artifacts = this.artifactsForDiscoveryResume(taskId);
    if (messages.length === 0) {
      const refreshed = await this.api.listTaskMessages(taskId, { syncAgent: false });
      messages = refreshed.messages;
      artifacts = refreshed.artifacts ?? [];
    }
    const reconciled = reconcileDiscoverySessionFromChat(session, messages, artifacts);
    if (reconciled === session) return;
    this.generateTasksSession.set(reconciled);
    await this.persistDiscoverySession(projectId, reconciled);
  }

  readonly project = computed(() => this.projects().find((item) => item.project_id === this.projectId()) ?? null);

  /** Unified task graph edges (stored fork/join/cycle + legacy tree/order on tasks). */
  readonly taskGraphEdges = computed(() => {
    const project = this.project();
    if (!project) return [];
    return graphEdgesForRun(project, this.tasks());
  });
  readonly graphOrchestrationRun = computed(() => this.project()?.graph_orchestration ?? null);
  readonly orchestrationGapAuditInFlight = computed(
    () => this.graphOrchestrationRun()?.gap_audit?.in_flight ?? null,
  );
  readonly orchestrationPendingStructural = computed(
    () => this.graphOrchestrationRun()?.gap_audit?.pending_structural ?? null,
  );
  readonly decisionConflictsPending = computed(
    () => this.project()?.decision_conflicts_pending ?? [],
  );
  readonly planningReviewsPending = computed(() => this.project()?.planning_reviews_pending ?? []);
  readonly decisionConfirmsPending = computed(() => this.project()?.decision_confirms_pending ?? []);
  readonly developCiAttention = computed(() => this.project()?.develop_ci_attention);
  readonly impactAnalysisAttention = computed(() => this.project()?.impact_analysis_attention);

  readonly developCiNeedsAttention = computed(() => {
    const state = this.developCiAttention();
    return state?.status === 'red';
  });

  readonly impactAnalysisNeedsAttention = computed(() => {
    const state = this.impactAnalysisAttention();
    return state?.status === 'pending';
  });

  readonly mergeRecoveryAttentionTasks = computed(() =>
    this.tasks().filter((task) => task.merge_recovery?.phase === 'needs_attention'),
  );

  readonly needsAttentionCount = computed(() => {
    const structural = this.orchestrationPendingStructural();
    let count = structural?.status === 'pending' ? 1 : 0;
    count += this.mergeRecoveryAttentionTasks().length;
    count += this.planningReviewsPending().filter((row) => row.status === 'pending' || row.status === 'stale').length;
    count += this.decisionConflictsPending().filter((row) => row.status === 'pending').length;
    count += this.decisionConfirmsPending().filter((row) => row.status === 'pending').length;
    if (this.developCiNeedsAttention()) count += 1;
    if (this.impactAnalysisNeedsAttention()) count += 1;
    return count;
  });

  readonly hasNeedsAttentionItems = computed(() => Boolean(this.project()) && this.needsAttentionCount() > 0);
  readonly needsAttentionDrawerOpen = signal(false);
  readonly orchestrationStructuralApplyPhase = signal<'idle' | 'applying' | 'failed'>('idle');
  readonly orchestrationStructuralApplyError = signal<string | null>(null);
  readonly needsAttentionActiveTab = signal<'approvals' | 'conflicts' | 'pending'>('approvals');
  readonly orchestrationGapAuditAmendmentLog = computed(
    () => this.graphOrchestrationRun()?.gap_audit?.amendment_log ?? [],
  );
  readonly orchestrationGraphPartitions = computed(() => {
    const project = this.project();
    const run = this.graphOrchestrationRun();
    if (!project || !run) return [];
    const tasks = this.tasks();
    const host = resolveGapAuditHostTask(project, tasks, run);
    if (!host) return [];
    return summarizeTaskGraphPartitions(project, tasks, { brainstormRootTaskId: host.task_id })
      .filter((row) => isGapAuditPartitionSelectable(row.graph_id));
  });
  readonly decisionLedgerEntries = signal<import('../core/decision-ledger').DecisionLedgerEntry[]>([]);
  readonly graphOrchestrationActive = computed(() => {
    const run = this.graphOrchestrationRun();
    return run?.status === 'running' || run?.status === 'paused';
  });

  /** When ready tasks wait only because parallel capacity is full. */
  readonly orchestrationParallelWaiting = computed(() => {
    const run = this.graphOrchestrationRun();
    const project = this.project();
    if (!run || !project || !this.graphOrchestrationActive()) return null;
    const tasks = this.tasks();
    const edges = graphEdgesForRun(project, tasks);
    const context = orchestrationDispatchContext(project, tasks, edges, run);
    const snapshot = orchestrationParallelSnapshot(tasks, edges, run, undefined, context);
    return orchestrationParallelLimitWaitingLabel(snapshot);
  });

  /** Scoped tasks blocked from orchestration dispatch, with dependency detail for the UI. */
  readonly orchestrationDispatchBlockers = computed(() => {
    const run = this.graphOrchestrationRun();
    const project = this.project();
    if (!run || !project || !this.graphOrchestrationActive()) return [];
    const tasks = this.tasks();
    const edges = graphEdgesForRun(project, tasks);
    const context = orchestrationDispatchContext(project, tasks, edges, run);
    const scoped = tasksInOrchestrationScope(tasks, orchestrationScopeForRun(run, tasks));
    const rows: Array<{
      task_id: string;
      title: string;
      reason: string;
      diagnostics: OrchestrationTaskDispatchDiagnostics;
    }> = [];
    for (const task of scoped.sort(compareOrchestrationDispatchOrder)) {
      const reason = orchestrationDispatchBlockReason(task, tasks, edges, run, context);
      if (!reason) continue;
      rows.push({
        task_id: task.task_id,
        title: task.title,
        reason,
        diagnostics: orchestrationTaskDispatchDiagnostics(task, tasks, edges, run),
      });
    }
    return rows;
  });
  readonly rootProjects = computed(() => this.projects().filter((item) => !item.parent_project_id));
  readonly editorProject = computed(() => {
    const selection = this.selection();
    if (selection.kind === 'subproject') {
      const task = this.tasks().find((item) => item.task_id === selection.taskId);
      if (task?.subproject_id) {
        return this.projects().find((item) => item.project_id === task.subproject_id) ?? null;
      }
    }
    return this.project();
  });
  readonly forest = computed(() => buildTaskForest(this.tasks()));
  readonly selectedTask = computed(() => {
    const selection = this.selection();
    if (selection.kind !== 'task' && selection.kind !== 'subproject' && selection.kind !== 'code' && selection.kind !== 'research') {
      return null;
    }
    return this.tasks().find((task) => task.task_id === selection.taskId) ?? null;
  });
  readonly toolboxAgents = computed(() =>
    [...this.agents()]
      .filter((agent) => !isAgentDraftId(agent.agent_id))
      .sort((left, right) => left.kind.localeCompare(right.kind) || left.name.localeCompare(right.name)),
  );
  readonly selectedAgent = computed(() => {
    const selection = this.selection();
    if (selection.kind !== 'agent') return null;
    return this.agents().find((agent) => agent.agent_id === selection.agentId) ?? null;
  });

  private editorLoadGeneration = 0;
  private panelRefreshGeneration = 0;
  private orchestrationRefreshGeneration = 0;
  private readonly tabSnapshots = new Map<string, ProjectTabSnapshot>();
  private readonly taskChatCache = new Map<string, { messages: ChatMessage[]; artifacts: ChatArtifact[]; task: ProjectTask }>();
  async loadProjects(): Promise<ProjectTabRestore | null> {
    let restored: ProjectTabRestore | null = null;
    await this.run(async () => {
      this.projects.set(await this.api.listProjects());
      const projects = this.projects();
      const preferred = this.preferences.currentProjectId();
      const savedOpen = this.preferences.openProjectIds().filter((projectId) =>
        projects.some((item) => item.project_id === projectId),
      );
      let tabs = savedOpen.length > 0 ? savedOpen : [];
      const fallback = preferred && projects.some((item) => item.project_id === preferred)
        ? preferred
        : projects[0]?.project_id;
      if (tabs.length === 0 && fallback) tabs = [fallback];
      if (tabs.length > 0) this.openTabs.set(tabs);
      const active = preferred && tabs.includes(preferred) ? preferred : tabs[0] ?? null;
      if (!this.projectId() && active) {
        restored = await this.openProjectTab(active, {
          paneWidth: this.preferences.paneWidth(),
          mindmapView: null,
        });
      } else {
        await this.persistOpenSession();
      }
      if (projects.length === 0) this.selection.set({ kind: 'create' });
    });
    return restored;
  }

  snapshotWorkspace(workspace: ProjectWorkspaceSnapshot): ProjectTabSnapshot {
    const projectId = this.projectId();
    const pending = projectId ? (this.pendingChangesByProject()[projectId] ?? []) : [];
    return {
      selection: this.selection(),
      tasks: this.tasks(),
      messages: this.messages(),
      artifacts: this.artifacts(),
      agents: this.agents(),
      codeOutputs: this.codeOutputs(),
      researchOutputs: this.researchOutputs(),
      pendingChanges: pending,
      paneWidth: workspace.paneWidth,
      mindmapView: workspace.mindmapView,
    };
  }

  restoreWorkspace(projectId: string, snapshot: ProjectTabSnapshot): void {
    this.selection.set(snapshot.selection);
    this.applyTasksList(snapshot.tasks);
    this.messages.set(snapshot.messages);
    this.artifacts.set(snapshot.artifacts);
    this.agents.set(snapshot.agents ?? []);
    this.codeOutputs.set(snapshot.codeOutputs);
    this.researchOutputs.set(snapshot.researchOutputs);
    this.setPendingChangesForProject(projectId, snapshot.pendingChanges);
  }

  private setPendingChangesForProject(projectId: string, rows: PendingChange[]): void {
    this.pendingChangesByProject.update((cache) => ({ ...cache, [projectId]: rows }));
    const snapshot = this.tabSnapshots.get(projectId);
    if (snapshot) {
      this.tabSnapshots.set(projectId, { ...snapshot, pendingChanges: rows });
    }
  }

  async openProjectTab(projectId: string, workspace: ProjectWorkspaceSnapshot): Promise<ProjectTabRestore> {
    const currentId = this.projectId();
    if (currentId && currentId !== projectId) {
      this.tabSnapshots.set(currentId, this.snapshotWorkspace(workspace));
      void this.saveProjectWorkspaceUi(currentId, workspace.paneWidth, workspace.mindmapView);
    }
    this.openTabs.update((tabs) => tabs.includes(projectId) ? tabs : [...tabs, projectId]);
    const cached = this.tabSnapshots.get(projectId);
    if (cached) {
      this.cancelEditorLoading();
      this.stopWatch();
      this.projectId.set(projectId);
      await this.preferences.setCurrentProjectId(projectId);
      await this.projectService.ensureActive(projectId);
      this.restoreWorkspace(projectId, cached);
      await this.run(async () => {
        await this.recoverGraphOrchestrationForProject(projectId);
      });
      void this.refreshPendingChanges();
      this.resumeWatchForSelection();
      this.syncDoingBackgroundWatches();
      await this.persistOpenSession();
      this.flushDeferredWorkspaceIngest();
      return { paneWidth: cached.paneWidth, mindmapView: cached.mindmapView };
    }
    const persisted = await this.api.getProjectUiState(projectId);
    const paneWidth = persisted?.pane_width ?? workspace.paneWidth;
    const mindmapView = persisted ? mindmapViewFromProjectUiState(persisted) : null;
    await this.selectProject(projectId, { mindmapView });
    this.tabSnapshots.set(projectId, this.snapshotWorkspace({ paneWidth, mindmapView }));
    await this.persistOpenSession();
    this.flushDeferredWorkspaceIngest();
    return { paneWidth, mindmapView };
  }

  async switchProjectTab(projectId: string, workspace: ProjectWorkspaceSnapshot): Promise<ProjectTabRestore> {
    return this.openProjectTab(projectId, workspace);
  }

  async closeActiveProjectTab(workspace: ProjectWorkspaceSnapshot): Promise<ProjectTabRestore | null> {
    const closingId = this.projectId();
    if (!closingId || !this.openTabs().includes(closingId)) return null;
    this.tabSnapshots.set(closingId, this.snapshotWorkspace(workspace));
    void this.saveProjectWorkspaceUi(closingId, workspace.paneWidth, workspace.mindmapView);
    this.cancelEditorLoading();
    this.stopWatch();
    for (const task of this.tasks()) {
      if (task.project_id === closingId) this.taskChatCache.delete(task.task_id);
    }
    const tabs = this.openTabs();
    const closedIndex = tabs.indexOf(closingId);
    const remaining = tabs.filter((projectId) => projectId !== closingId);
    this.openTabs.set(remaining);
    this.tabSnapshots.delete(closingId);
    this.pendingChangesByProject.update((cache) => {
      const next = { ...cache };
      delete next[closingId];
      return next;
    });
    if (remaining.length === 0) {
      this.projectId.set(null);
      await this.preferences.setCurrentProjectId(null);
      this.applyTasksList([]);
      this.messages.set([]);
      this.artifacts.set([]);
      this.agents.set([]);
      this.codeOutputs.set({});
      this.researchOutputs.set({});
      this.selection.set({ kind: 'create' });
      this.error.set(null);
      await this.persistOpenSession();
      return null;
    }
    const nextId = remaining[Math.min(closedIndex, remaining.length - 1)] ?? remaining[0];
    return this.openProjectTab(nextId, workspace);
  }

  async saveProjectWorkspaceUi(
    projectId: string,
    paneWidth: number,
    mindmapView: MindmapViewState | null,
  ): Promise<void> {
    if (!mindmapView) return;
    const state: ProjectWorkspaceUiState = projectWorkspaceUiFromMindmap(paneWidth, mindmapView);
    await this.api.saveProjectUiState(projectId, state);
  }

  private async persistOpenSession(): Promise<void> {
    await this.preferences.saveOpenSession(this.openTabs(), this.projectId());
  }

  async selectProject(
    projectId: string,
    options?: { mindmapView?: MindmapViewState | null },
  ): Promise<MindmapViewState | null> {
    await this.withEditorLoading(async () => {
      this.stopWatch();
      this.projectId.set(projectId);
      await this.preferences.setCurrentProjectId(projectId);
      await this.projectService.setActive(projectId);
      this.selection.set({ kind: 'project' });
      await this.run(async () => {
        await this.reloadTasks({ skipPendingRefresh: true });
        await this.reloadAgents(projectId);
        await this.loadDecisionLedger();
        this.applyConversation(await this.api.listProjectMessages(projectId, { syncAgent: false }));
        this.syncDoingBackgroundWatches();
        await this.checkTaskGraphsFormatUpgrade(projectId);
      });
      this.openTabs.update((tabs) => tabs.includes(projectId) ? tabs : [...tabs, projectId]);
      this.continueProjectWatch(projectId);
      await this.persistOpenSession();
    });
    void this.run(async () => {
      await this.recoverGraphOrchestrationForProject(projectId);
    });
    void this.refreshPendingChanges();
    if (options?.mindmapView !== undefined) {
      return options.mindmapView;
    }
    const autoMigrated = await this.checkMindmapPlacementMigration(projectId);
    const persisted = await this.api.getProjectUiState(projectId);
    if (autoMigrated) return null;
    return persisted ? mindmapViewFromProjectUiState(persisted) : null;
  }

  private projectTasksForMindmap(projectId: string): { project: Project; tasks: ProjectTask[] } | null {
    const project = this.projects().find((item) => item.project_id === projectId) ?? this.project();
    if (!project || project.project_id !== projectId) return null;
    const tasks = this.tasks().filter((task) => task.project_id === projectId);
    return { project, tasks };
  }

  private async applyMindmapPlacementPatch(
    projectId: string,
    patch: MindmapPlacementPatch,
  ): Promise<void> {
    const updatedProject = await this.api.updateProject(projectId, {
      map_x: patch.project.map_x,
      map_y: patch.project.map_y,
      mindmap_placement_version: patch.project.mindmap_placement_version,
    });
    this.projects.update((projects) => projects.map((item) => (
      item.project_id === updatedProject.project_id ? updatedProject : item
    )));
    for (const row of patch.tasks) {
      const updated = await this.api.updateTask(projectId, row.task_id, {
        map_x: row.map_x,
        map_y: row.map_y,
      });
      this.replaceTask(updated);
    }
    await this.reloadProjects();
    await this.reloadTasks({ skipPendingRefresh: true });
  }

  /** Offer interactive legacy conversion or silently bump placement version when pins are already framed. */
  async checkMindmapPlacementMigration(projectId: string): Promise<boolean> {
    const offered = this.mindmapPlacementMigrateOfferProjectId();
    if (offered && offered !== projectId) {
      this.mindmapPlacementMigrateOfferProjectId.set(null);
    }
    const bundle = this.projectTasksForMindmap(projectId);
    if (!bundle) return false;
    const { project, tasks } = bundle;
    const pending = mindmapPlacementPendingRevertSnapshot(project);
    if (pending && !this.mindmapPlacementMigrationReview()) {
      this.mindmapPlacementMigrationReview.set({ projectId, snapshot: pending });
    }
    if (this.mindmapPlacementMigrationReview()?.projectId === projectId) return false;
    const versionOnly = mindmapPlacementVersionOnlyPatch(project, tasks);
    if (versionOnly) {
      try {
        await this.applyMindmapPlacementPatch(projectId, versionOnly);
        return true;
      } catch (error) {
        this.error.set(error instanceof Error ? error.message : 'Could not update mindmap placement version.');
        return false;
      }
    }
    if (
      mindmapNeedsInteractivePlacementMigration(project, tasks)
      && !this.mindmapPlacementMigrateDismissed.has(projectId)
    ) {
      this.mindmapPlacementMigrateOfferProjectId.set(projectId);
    }
    return false;
  }

  dismissMindmapPlacementMigrateOffer(): void {
    const projectId = this.mindmapPlacementMigrateOfferProjectId();
    if (projectId) this.mindmapPlacementMigrateDismissed.add(projectId);
    this.mindmapPlacementMigrateOfferProjectId.set(null);
  }

  reopenMindmapPlacementMigrateOffer(): void {
    const projectId = this.projectId();
    if (!projectId || this.mindmapPlacementMigrationReview()) return;
    this.mindmapPlacementMigrateDismissed.delete(projectId);
    void this.checkMindmapPlacementMigration(projectId);
  }

  async confirmMindmapPlacementMigration(): Promise<void> {
    const projectId = this.mindmapPlacementMigrateOfferProjectId();
    if (!projectId) return;
    const bundle = this.projectTasksForMindmap(projectId);
    if (!bundle) return;
    const { project, tasks } = bundle;
    const patch = computeMindmapPlacementPatch(project, tasks);
    if (!patch || patch.tasks.length === 0) {
      this.mindmapPlacementMigrateOfferProjectId.set(null);
      return;
    }
    const snapshot = captureMindmapPlacementLegacySnapshot(project, tasks);
    await this.run(async () => {
      await this.applyMindmapPlacementPatch(projectId, patch);
      const updated = await this.api.updateProject(projectId, { mindmap_placement_pending_revert: snapshot });
      this.projects.update((projects) => projects.map((item) => (
        item.project_id === updated.project_id ? updated : item
      )));
    });
    if (!this.error()) {
      this.mindmapPlacementMigrateOfferProjectId.set(null);
      this.mindmapPlacementMigrationReview.set({ projectId, snapshot });
      this.notice.set('Mindmap converted to the new coordinate format. Review the layout, then accept or revert.');
    }
  }

  async acceptMindmapPlacementMigration(): Promise<void> {
    const review = this.mindmapPlacementMigrationReview();
    if (!review) return;
    await this.run(async () => {
      const updated = await this.api.updateProject(review.projectId, { mindmap_placement_pending_revert: null });
      this.projects.update((projects) => projects.map((item) => (
        item.project_id === updated.project_id ? updated : item
      )));
    });
    if (this.error()) return;
    this.mindmapPlacementMigrationReview.set(null);
    this.mindmapPlacementMigrateDismissed.delete(review.projectId);
    this.notice.set('Mindmap layout saved. This project now uses only the new coordinate format.');
  }

  async revertMindmapPlacementMigration(): Promise<void> {
    const review = this.mindmapPlacementMigrationReview();
    if (!review) return;
    const revert = mindmapPlacementRevertPatch(review.snapshot);
    await this.run(async () => {
      await this.applyMindmapPlacementPatch(review.projectId, revert);
      const updated = await this.api.updateProject(review.projectId, { mindmap_placement_pending_revert: null });
      this.projects.update((projects) => projects.map((item) => (
        item.project_id === updated.project_id ? updated : item
      )));
    });
    if (!this.error()) {
      this.mindmapPlacementMigrationReview.set(null);
      this.mindmapPlacementMigrateOfferProjectId.set(review.projectId);
      this.mindmapPlacementMigrateDismissed.delete(review.projectId);
      this.notice.set('Mindmap coordinates restored to the legacy layout.');
    }
  }

  schedulePendingChangesRefresh(): void {
    this.pendingChangesPhase.set('refreshing');
    void this.refreshPendingChanges();
  }

  async refreshPendingChanges(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    try {
      await this.projectService.ensureActive(projectId);
    } catch {
      this.setPendingChangesForProject(projectId, []);
      return;
    }
    if (!this.projectService.hasRepository(projectId)) {
      this.setPendingChangesForProject(projectId, []);
      return;
    }
    const generation = (this.pendingSyncGeneration.get(projectId) ?? 0) + 1;
    this.pendingSyncGeneration.set(projectId, generation);
    const isCurrentSync = (): boolean => (this.pendingSyncGeneration.get(projectId) ?? 0) === generation;
    const tasksSnapshot = this.tasks();
    const codeOutputsSnapshot = { ...this.codeOutputs() };
    const researchOutputsSnapshot = { ...this.researchOutputs() };
    if (this.pendingChangesPhase() === 'idle') {
      this.pendingChangesPhase.set('refreshing');
    }
    this.pendingChangesSyncing.set(true);
    try {
      const rows = await this.api.recomputePendingChanges(projectId, {
        tasks: tasksSnapshot.filter((task) => task.project_id === projectId),
        codeOutputs: codeOutputsSnapshot,
        researchOutputs: researchOutputsSnapshot,
      });
      if (!isCurrentSync()) return;
      this.setPendingChangesForProject(projectId, rows);
    } catch {
      if (!isCurrentSync()) return;
      this.setPendingChangesForProject(projectId, await this.api.listPendingChanges(projectId));
    } finally {
      if (isCurrentSync()) {
        this.pendingChangesSyncing.set(false);
        if (this.pendingChangesPhase() === 'refreshing') this.pendingChangesPhase.set('idle');
      }
    }
  }

  async reloadAgents(projectId: string): Promise<void> {
    const project = await this.api.ensureAgentLibrary(projectId);
    this.projects.update((projects) => projects.map((item) => item.project_id === project.project_id ? project : item));
    this.agents.set(await this.api.listProjectAgents(projectId));
  }

  selectAgent(agentId: string): void {
    this.selection.set({ kind: 'agent', agentId });
  }

  selectAgentCreate(role: 'research' | 'code'): void {
    this.selection.set({ kind: 'agent-create', role });
  }

  discardAgentDraft(agentId: string): void {
    if (!isAgentDraftId(agentId)) return;
    this.agents.update((agents) => agents.filter((item) => item.agent_id !== agentId));
    this.selection.set({ kind: 'project' });
  }

  createAgentDraft(role: AgentKind): ProjectAgent {
    const type: AgentType = role === 'code' ? 'Cursor Agent' : 'OpenAI';
    const definition = getAgentTypeDefinition(type);
    const now = new Date().toISOString();
    const draft: ProjectAgent = {
      agent_id: newDraftAgentId(),
      kind: role,
      type,
      name: definition.defaultName,
      url: definition.defaultUrl,
      options: defaultOptionValues(type),
      created_at: now,
      updated_at: now,
    };
    this.agents.update((agents) => [...agents, draft]);
    this.selection.set({ kind: 'agent', agentId: draft.agent_id });
    return draft;
  }

  async saveAgentFromEditor(input: AgentEditorSaveInput): Promise<void> {
    const selection = this.selection();
    if (selection.kind !== 'agent' && selection.kind !== 'agent-create') return;
    await this.run(async () => {
      const projectId = this.projectId();
      if (!projectId) return;
      const now = new Date().toISOString();
      let agents = [...this.agents()];

      if (selection.kind === 'agent-create') {
        const agent: ProjectAgent = {
          agent_id: crypto.randomUUID(),
          kind: selection.role,
          type: input.type,
          name: input.name.trim(),
          url: input.url.trim(),
          options: { ...input.options },
          created_at: now,
          updated_at: now,
        };
        if (input.apiKeyEdited && input.api_key?.trim()) {
          agent.api_key = input.api_key.trim();
        }
        if (input.adminApiKeyEdited && input.admin_api_key?.trim()) {
          agent.admin_api_key = input.admin_api_key.trim();
        }
        agents.push(agent);
        await this.persistAgentList(projectId, agents);
        this.selection.set({ kind: 'agent', agentId: agent.agent_id });
        this.notice.set('Agent saved.');
        return;
      }

      const agentId = selection.agentId;
      const index = agents.findIndex((item) => item.agent_id === agentId);
      if (index < 0) {
        this.error.set('Agent not found.');
        return;
      }
      const previous = agents[index];
      const wasDraft = isAgentDraftId(agentId);
      const nextId = wasDraft ? crypto.randomUUID() : agentId;
      const updated: ProjectAgent = {
        ...previous,
        agent_id: nextId,
        type: input.type,
        name: input.name.trim(),
        url: input.url.trim(),
        options: { ...input.options },
        updated_at: now,
      };
      if (input.apiKeyEdited) {
        updated.api_key = input.api_key?.trim() || undefined;
      }
      if (input.adminApiKeyEdited) {
        updated.admin_api_key = input.admin_api_key?.trim() || undefined;
      }
      if (wasDraft) {
        agents = agents.filter((item) => item.agent_id !== agentId);
        agents.push(updated);
      } else {
        agents[index] = updated;
      }
      await this.persistAgentList(projectId, agents);
      this.selection.set({ kind: 'agent', agentId: nextId });
      this.notice.set(wasDraft ? 'Agent saved.' : 'Agent updated.');
    });
  }

  async deleteAgent(agentId: string): Promise<void> {
    if (isAgentDraftId(agentId)) {
      this.agents.update((agents) => agents.filter((item) => item.agent_id !== agentId));
      this.selection.set({ kind: 'project' });
      return;
    }
    await this.run(async () => {
      const projectId = this.projectId();
      if (!projectId) return;
      const agents = this.agents().filter((item) => item.agent_id !== agentId);
      await this.persistAgentList(projectId, agents);
      this.selection.set({ kind: 'project' });
      this.notice.set('Agent deleted.');
    });
  }

  async persistAgentTestResult(
    agentId: string,
    patch: Pick<ProjectAgent, 'last_test_at' | 'last_test_status' | 'last_test_message'>,
  ): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    const agents = this.agents().map((item) => (item.agent_id === agentId ? { ...item, ...patch } : item));
    await this.persistAgentList(projectId, agents);
  }

  private async persistAgentList(projectId: string, agents: ProjectAgent[]): Promise<void> {
    const persisted = agents.filter((agent) => !isAgentDraftId(agent.agent_id));
    await this.api.saveProjectAgents(projectId, persisted);
    this.agents.set(agents);
  }

  async loadReleaseBranchOptions(projectId: string): Promise<string[]> {
    return this.api.listProjectRepoBranches(projectId);
  }

  async updateReleaseBranchRefs(sourceBranch: string, targetBranch: string): Promise<void> {
    const projectId = this.projectId();
    const project = this.project();
    if (!projectId || !project) return;
    const source = sourceBranch.trim();
    const target = targetBranch.trim();
    if (!source || !target) {
      this.error.set('Choose both source and target branches.');
      return;
    }
    if (source === target) {
      this.error.set('Source and target branches must differ.');
      return;
    }
    await this.run(async () => {
      const updated = await this.api.updateProject(projectId, {
        release_source_ref: source,
        release_target_ref: target,
      });
      this.projects.update((projects) => projects.map((item) => (
        item.project_id === updated.project_id ? updated : item
      )));
      this.syncProjectContext(updated);
    });
    if (this.error()) return;
    await this.projectService.reload(projectId);
    await this.refreshPendingChanges();
  }

  async confirmReleasePendingChanges(sourceBranch: string, targetBranch: string): Promise<void> {
    const projectId = this.projectId();
    const project = this.project();
    if (!projectId || !project) return;
    const source = sourceBranch.trim();
    const target = targetBranch.trim();
    if (!source || !target) {
      this.error.set('Choose both source and target branches.');
      return;
    }
    if (source === target) {
      this.error.set('Source and target branches must differ.');
      return;
    }
    await this.run(async () => {
      const updated = await this.api.updateProject(projectId, {
        release_source_ref: source,
        release_target_ref: target,
      });
      this.projects.update((projects) => projects.map((item) => (
        item.project_id === updated.project_id ? updated : item
      )));
    });
    if (this.error()) return;
    try {
      const prepared = await this.api.prepareReleaseProjectChanges(projectId);
      this.projects.update((projects) => projects.map((item) => (
        item.project_id === prepared.project_id ? prepared : item
      )));
      const page = await this.api.listProjectMessages(projectId, { syncAgent: false });
      if (this.projectId() === projectId && this.watchingProjectChat(projectId)) {
        this.applyConversation(page);
      }
      this.notice.set(`Release started. Merging \`${source}\` into \`${target}\`…`);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Could not start release.');
      return;
    }
    void this.finishReleaseProjectChanges(projectId);
  }

  async transitionProject(status: TaskStatus, manual: boolean): Promise<void> {
    const project = this.project();
    if (!project) return;
    const projectId = project.project_id;
    if (manual) this.patchRootProjectStatus(projectId, status);
    await this.run(async () => {
      const updated = await this.api.transitionProject(projectId, status, manual);
      this.projects.update((projects) => projects.map((item) => (
        item.project_id === updated.project_id ? updated : item
      )));
      const page = await this.api.listProjectMessages(projectId, { syncAgent: false });
      this.applyConversation(page);
    });
    this.syncDoingBackgroundWatches();
  }

  async approveProjectRelease(): Promise<void> {
    const project = this.project();
    if (!project) return;
    const projectId = project.project_id;
    await this.run(async () => {
      try {
        const updated = await this.api.approveProjectRelease(projectId);
        this.projects.update((projects) => projects.map((item) => (
          item.project_id === updated.project_id ? updated : item
        )));
        this.applyConversation(await this.api.listProjectMessages(projectId));
        this.notice.set('Version branch merged into develop.');
        await this.refreshPendingChanges();
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Merge failed.';
        const { isBranchNotSyncedError } = await import('../core/github-client');
        if (message.includes(BRANCH_SYNC_AGENT_SENTINEL) || isBranchNotSyncedError(error)) {
          this.applyConversation(await this.api.listProjectMessages(projectId, { syncAgent: false }));
          this.notice.set('Working branch is behind the source branch — the project agent is syncing. Retry Approve and merge after the push.');
          this.agentComms.ensureProjectWatch(projectId);
        } else if (message.includes(MERGE_CONFLICT_AGENT_RECOVERY_SENTINEL)) {
          this.applyConversation(await this.api.listProjectMessages(projectId));
          this.notice.set('Merge conflict — the project agent is resolving it.');
          this.agentComms.ensureProjectWatch(projectId);
        }
        throw error;
      }
    });
  }

  showCreate(): void {
    this.cancelEditorLoading();
    this.stopWatch();
    this.error.set(null);
    this.selection.set({ kind: 'create' });
  }

  async createProject(input: { initial_prompt: string; repo_url?: string; starting_ref?: string }): Promise<void> {
    this.stopWatch();
    let projectId = '';
    await this.run(async () => {
      const project = await this.api.createProject(input);
      projectId = project.project_id;
      this.projects.update((projects) => [project, ...projects.filter((item) => item.project_id !== project.project_id)]);
      this.projectId.set(project.project_id);
      this.applyTasksList([]);
      this.codeOutputs.set({});
      this.researchOutputs.set({});
      this.artifacts.set([]);
      this.agents.set([]);
      this.selection.set({ kind: 'project' });
      this.applyConversation(await this.api.listProjectMessages(project.project_id));
      await this.refreshPendingChanges();
    });
    if (projectId && !this.error()) {
      this.openTabs.update((tabs) => tabs.includes(projectId) ? tabs : [...tabs, projectId]);
      this.continueProjectWatch(projectId);
    }
  }

  async saveMindmapTheme(theme: import('../core/mindmap-theme').MindmapThemeId): Promise<void> {
    const project = this.project();
    if (!project) return;
    await this.run(async () => {
      const updated = await this.api.updateProject(project.project_id, { mindmap_theme: theme });
      this.projects.update((projects) => projects.map((item) => (
        item.project_id === updated.project_id ? updated : item
      )));
    });
  }

  /** Fast editor save: persists without blocking on chat sync or pending-change GitHub compare. */
  async saveProjectFromEditor(patch: Parameters<BattleplanStore['saveProject']>[0]): Promise<boolean> {
    const project = this.project();
    if (!project) return false;
    this.editorSaveError.set(null);
    this.pendingChangesPhase.set('saving');
    try {
      await this.run(async () => {
        const updated = await this.api.updateProject(project.project_id, patch);
        this.projects.update((projects) => projects.map((item) => item.project_id === updated.project_id ? updated : item));
        void this.api.listProjectMessages(project.project_id, { syncAgent: false }).then((page) => {
          if (this.projectId() === project.project_id && this.watchingProjectChat(project.project_id)) {
            this.applyConversation(page);
          }
        });
      });
      if (this.error()) {
        this.editorSaveError.set(this.error());
        this.pendingChangesPhase.set('idle');
        return false;
      }
      this.schedulePendingChangesRefresh();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Save failed.';
      this.editorSaveError.set(message);
      this.pendingChangesPhase.set('idle');
      return false;
    }
  }

  async saveProject(patch: {
    title: string;
    repo_url: string;
    release_source_ref?: string;
    release_target_ref?: string;
    project_working_branch?: string;
    /** @deprecated use release_source_ref */
    starting_ref?: string;
    github_pat: string;
    dar: string;
    initial_prompt?: string;
    default_research_agent_id?: string;
    default_code_agent_id?: string;
    mindmap_theme?: import('../core/mindmap-theme').MindmapThemeId;
    release_post_merge_prompt?: string;
    prompts?: import('../core/battleplan-prompt-config').BattleplanPromptValues;
  }): Promise<void> {
    const project = this.project();
    if (!project) return;
    await this.run(async () => {
      const updated = await this.api.updateProject(project.project_id, patch);
      this.projects.update((projects) => projects.map((item) => item.project_id === updated.project_id ? updated : item));
      this.applyConversation(await this.api.listProjectMessages(project.project_id));
      this.notice.set('Project saved.');
    });
  }

  async saveEditorProjectFromEditor(patch: {
    title: string;
    repo_url: string;
    release_source_ref?: string;
    /** @deprecated use release_source_ref */
    starting_ref?: string;
    github_pat: string;
    dar: string;
    initial_prompt?: string;
  }): Promise<boolean> {
    const editor = this.editorProject();
    if (!editor) return false;
    this.editorSaveError.set(null);
    this.pendingChangesPhase.set('saving');
    try {
      await this.run(async () => {
        const updated = await this.api.updateProject(editor.project_id, patch);
        this.projects.update((projects) => projects.map((item) => item.project_id === updated.project_id ? updated : item));
        const task = this.selectedTask();
        if (task?.subproject_id === editor.project_id && patch.title.trim() !== task.title) {
          this.replaceTask(await this.api.updateTask(task.project_id, task.task_id, { title: patch.title.trim() }));
        }
        void this.api.listProjectMessages(editor.project_id, { syncAgent: false }).then((page) => {
          if (this.projectId() === editor.project_id && this.watchingProjectChat(editor.project_id)) {
            this.applyConversation(page);
          }
        });
      });
      if (this.error()) {
        this.editorSaveError.set(this.error());
        this.pendingChangesPhase.set('idle');
        return false;
      }
      this.schedulePendingChangesRefresh();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Save failed.';
      this.editorSaveError.set(message);
      this.pendingChangesPhase.set('idle');
      return false;
    }
  }

  async saveEditorProject(patch: {
    title: string;
    repo_url: string;
    release_source_ref?: string;
    /** @deprecated use release_source_ref */
    starting_ref?: string;
    github_pat: string;
    dar: string;
    initial_prompt?: string;
  }): Promise<void> {
    const editor = this.editorProject();
    if (!editor) return;
    await this.run(async () => {
      const updated = await this.api.updateProject(editor.project_id, patch);
      this.projects.update((projects) => projects.map((item) => item.project_id === updated.project_id ? updated : item));
      const task = this.selectedTask();
      if (task?.subproject_id === editor.project_id && patch.title.trim() !== task.title) {
        this.replaceTask(await this.api.updateTask(task.project_id, task.task_id, { title: patch.title.trim() }));
      }
      this.applyConversation(await this.api.listProjectMessages(editor.project_id, { syncAgent: false }));
      this.notice.set('Subproject saved.');
    });
  }

  async deleteProject(): Promise<void> {
    const project = this.project();
    if (!project) return;
    this.cancelEditorLoading();
    this.stopWatch();
    await this.run(async () => {
      await this.api.deleteProject(project.project_id);
      this.projects.update((projects) => projects.filter((item) => item.project_id !== project.project_id));
      const next = this.projects()[0];
      this.projectId.set(next?.project_id ?? null);
      await this.preferences.setCurrentProjectId(next?.project_id ?? null);
      this.applyTasksList([]);
      this.messages.set([]);
      this.artifacts.set([]);
      this.agents.set([]);
      this.selection.set(next ? { kind: 'project' } : { kind: 'create' });
      this.notice.set('Project deleted.');
    });
    const projectId = this.projectId();
    if (projectId && this.selection().kind === 'project') await this.selectProject(projectId);
  }

  /** Synchronous in-memory pin used before drag affordance clears (prevents layout snap-back). */
  commitMindmapPosition(id: string, x: number, y: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (id === 'project') {
      const project = this.project();
      if (!project) return false;
      const map_x = Math.round(x);
      const map_y = Math.round(y);
      this.projects.update((projects) => projects.map((item) => (
        item.project_id === project.project_id ? { ...item, map_x, map_y } : item
      )));
      return true;
    }
    const task = this.tasks().find((item) => item.task_id === id);
    if (!task) return false;
    const placed = this.mindmapPlacement.clampTaskCenter(x, y, task);
    this.replaceTask({ ...task, map_x: placed.x, map_y: placed.y });
    return true;
  }

  /** Bump placement version only when pins are framed and no full relayout is required. */
  private async maybeBumpMindmapPlacementVersionOnly(projectId: string): Promise<void> {
    const project = this.projects().find((item) => item.project_id === projectId);
    if (!project) return;
    const tasks = this.tasks().filter((task) => task.project_id === projectId);
    const patch = computeMindmapPlacementPatch(project, tasks);
    if (!patch || patch.tasks.length > 0) return;
    const updated = await this.api.updateProject(projectId, {
      map_x: patch.project.map_x,
      map_y: patch.project.map_y,
      mindmap_placement_version: patch.project.mindmap_placement_version,
    });
    this.projects.update((projects) => projects.map((item) => (
      item.project_id === updated.project_id ? updated : item
    )));
  }

  async placeNode(id: string, x: number, y: number): Promise<void> {
    if (!this.commitMindmapPosition(id, x, y)) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        this.error.set('Could not save the node position (invalid coordinates).');
      }
      return;
    }
    try {
      if (id === 'project') {
        const project = this.project();
        if (!project) return;
        const updated = await this.mindmapPlacement.persistProjectPin(
          project,
          project.map_x ?? 0,
          project.map_y ?? 0,
        );
        this.projects.update((projects) => projects.map((item) => item.project_id === updated.project_id ? updated : item));
        await this.maybeBumpMindmapPlacementVersionOnly(project.project_id);
        return;
      }
      const task = this.tasks().find((item) => item.task_id === id);
      if (!task) return;
      const updated = await this.mindmapPlacement.persistTaskPin(task.project_id, task, task.map_x ?? 0, task.map_y ?? 0);
      this.replaceTask(updated);
      await this.maybeBumpMindmapPlacementVersionOnly(task.project_id);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Could not save the node position.');
    }
  }

  async openProjectChat(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    this.stopWatch();
    this.selection.set({ kind: 'project' });
    const generation = ++this.panelRefreshGeneration;
    try {
      const page = await this.api.listProjectMessages(projectId, { syncAgent: false });
      if (generation !== this.panelRefreshGeneration) return;
      this.applyConversation(page);
      await this.refreshPendingChanges();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Could not load project chat.');
    }
    void this.syncProjectPanelAfterOpen(projectId, generation);
  }

  async sendProjectMessage(message: string, sendOptions?: { delivery?: 'steer'; mode?: 'agent' | 'plan' }): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    let runId: string | undefined;
    this.chatAgentWaitMode.set('waiting');
    await this.run(async () => {
      const sent = await this.api.sendProjectMessage(projectId, message, sendOptions);
      runId = sent.run_id;
      this.rememberMessage(sent);
      await this.reloadProjects();
    });
    if (runId && !this.error()) {
      this.agentComms.ensureProjectWatch(projectId);
    } else if (this.error()) {
      this.chatAgentWaitMode.set('idle');
    }
  }

  taskPanelError(taskId: string): TaskPanelErrorState | null {
    return this.taskPanelErrors()[taskId] ?? null;
  }

  async retryTaskAgentConnection(taskId: string): Promise<void> {
    const existing = this.tasks().find((item) => item.task_id === taskId);
    const kind = existing?.output_type === 'subproject' ? 'subproject' : 'task';
    await this.syncTaskPanelAfterOpen(taskId, kind, existing, this.panelRefreshGeneration);
  }

  generateTasksSessionFor(taskId: string): GenerateTasksSessionState | null {
    const session = this.generateTasksSession();
    return session?.sourceTaskId === taskId ? session : null;
  }

  canRunGenerateTasksOnSelectedTask(): boolean {
    return canRunGenerateTasks(this.selectedTask() ?? undefined);
  }

  async generateTasks(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    const selection = this.selection();
    const taskId = generateTasksSourceTaskId(selection);
    const sourceTask = taskId ? this.tasks().find((item) => item.task_id === taskId) : undefined;
    if (taskId && sourceTask && !canRunGenerateTasks(sourceTask)) {
      this.error.set('Start Discovery is only available on Brainstorm and Research discovery tasks.');
      this.adoptGlobalErrorAsTaskPanel(taskId);
      return;
    }
    const layered = Boolean(taskId && sourceTask && canRunGenerateTasks(sourceTask));
    const graphId = newDiscoveryGraphId();
    if (layered && taskId && sourceTask) {
      const session: GenerateTasksSessionState = {
        sourceTaskId: taskId,
        phase: 'partition',
        layer: 1,
        activeGraphId: graphId,
        activeGraphGoal: sourceTask.title,
        partitionTitles: [],
        partitionIndex: 0,
      };
      this.generateTasksSession.set(session);
      await this.run(async () => {
        this.replaceTask(await this.api.updateTask(projectId, taskId, {
          brainstorming_abandoned: false,
          ...(sourceTask.status !== 'DOING' ? { status: 'DOING' as const, manual: true } : {}),
        }));
      });
      await this.persistDiscoverySession(projectId, session);
    }
    let runId: string | undefined;
    await this.run(async () => {
      if (layered && taskId && sourceTask) {
        const session = this.generateTasksSession()!;
        const text = buildPartitionProposalMessage(sourceTask, this.project(), session);
        const sent = await this.api.generateLayeredTaskTasks(taskId, 1, text);
        runId = sent.run_id;
        this.rememberMessage(sent);
      } else if (taskId) {
        this.error.set('Start Discovery is only available on Brainstorm and Research discovery tasks.');
      } else {
        this.error.set('Open a Brainstorm or Research discovery task to run Start Discovery.');
      }
    });
    if (this.error() && taskId) this.adoptGlobalErrorAsTaskPanel(taskId);
    if (!runId || this.error()) return;
    if (!layered) return;
    const generateRunId = runId;
    if (taskId) await this.watchTask(taskId, generateRunId);
    else await this.watchProject(projectId, generateRunId);
    await this.run(async () => {
      if (taskId) {
        const refreshed = await this.api.listTaskMessages(taskId);
        this.applyTaskConversation(refreshed);
      } else {
        this.applyConversation(await this.api.listProjectMessages(projectId));
      }
    });
    if (this.error() && taskId) this.adoptGlobalErrorAsTaskPanel(taskId);
    const reply = this.messages().find((message) => message.run_id === generateRunId && message.role === 'assistant');
    if (!reply) {
      const message = layered
        ? 'The Cursor agent has not replied yet. Reply in chat with approve, disapprove, change, or END.'
        : 'The Cursor agent has not replied yet.';
      if (taskId) {
        this.setTaskPanelError(taskId, { message, connectionFailed: false });
        this.error.set(null);
      } else {
        this.error.set(message);
      }
      return;
    }
    if (layered && taskId) {
      await this.tryImportDiscoveryJson(projectId, taskId, generateRunId);
    }
    if (this.error() && taskId) this.adoptGlobalErrorAsTaskPanel(taskId);
  }

  /** Recovery: scan the task chat for the latest assistant message containing task JSON. */
  async importDiscoveryJsonFromLastAssistant(): Promise<void> {
    const task = this.selectedTask();
    if (!task) return;
    this.hydrateDiscoverySessionFromProject(task.task_id);
    await this.run(async () => {
      const refreshed = await this.api.listTaskMessages(task.task_id, { syncAgent: false });
      this.cacheTaskConversation({ ...refreshed, task: refreshed.task });
      const selection = this.selection();
      if (
        (selection.kind === 'task' || selection.kind === 'subproject' || selection.kind === 'code' || selection.kind === 'research')
        && selection.taskId === task.task_id
      ) {
        this.applyTaskConversation(refreshed);
      }
    });
    await this.reconcileDiscoverySessionForTask(task.project_id, task.task_id);
    if (!this.generateTasksSessionFor(task.task_id) && this.canResumeStuckDiscovery(task.task_id)) {
      await this.resumeStuckDiscoveryForTask(task.project_id, task.task_id);
      if (this.error()) {
        this.adoptGlobalErrorAsTaskPanel(task.task_id);
      }
      return;
    }
    const session = this.generateTasksSessionFor(task.task_id);
    if (!session) {
      this.error.set('No active Start Discovery session on this task.');
      this.adoptGlobalErrorAsTaskPanel(task.task_id);
      return;
    }
    this.clearTaskPanelError(task.task_id);
    await this.tryImportDiscoveryJson(task.project_id, task.task_id, undefined, {
      forcePartitionGraph: true,
      userInitiated: true,
    });
    if (this.error()) this.adoptGlobalErrorAsTaskPanel(task.task_id);
    else this.notice.set('Task graph imported from the last assistant reply.');
  }

  private findDiscoveryImportMessage(runId?: string): ChatMessage | null {
    if (runId) {
      const byRun = this.messages().find((message) => message.run_id === runId && message.role === 'assistant');
      if (byRun && tryParseGeneratedTasksFromSources(byRun.content, this.artifacts())) return byRun;
    }
    return findLastAssistantTaskGraph(this.messages(), this.artifacts());
  }

  private async persistDiscoverySession(projectId: string, session: GenerateTasksSessionState): Promise<void> {
    const payload = persistedDiscoverySessionFromGenerateTasks(session);
    await this.run(async () => {
      this.projects.update((projects) => projects.map((item) => item.project_id === projectId
        ? { ...item, discovery_session: payload }
        : item));
      await this.api.updateProject(projectId, { discovery_session: payload });
    });
  }

  private async tryImportDiscoveryJson(
    projectId: string,
    sourceTaskId: string,
    runId?: string,
    options?: { forcePartitionGraph?: boolean; userInitiated?: boolean },
  ): Promise<void> {
    const session = this.generateTasksSessionFor(sourceTaskId);
    if (!session) return;
    const reply = this.findDiscoveryImportMessage(runId);
    if (!reply) {
      if (options?.userInitiated) {
        this.error.set('No assistant message with task graph JSON found in this chat.');
      }
      return;
    }
    let parsed: ReturnType<typeof parseGeneratedTasksFromSources> | null = null;
    try {
      parsed = parseGeneratedTasksFromSources(reply.content, this.artifacts());
    } catch (error) {
      if (options?.userInitiated) {
        this.error.set(error instanceof Error ? error.message : 'Could not parse task graph JSON.');
      }
      return;
    }
    if (!parsed?.tasks.length) {
      if (options?.userInitiated) {
        this.error.set('The assistant reply did not contain any tasks.');
      }
      return;
    }

    const messageKey = discoveryMessageKey(reply);
    if (session.lastImportedMessageKey === messageKey) return;

    const importRunId = reply.run_id ?? runId ?? `discovery-recovery-${Date.now()}`;
    const phaseBefore = session.phase;
    const awaitingGraph = session.awaitingGraphJson || options?.forcePartitionGraph;
    const closingStep = session.closingStep;

    if (phaseBefore === 'depth_first' && !awaitingGraph && closingStep !== 'architecture') {
      if (options?.userInitiated) {
        this.error.set('Discovery is waiting for GRAPH DONE before importing partition graph JSON.');
      }
      return;
    }
    if (phaseBefore === 'cluster_review') {
      return;
    }

    await this.run(async () => {
      await this.importGeneratedTasksFromReply(projectId, sourceTaskId, importRunId, session.layer, reply);
    });
    if (this.error()) return;

    const sessionAfter = this.generateTasksSessionFor(sourceTaskId);
    if (!sessionAfter) return;

    const importedKeySession: GenerateTasksSessionState = {
      ...sessionAfter,
      lastImportedMessageKey: messageKey,
    };
    this.generateTasksSession.set(importedKeySession);
    await this.persistDiscoverySession(projectId, importedKeySession);

    const importedTitles = parsed.tasks.map((draft) => draft.title.trim()).filter(Boolean);

    if (phaseBefore === 'partition' && importedTitles.length > 0) {
      const nextGraphId = newDiscoveryGraphId();
      const focus = importedTitles[0];
      const nextSession: GenerateTasksSessionState = {
        ...importedKeySession,
        phase: 'depth_first',
        partitionTitles: importedTitles,
        partitionIndex: 0,
        focusPartitionTitle: focus,
        layer: 1,
        activeGraphId: nextGraphId,
        activeGraphGoal: focus,
        awaitingGraphJson: false,
      };
      this.generateTasksSession.set(nextSession);
      await this.persistDiscoverySession(projectId, nextSession);
      await this.run(async () => {
        const text = buildDepthFirstDescentProposalMessage(this.project(), nextSession);
        const sent = await this.api.generateLayeredTaskTasks(sourceTaskId, 1, text);
        this.rememberMessage(sent);
      });
      return;
    }

    if (phaseBefore === 'depth_first' && awaitingGraph) {
      await this.finalizePartitionGraph(projectId, sourceTaskId, {
        ...importedKeySession,
        awaitingGraphJson: false,
      });
      return;
    }

    if (closingStep === 'architecture' || phaseBefore === 'architecture_pass') {
      await this.finishDiscoveryProcess(projectId, sourceTaskId);
    }
  }

  private async onDiscoveryAssistantTurn(projectId: string, sourceTaskId: string): Promise<void> {
    const session = this.generateTasksSessionFor(sourceTaskId);
    if (!session || session.closingStep !== 'cluster_review' || session.architecturePromptSent) return;
    const lastAssistant = [...this.messages()].reverse().find((message) => message.role === 'assistant');
    if (!lastAssistant) return;

    const nextSession: GenerateTasksSessionState = {
      ...session,
      phase: 'architecture_pass',
      closingStep: 'architecture',
      architecturePromptSent: true,
    };
    this.generateTasksSession.set(nextSession);
    await this.persistDiscoverySession(projectId, nextSession);
    let archRunId: string | undefined;
    await this.run(async () => {
      const text = buildDiscoveryArchitectureFanInMessage(this.project());
      const sent = await this.api.generateLayeredTaskTasks(sourceTaskId, session.layer, text);
      archRunId = sent.run_id;
      this.rememberMessage(sent);
    });
    if (!archRunId || this.error()) return;
    await this.watchTask(sourceTaskId, archRunId);
    await this.run(async () => {
      this.applyTaskConversation(await this.api.listTaskMessages(sourceTaskId));
    });
    await this.tryImportDiscoveryJson(projectId, sourceTaskId, archRunId);
    if (this.generateTasksSessionFor(sourceTaskId)) {
      await this.finishDiscoveryProcess(projectId, sourceTaskId);
    }
  }

  private graphTasksForSession(session: GenerateTasksSessionState): ProjectTask[] {
    return this.tasks().filter((task) => task.graph_id === session.activeGraphId);
  }

  private async completeActiveDiscoveryGraph(
    projectId: string,
    session: GenerateTasksSessionState,
    extra?: Pick<GraphDiscoveryIndexEntry, 'partition_title' | 'task_count' | 'patterns_used'>,
  ): Promise<void> {
    const graphTasks = this.graphTasksForSession(session);
    const patterns = extra?.patterns_used ?? [
      ...new Set(graphTasks.map((task) => task.pattern_id).filter(Boolean) as string[]),
    ];
    const entry: GraphDiscoveryIndexEntry = {
      graph_id: session.activeGraphId,
      root_task_id: session.sourceTaskId,
      final_goal: session.activeGraphGoal,
      task_summary: graphTasks.map((t) => `${t.title} (${t.output_type})`).join('; ') || session.activeGraphGoal,
      completed_at: new Date().toISOString(),
      partition_title: extra?.partition_title ?? session.focusPartitionTitle,
      task_count: extra?.task_count ?? graphTasks.length,
      patterns_used: patterns,
    };
    const project = this.project();
    const index = appendGraphIndexEntry(project?.graph_discovery_index, entry);
    await this.run(async () => {
      const updated = await this.api.updateProject(projectId, { graph_discovery_index: index });
      this.projects.update((projects) => projects.map((p) => (p.project_id === updated.project_id ? updated : p)));
    });
  }

  private async finalizePartitionGraph(
    projectId: string,
    sourceTaskId: string,
    session: GenerateTasksSessionState,
  ): Promise<void> {
    await this.completeActiveDiscoveryGraph(projectId, session);
    const advanced = discoverySessionAfterPartitionGraphImport({
      ...session,
      awaitingGraphJson: false,
    });
    if (advanced.phase === 'cluster_review') {
      await this.startDiscoveryClosing(projectId, sourceTaskId, advanced);
      return;
    }
    this.generateTasksSession.set(advanced);
    await this.persistDiscoverySession(projectId, advanced);
    await this.run(async () => {
      const text = buildDepthFirstDescentProposalMessage(this.project(), advanced);
      const sent = await this.api.generateLayeredTaskTasks(sourceTaskId, 1, text);
      this.rememberMessage(sent);
    });
    this.notice.set(`Partition graph saved. Depth-first discovery for "${advanced.focusPartitionTitle}".`);
  }

  private async startDiscoveryClosing(
    projectId: string,
    sourceTaskId: string,
    session: GenerateTasksSessionState,
  ): Promise<void> {
    const sourceTask = this.tasks().find((item) => item.task_id === sourceTaskId);
    if (!sourceTask) return;
    const nextSession: GenerateTasksSessionState = {
      ...session,
      phase: 'cluster_review',
      closingStep: 'cluster_review',
      architecturePromptSent: false,
      awaitingGraphJson: false,
    };
    this.generateTasksSession.set(nextSession);
    await this.persistDiscoverySession(projectId, nextSession);
    let clusterRunId: string | undefined;
    await this.run(async () => {
      const text = buildDiscoveryClusterReviewMessage(this.project(), sourceTask);
      const sent = await this.api.generateLayeredTaskTasks(sourceTaskId, session.layer, text);
      clusterRunId = sent.run_id;
      this.rememberMessage(sent);
    });
    this.notice.set('All partition graphs indexed. Cluster review started.');
    if (!clusterRunId || this.error()) return;
    await this.watchTask(sourceTaskId, clusterRunId);
    await this.run(async () => {
      this.applyTaskConversation(await this.api.listTaskMessages(sourceTaskId));
    });
    await this.onDiscoveryAssistantTurn(projectId, sourceTaskId);
  }

  private async finishDiscoveryProcess(projectId: string, sourceTaskId: string): Promise<void> {
    const summary = buildDiscoveryCompleteSummary(this.project(), this.tasks(), sourceTaskId);
    this.discoveryCompleteSummary.set(summary);
    this.generateTasksSession.set(null);
    await this.run(async () => {
      await this.api.updateProject(projectId, { discovery_session: undefined });
    });
    const task = this.tasks().find((item) => item.task_id === sourceTaskId);
    if (task && canRunGenerateTasks(task) && task.status === 'DOING') {
      await this.run(async () => {
        this.replaceTask(await this.api.updateTask(task.project_id, sourceTaskId, { status: 'DONE', manual: true }));
      });
    }
    this.notice.set('Start Discovery finished.');
  }

  private async abortDiscoverySession(taskId: string, projectId: string): Promise<void> {
    const session = this.generateTasksSessionFor(taskId)
      ?? (this.project()?.discovery_session?.source_task_id === taskId
        ? this.hydratedDiscoverySessionForTask(taskId)
        : null);
    if (!session) {
      await this.run(async () => {
        await this.api.updateProject(projectId, { discovery_session: undefined });
      });
      this.generateTasksSession.set(null);
      return;
    }
    this.generateTasksSession.set(null);
    await this.run(async () => {
      await this.api.updateProject(projectId, { discovery_session: undefined });
    });
    this.notice.set('Start Discovery aborted.');
  }

  private async importGeneratedTasksFromReply(
    projectId: string,
    taskId: string | undefined,
    initialRunId: string,
    layer = 1,
    assistantOverride?: ChatMessage,
  ): Promise<void> {
    const sourceTask = taskId ? this.tasks().find((item) => item.task_id === taskId) : undefined;
    const existingTasks = this.tasks().filter((item) => item.project_id === projectId);
    let runId = initialRunId;
    let validation = this.validateGenerateTasksAssistantRun(
      runId,
      sourceTask,
      taskId,
      existingTasks,
      layer,
      assistantOverride,
    );

    for (let repair = 0; repair <= GENERATE_TASKS_JSON_REPAIR_ATTEMPTS && !validation.valid; repair++) {
      if (repair === GENERATE_TASKS_JSON_REPAIR_ATTEMPTS) {
        assertGeneratedTasksReady(validation);
        return;
      }
      let repairRunId: string | undefined;
      await this.run(async () => {
        const sent = taskId
          ? await this.api.repairGenerateTasksJson(taskId, validation.issues)
          : await this.api.repairGenerateTasksJsonForProject(projectId, validation.issues);
        repairRunId = sent.run_id;
        this.rememberMessage(sent);
      });
      if (!repairRunId || this.error()) return;
      if (taskId) await this.watchTask(taskId, repairRunId);
      else await this.watchProject(projectId, repairRunId);
      await this.run(async () => {
        if (taskId) {
          const refreshed = await this.api.listTaskMessages(taskId);
          this.applyTaskConversation(refreshed);
        } else {
          this.applyConversation(await this.api.listProjectMessages(projectId));
        }
      });
      runId = repairRunId;
      validation = this.validateGenerateTasksAssistantRun(runId, sourceTask, taskId, existingTasks, layer);
    }

    const session = taskId ? this.generateTasksSessionFor(taskId) : null;
    const discoverySession = session ?? {
      phase: 'partition' as const,
      layer,
      focusPartitionTitle: undefined,
    };
    const mappedDrafts = validation.payload.tasks.map((draft) => ({
      ...draft,
      graph_id: draft.graph_id ?? session?.activeGraphId,
    }));
    const { creates, updates } = splitDiscoveryDrafts(mappedDrafts, existingTasks);
    if (updates.length) {
      await this.run(async () => {
        for (const update of updates) {
          await this.api.updateTask(projectId, update.task_id, {
            title: update.title,
            initial_prompt: update.prompt,
            output_type: update.output_type,
            node_kind: update.node_kind,
            graph_id: update.graph_id,
            pattern_id: update.pattern_id,
            cross_graph_edit_rationale: update.cross_graph_edit_rationale,
          });
        }
      });
      await this.reloadTasks();
    }
    const drafts = prepareGeneratedDraftsForDiscovery(creates, sourceTask, discoverySession);
    const parentTaskId = session?.phase === 'partition' ? taskId : undefined;
    const importReply = assistantOverride
      ?? this.messages().find((message) => message.run_id === runId && message.role === 'assistant')
      ?? findLastAssistantTaskGraph(this.messages(), this.artifacts());
    if (drafts.length) {
      await this.api.createTasks(projectId, drafts, parentTaskId, validation.payload.edges, {
        sourceTaskId: taskId,
        agentBranchHint: taskId ? this.researchOutputs()[taskId]?.branch ?? undefined : undefined,
        assistantReplyText: importReply?.content,
      });
      await this.reloadTasks();
    }
    const createdCount = drafts.length;
    const updatedCount = updates.length;
    if (!createdCount && !updatedCount) return;
    const needsGitMirror = drafts.some((draft) => draft.brief_path || draft.repo_path || draft.git_paths?.length);
    const mirrorHint = needsGitMirror && !this.project()?.github_pat?.trim()
      ? ' Add a GitHub PAT on the project to mirror battleplan/ files from the agent branch into local storage.'
      : needsGitMirror
        ? ' Git collateral will mirror when paths match each task id under battleplan/projects/{project_id}/tasks/{id}/.'
        : '';
    const note = `Discovery import: ${createdCount} created${updatedCount ? `, ${updatedCount} updated` : ''}.${mirrorHint}`;
    const saved = taskId ? await this.api.noteTask(taskId, note) : await this.api.noteProject(projectId, note);
    this.rememberMessage(saved);
    this.notice.set(note);
  }

  private validateGenerateTasksAssistantRun(
    runId: string,
    sourceTask: ProjectTask | undefined,
    parentTaskId: string | undefined,
    existingTasks: ProjectTask[],
    layer = 1,
    assistantOverride?: ChatMessage,
  ) {
    const reply = assistantOverride
      ?? this.messages().find((message) => message.run_id === runId && message.role === 'assistant')
      ?? findLastAssistantTaskGraph(this.messages(), this.artifacts());
    if (!reply) {
      throw new Error('The Cursor agent has not replied yet.');
    }
    const session = parentTaskId ? this.generateTasksSessionFor(parentTaskId) : null;
    const discoverySession = session ?? {
      phase: 'partition' as const,
      layer,
      focusPartitionTitle: undefined,
    };
    const parsed = parseGeneratedTasksFromSources(reply.content, this.artifacts());
    const drafts = prepareGeneratedDraftsForDiscovery(parsed.tasks, sourceTask, discoverySession);
    const anchorParentId = session?.phase === 'partition' ? parentTaskId : undefined;
    const projectId = sourceTask?.project_id ?? existingTasks[0]?.project_id;
    return validateAndRepairGeneratedTasks(
      { tasks: drafts, edges: parsed.edges },
      { existingTasks, parentTaskId: anchorParentId, projectId },
    );
  }

  async openTask(taskId: string): Promise<void> {
    this.stopWatch();
    this.error.set(null);
    const rootProjectId = this.projectId();
    if (rootProjectId) void this.projectService.ensureActive(rootProjectId);
    const existing = this.tasks().find((item) => item.task_id === taskId);
    const kind = existing?.output_type === 'subproject' ? 'subproject' : 'task';
    this.selection.set({ kind, taskId });
    this.hydrateDiscoverySessionFromProject(taskId);
    const generation = ++this.panelRefreshGeneration;
    const cached = this.taskChatCache.get(taskId);
    if (cached) {
      this.messages.set(cached.messages);
      this.artifacts.set(cached.artifacts);
      this.applyCachedTaskSnapshot(taskId, cached.task);
    } else {
      try {
        if (kind === 'subproject' && existing?.subproject_id) {
          const page = await this.api.listProjectMessages(existing.subproject_id, { syncAgent: false });
          if (generation !== this.panelRefreshGeneration) return;
          this.cacheSubprojectTaskChat(taskId, page, existing);
          this.applyConversation(page);
        } else {
          const result = await this.api.listTaskMessages(taskId, { syncAgent: false });
          if (generation !== this.panelRefreshGeneration) return;
          this.applyTaskConversation(result);
        }
      } catch (error) {
        this.setTaskPanelError(taskId, {
          message: error instanceof Error ? error.message : 'Could not load task chat.',
          connectionFailed: true,
        });
      }
    }
    void this.syncTaskPanelAfterOpen(taskId, kind, existing, generation);
  }

  async convertTask(taskId: string, to: 'code' | 'subproject'): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.withEditorLoading(async () => {
      await this.run(async () => {
        const updated = await this.api.convertTask(projectId, taskId, to);
        await this.reloadProjects();
        this.replaceTask(updated);
        if (to === 'subproject') {
          this.selection.set({ kind: 'subproject', taskId });
          if (updated.subproject_id) {
            this.applyConversation(await this.api.listProjectMessages(updated.subproject_id));
          }
        } else {
          this.selection.set({ kind: 'task', taskId });
          this.applyTaskConversation(await this.api.listTaskMessages(taskId));
        }
        this.notice.set(`Converted to ${to} task.`);
      });
    });
  }

  async addTask(dependsOn?: string): Promise<void> {
    if (dependsOn) {
      await this.addConnectedTask({ sourceId: dependsOn, sourceKind: 'task', direction: 'east' });
      return;
    }
    await this.addConnectedTask({ sourceId: 'project', sourceKind: 'project', direction: 'east' });
  }

  async addConnectedTask(input: {
    sourceId: string;
    sourceKind: 'project' | 'task';
    direction: CardinalDirection;
    taskKind?: import('../core/task-editor-kind').MindmapConnectTaskKind;
    output_type?: OutputType;
  }): Promise<string | null> {
    const projectId = this.projectId();
    const project = this.project();
    if (!projectId || !project) return null;
    const layout = layoutMindmap(
      project.title,
      this.tasks(),
      resolvePersistedMindmapPin(project.map_x, project.map_y),
      project.status,
      this.taskGraphEdges(),
      layoutMindmapOptionsForProject(project, this.tasks()),
    );
    const source = layout.nodes.find((node) => node.id === input.sourceId);
    if (!source) return null;
    const depends_on = input.sourceKind === 'task' ? input.sourceId : undefined;
    const taskFields = input.taskKind
      ? fieldsFromTaskEditorKind(input.taskKind)
      : { output_type: input.output_type ?? 'research' as OutputType };
    const newShape = mindmapShapeForTask({
      output_type: taskFields.output_type,
      node_kind: taskFields.node_kind,
    });
    const placement = positionConnectedNode(source, input.direction, 120, newShape);
    const map_x = placement.x;
    const map_y = placement.y;
    this.stopWatch();
    let taskId = '';
    await this.run(async () => {
      const task = await this.api.createTask(projectId, {
        depends_on,
        map_x,
        map_y,
        output_type: taskFields.output_type,
        node_kind: taskFields.node_kind,
        lifecycle_phase: taskFields.lifecycle_phase,
      });
      taskId = task.task_id;
      await this.reloadProjects();
      await this.reloadTasks();
      const kind = task.output_type === 'subproject' ? 'subproject' : 'task';
      this.selection.set({ kind, taskId: task.task_id });
      if (kind === 'subproject' && task.subproject_id) {
        this.applyConversation(await this.api.listProjectMessages(task.subproject_id));
      }
      const result = await this.api.listTaskMessages(task.task_id);
      this.applyTaskConversation(result);
      this.notice.set('Task added. Fill in the details.');
    });
    if (taskId) this.continueTaskWatch(taskId);
    return taskId || null;
  }

  async saveMapNodeTitle(nodeId: string, title: string): Promise<void> {
    const trimmed = title.trim();
    if (!trimmed) return;
    if (nodeId === 'project') {
      const project = this.project();
      if (!project) return;
      await this.run(async () => {
        const updated = await this.api.updateProject(project.project_id, { title: trimmed });
        this.projects.update((projects) => projects.map((item) => item.project_id === updated.project_id ? updated : item));
        this.notice.set('Project title saved.');
      });
      return;
    }
    const task = this.tasks().find((item) => item.task_id === nodeId);
    if (!task) return;
    await this.run(async () => {
      const updated = await this.api.updateTask(task.project_id, task.task_id, { title: trimmed });
      this.replaceTask(updated);
      this.notice.set('Task title saved.');
    });
  }

  async openOutput(taskId: string, kind: 'code' | 'research'): Promise<void> {
    await this.withEditorLoading(async () => {
      this.stopWatch();
      this.selection.set({ kind, taskId });
      await this.run(async () => {
        const task = this.tasks().find((item) => item.task_id === taskId);
        if (task) await this.refreshOutput(task);
      });
    });
  }

  async updateProjectTaskGraph(
    edges: import('../core/task-graph').TaskGraphEdge[],
    options?: { allowAccidentalDependencyCycles?: boolean },
  ): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) {
      logGraphTabTrace('store', 'update_project_task_graph:skipped', { reason: 'no_project_id' });
      return;
    }
    logGraphTabTrace('store', 'update_project_task_graph:start', {
      project_id: projectId,
      proposed: summarizeTaskGraphEdges(edges),
      busy: this.busy(),
    });
    await this.run(async () => {
      try {
        const tasks = await this.api.updateProjectTaskGraph(projectId, edges, options);
        logGraphTabTrace('store', 'update_project_task_graph:engine_returned', {
          project_id: projectId,
          task_count: tasks.length,
          returned_dependencies_sample: tasks.slice(0, 5).map((task) => ({
            task_id: task.task_id,
            dependencies: task.dependencies,
            sibling_dependencies: task.sibling_dependencies ?? [],
          })),
        });
        for (const task of tasks) this.replaceTask(task);
        const projects = await this.api.listProjects();
        const canonical = canonicalTaskGraphEdges(
          { task_graph_edges: edges },
          tasks,
        );
        this.projects.set(projects.map((item) => (
          item.project_id === projectId
            ? { ...item, task_graph_edges: canonical }
            : item
        )));
        logGraphTabTrace('store', 'update_project_task_graph:done', {
          project_id: projectId,
          canonical: summarizeTaskGraphEdges(canonical),
          ui_edges: summarizeTaskGraphEdges(this.taskGraphEdges()),
        });
        this.notice.set('Task graph updated.');
      } catch (error) {
        logGraphTabError('store', 'update_project_task_graph', error, { project_id: projectId });
        throw error;
      }
    });
    logGraphTabTrace('store', 'update_project_task_graph:finished', {
      project_id: projectId,
      error: this.error(),
      notice: this.notice(),
    });
  }

  private graphRecoveryTimer: ReturnType<typeof setInterval> | undefined;

  private stopGraphRecoveryAutoAdvance(): void {
    if (this.graphRecoveryTimer !== undefined) {
      clearInterval(this.graphRecoveryTimer);
      this.graphRecoveryTimer = undefined;
    }
  }

  syncGraphRecoveryAutoAdvance(): void {
    const project = this.project();
    const session = project?.graph_recovery_session;
    this.stopGraphRecoveryAutoAdvance();
    if (!session?.active || session.mode !== 'staged' || session.pending || session.paused) return;
    const ms = session.auto_advance_ms ?? 5000;
    this.graphRecoveryTimer = setInterval(() => {
      void this.tickGraphRecovery();
    }, ms);
  }

  async forceStartGraphRecovery(
    source: import('../core/task-graph-interactive-recovery').GraphRecoveryStorageSource,
  ): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      const project = await this.api.forceStartGraphRecovery(projectId, { source });
      this.applyProject(project);
      await this.reloadTasks();
      this.notice.set(
        source === 'git'
          ? 'Graph recovery started from task_graphs.json on the Source Branch (Git).'
          : 'Graph recovery started from local task files and project config.',
      );
      this.syncGraphRecoveryAutoAdvance();
    });
  }

  async tickGraphRecovery(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    const project = await this.api.tickGraphRecovery(projectId);
    this.applyProject(project);
    if (project.graph_recovery_session?.active) {
      await this.reloadTasks();
    }
    this.syncGraphRecoveryAutoAdvance();
    if (project.graph_recovery_session?.pending) {
      this.stopGraphRecoveryAutoAdvance();
    }
    if (!project.graph_recovery_session?.active) {
      this.stopGraphRecoveryAutoAdvance();
      await this.reloadTasks();
      this.notice.set('Task graph recovery complete.');
    }
  }

  async resolveGraphRecovery(
    resolution: import('../core/task-graph-interactive-recovery').GraphRecoveryResolution,
  ): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      const project = await this.api.resolveGraphRecovery(projectId, resolution);
      this.applyProject(project);
      await this.reloadTasks();
      if (project.graph_recovery_session?.pending) {
        this.notice.set('Choose how to connect the highlighted task graph link.');
        this.stopGraphRecoveryAutoAdvance();
      } else if (!project.graph_recovery_session?.active) {
        this.stopGraphRecoveryAutoAdvance();
        this.notice.set('Task graph recovery complete.');
      } else {
        this.syncGraphRecoveryAutoAdvance();
      }
    });
  }

  async saveTaskFromEditor(patch: Parameters<BattleplanStore['saveTask']>[0]): Promise<boolean> {
    const task = this.selectedTask();
    if (!task) return false;
    this.editorSaveError.set(null);
    this.pendingChangesPhase.set('saving');
    try {
      await this.run(async () => {
        const updated = await this.api.updateTask(task.project_id, task.task_id, patch);
        this.replaceTask(updated);
        await this.reloadTasks({ skipPendingRefresh: true });
        void this.api.listTaskMessages(task.task_id, { syncAgent: false }).then((page) => {
          if (this.watchingTaskChat(task.task_id, this.selection())) {
            this.applyTaskConversation(page);
          }
        }).catch(() => {
          // Conversation refresh is best-effort after editor save.
        });
      });
      if (this.error()) {
        this.editorSaveError.set(this.error());
        this.pendingChangesPhase.set('idle');
        return false;
      }
      this.schedulePendingChangesRefresh();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Save failed.';
      this.editorSaveError.set(message);
      this.pendingChangesPhase.set('idle');
      return false;
    }
  }

  async saveTask(patch: {
    title: string;
    dar?: string;
    initial_prompt?: string;
    output_type: OutputType;
    node_kind?: import('../core/task-node-kind').TaskNodeKind;
    lifecycle_phase?: import('../core/models').LifecyclePhase;
    repo_path?: string;
    execute_config?: import('../core/n8n-workflow').ExecuteTaskConfig;
    dependencies: string[];
    sibling_dependencies: string[];
    research_agent_id?: string;
    code_agent_id?: string;
    cursor_chat_link?: string;
    brief?: import('../core/task-brief').TaskBrief;
    regenerate_brief?: boolean;
  }): Promise<void> {
    const task = this.selectedTask();
    if (!task) return;
    await this.run(async () => {
      const updated = await this.api.updateTask(task.project_id, task.task_id, patch);
      this.replaceTask(updated);
      await this.reloadTasks();
      try {
        this.applyTaskConversation(await this.api.listTaskMessages(task.task_id));
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'Could not refresh task messages.';
        this.notice.set(`Task saved, but conversation refresh failed: ${detail}`);
      }
      if (!this.notice()) {
        this.notice.set('Task saved.');
      }
    });
  }

  async transition(taskId: string, status: TaskStatus, manual: boolean): Promise<void> {
    const task = this.tasks().find((item) => item.task_id === taskId);
    if (!task) return;
    if (manual) this.patchTaskStatus(taskId, status);
    await this.run(async () => {
      const updated = await this.api.transition(task.project_id, taskId, status, manual);
      this.replaceTask(updated);
      const result = await this.api.listTaskMessages(taskId, {
        syncAgent: false,
        reconcileStatus: manual ? false : undefined,
      });
      this.applyTaskConversation(result);
    });
    if (this.selection().kind === 'task') this.continueTaskWatch(taskId);
    this.syncDoingBackgroundWatches();
  }

  async executeTask(): Promise<void> {
    const task = this.selectedTask();
    if (!task) return;
    const taskId = task.task_id;
    const statusBeforeExecute = task.status;
    this.patchTaskStatus(taskId, 'DOING');
    this.agentComms.registerPendingReply(taskId);
    let runId: string | undefined;
    await this.run(async () => {
      const sent = await this.api.executeTask(taskId);
      runId = sent.run_id;
      this.rememberMessage(sent);
      this.applyTaskConversation(await this.api.listTaskMessages(taskId, { syncAgent: false }));
    });
    if (this.error()) {
      this.adoptGlobalErrorAsTaskPanel(taskId);
      this.patchTaskStatus(taskId, statusBeforeExecute);
      this.syncDoingBackgroundWatches();
      return;
    }
    if (runId) {
      this.chatAgentWaitMode.set('waiting');
      this.agentComms.ensureTaskWatch(taskId);
      this.syncDoingBackgroundWatches();
    }
  }

  async relocateMindmapLink(
    link: MindmapLinkRef,
    end: 'from' | 'to',
    dropNodeId: string,
  ): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.relocateMindmapLink(projectId, link, end, dropNodeId);
      await this.reloadTasks();
      this.notice.set('Link updated.');
    });
  }

  async executeChildren(parentTaskId: string): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      const started = await this.api.executeChildren(projectId, parentTaskId);
      await this.reloadTasks();
      if (started.length === 0) {
        this.notice.set('No child tasks are ready to execute.');
      } else {
        this.notice.set(`Started ${started.length} child task${started.length === 1 ? '' : 's'}.`);
      }
      const selection = this.selection();
      if (selection.kind === 'task' || selection.kind === 'subproject') {
        this.applyTaskConversation(await this.api.listTaskMessages(selection.taskId));
      }
      this.syncDoingBackgroundWatches();
    });
  }

  isTaskInOrchestrationScope(taskId: string): boolean {
    const run = this.graphOrchestrationRun();
    if (!run || !this.graphOrchestrationActive()) return false;
    return orchestrationScopeForRun(run, this.tasks()).has(taskId);
  }

  isOrchestrationTaskPaused(taskId: string): boolean {
    return this.graphOrchestrationRun()?.paused_task_ids.includes(taskId) ?? false;
  }

  isTaskOrchestrationExecuting(taskId: string): boolean {
    const run = this.graphOrchestrationRun();
    if (!run || !this.graphOrchestrationActive()) return false;
    return run.active_task_ids.includes(taskId);
  }

  async startGraphOrchestration(rootTaskId?: string): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      const project = await this.api.startGraphOrchestration(projectId, {
        rootTaskId,
        descendantsOnly: false,
      });
      this.applyProject(project);
      await this.reloadTasks();
      const blockerSummary = summarizeOrchestrationDispatchBlockers(
        this.orchestrationDispatchBlockers().map((row) => row.diagnostics),
      );
      if (blockerSummary) {
        this.notice.set(
          `${orchestrationRunLabel(project.graph_orchestration) ?? 'Task graph orchestration started.'}\nWaiting: ${blockerSummary}`,
        );
      } else {
        this.notice.set(orchestrationRunLabel(project.graph_orchestration) ?? 'Task graph orchestration started.');
      }
      this.ensureOrchestrationWatches(project);
    });
  }

  async approveOrchestrationCrossGraphPrerequisite(fromTaskId: string): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      const project = await this.api.approveOrchestrationCrossGraphPrerequisite(projectId, fromTaskId);
      this.applyProject(project);
      await this.reloadTasks();
      this.notice.set('Cross-graph prerequisite approved for this orchestration run.');
      this.ensureOrchestrationWatches(project);
    });
  }

  async loadDecisionLedger(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    const entries = await this.api.listDecisionLedgerEntries(projectId);
    this.decisionLedgerEntries.set(entries);
  }

  /** Shared ledger rows applicable to a task graph — never task-local copies. */
  applicableLedgerEntriesForTask(taskId: string): DecisionLedgerEntry[] {
    const project = this.project();
    if (!project) return [];
    const task = this.tasks().find((row) => row.task_id === taskId);
    if (!task) return [];
    return ledgerEntriesForTaskAnalyze(this.decisionLedgerEntries(), task, project);
  }

  taskTitleById(): Map<string, string> {
    return new Map(this.tasks().map((task) => [task.task_id, task.title]));
  }

  approveOrchestrationStructuralProposalInBackground(selectedOpIndexes?: number[]): void {
    const projectId = this.projectId() ?? this.project()?.project_id ?? null;
    if (!projectId) {
      this.orchestrationStructuralApplyPhase.set('failed');
      this.orchestrationStructuralApplyError.set('No active project for structural approval.');
      return;
    }
    if (this.orchestrationStructuralApplyPhase() === 'applying') return;
    const prevTaskIds = new Set(this.tasks().map((task) => task.task_id));
    this.orchestrationStructuralApplyPhase.set('applying');
    this.orchestrationStructuralApplyError.set(null);
    void (async () => {
      try {
        await this.api.approveOrchestrationStructuralProposal(projectId, selectedOpIndexes);
        const tasks = await this.api.listTasks(projectId);
        this.applyTasksList(tasks);
        await this.placeMindmapPinsForNewTasks(prevTaskIds);
        const fresh = (await this.api.listProjects()).find((item) => item.project_id === projectId);
        if (fresh) {
          this.applyProject(fresh);
        }
        this.orchestrationStructuralApplyPhase.set('idle');
        this.notice.set('Orchestration structural graph changes applied.');
        this.flushDeferredWorkspaceIngest();
      } catch (error) {
        this.orchestrationStructuralApplyPhase.set('failed');
        this.orchestrationStructuralApplyError.set(
          error instanceof Error ? error.message : 'Structural approval failed.',
        );
        this.flushDeferredWorkspaceIngest();
      }
    })();
  }

  rejectOrchestrationStructuralProposalInBackground(): void {
    const projectId = this.projectId() ?? this.project()?.project_id ?? null;
    if (!projectId) return;
    if (this.orchestrationStructuralApplyPhase() === 'applying') return;
    this.orchestrationStructuralApplyPhase.set('applying');
    this.orchestrationStructuralApplyError.set(null);
    void (async () => {
      try {
        await this.api.rejectOrchestrationStructuralProposal(projectId);
        const fresh = (await this.api.listProjects()).find((item) => item.project_id === projectId);
        if (fresh) {
          this.applyProject(fresh);
        }
        this.orchestrationStructuralApplyPhase.set('idle');
        this.notice.set('Orchestration structural proposal rejected.');
        this.flushDeferredWorkspaceIngest();
      } catch (error) {
        this.orchestrationStructuralApplyPhase.set('failed');
        this.orchestrationStructuralApplyError.set(
          error instanceof Error ? error.message : 'Structural rejection failed.',
        );
        this.flushDeferredWorkspaceIngest();
      }
    })();
  }

  private flushDeferredWorkspaceIngest(): void {
    if (!this.pendingWorkspaceAreas.length) return;
    void this.ingestWorkspaceChanges();
  }

  /** @deprecated Use approveOrchestrationStructuralProposalInBackground for UI actions. */
  async approveOrchestrationStructuralProposal(selectedOpIndexes?: number[]): Promise<void> {
    this.approveOrchestrationStructuralProposalInBackground(selectedOpIndexes);
    while (this.orchestrationStructuralApplyPhase() === 'applying') {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    if (this.orchestrationStructuralApplyPhase() === 'failed') {
      throw new Error(this.orchestrationStructuralApplyError() ?? 'Structural approval failed.');
    }
  }

  /** @deprecated Use rejectOrchestrationStructuralProposalInBackground for UI actions. */
  async rejectOrchestrationStructuralProposal(): Promise<void> {
    this.rejectOrchestrationStructuralProposalInBackground();
    while (this.orchestrationStructuralApplyPhase() === 'applying') {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    if (this.orchestrationStructuralApplyPhase() === 'failed') {
      throw new Error(this.orchestrationStructuralApplyError() ?? 'Structural rejection failed.');
    }
  }

  async runGraphAnalysisNow(graphId: string): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.runOnDemandGraphAnalysis(projectId, graphId);
      await this.reloadProjects();
      await this.refreshOrchestrationUiState();
    });
    if (!this.error()) this.notice.set('Graph analysis started.');
  }

  async revertGapAuditAmendment(auditId: string): Promise<void> {
    const projectId = this.projectId() ?? this.project()?.project_id ?? null;
    if (!projectId) {
      await this.run(async () => {
        throw new Error('Open a project before reverting gap audit amendments.');
      });
      return;
    }
    await this.run(async () => {
      await this.api.revertOrchestrationGapAuditAmendment(projectId, auditId);
      await this.reloadTasks();
      await this.reloadProjects();
      await this.refreshOrchestrationUiState();
    });
    if (!this.error()) this.notice.set('Gap audit amendment reverted.');
  }

  openNeedsAttentionApprovals(): void {
    this.needsAttentionDrawerOpen.set(true);
    this.needsAttentionActiveTab.set('approvals');
  }

  preferredNeedsAttentionTab(): 'approvals' | 'conflicts' | 'pending' {
    if (this.decisionConflictsPending().some((row) => row.status === 'pending')) return 'conflicts';
    if (this.decisionConfirmsPending().some((row) => row.status === 'pending')) return 'pending';
    return 'approvals';
  }

  openNeedsAttentionDrawer(tab?: 'approvals' | 'conflicts' | 'pending'): void {
    const resolved = tab ?? this.preferredNeedsAttentionTab();
    this.needsAttentionActiveTab.set(resolved);
    this.needsAttentionDrawerOpen.set(true);
  }

  closeNeedsAttentionDrawer(): void {
    this.needsAttentionDrawerOpen.set(false);
  }

  async resolveDecisionConflict(conflictId: string, status: 'resolved' | 'dismissed'): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.resolveDecisionConflict(projectId, conflictId, status);
      await this.reloadProjects();
    });
  }

  async mergeDecisionConflictReview(conflictId: string): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      const steer = await this.api.mergeDecisionConflictReview(projectId, conflictId);
      await this.reloadProjects();
      this.notice.set(steer ?? 'Review branch merged into working branch.');
    });
  }

  async rejectDecisionConflictReview(conflictId: string): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.rejectDecisionConflictReview(projectId, conflictId);
      await this.reloadProjects();
    });
  }

  async mergePlanningReview(reviewId: string): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      const steer = await this.api.mergePlanningReview(projectId, reviewId);
      await this.reloadProjects();
      this.notice.set(steer ?? 'E-review branch merged.');
    });
  }

  async retryTaskMergeRecovery(taskId: string): Promise<void> {
    await this.run(async () => {
      const updated = await this.api.retryTaskMergeRecovery(taskId);
      this.replaceTask(updated);
      this.continueTaskWatch(taskId);
      this.agentComms.ensureTaskWatch(taskId);
      this.notice.set('Retrying merge after manual recovery reset.');
      void this.finishApproveMerge(taskId);
    });
  }

  async rejectPlanningReview(reviewId: string): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.rejectPlanningReview(projectId, reviewId);
      await this.reloadProjects();
    });
  }

  async dispatchDevelopCiMergeFix(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.dispatchDevelopCiMergeFix(projectId);
      await this.reloadProjects();
    });
    if (!this.error()) this.notice.set('Merge fix steer sent to the project agent.');
  }

  async refreshDevelopCiAttention(force = false): Promise<void> {
    const projectId = this.projectId();
    if (!projectId || !this.project()?.repo_url?.trim()) return;
    if (!force && this.busy()) return;
    try {
      const state = await this.api.refreshDevelopCiAttention(projectId);
      await this.reloadProjects();
      if (state.status === 'green') {
        this.notice.set('Develop CI is green.');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.notice.set(message);
    }
  }

  async clearImpactAnalysisAttention(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.clearImpactAnalysisAttention(projectId);
      await this.reloadProjects();
    });
  }

  async createDecisionLedgerEntry(input: {
    decision_id: string;
    question: string;
    chosen_option: string;
    rationale?: string;
    scope: 'project' | 'graph';
    graph_id?: string;
  }): Promise<void> {
    const projectId = this.projectId();
    const project = this.project();
    if (!projectId || !project) return;
    const task = this.selectedTask();
    const decision_id = input.decision_id.trim();
    if (!decision_id || !input.question.trim() || !input.chosen_option.trim()) {
      this.error.set('Decision id, question, and chosen option are required.');
      return;
    }
    if (input.scope === 'graph' && !input.graph_id?.trim()) {
      this.error.set('Graph id is required for graph-scoped decisions.');
      return;
    }
    const at = new Date().toISOString();
    const scope = input.scope === 'graph'
      ? { kind: 'graph' as const, graph_id: input.graph_id!.trim() }
      : { kind: 'project' as const };
    const entry: import('../core/decision-ledger').DecisionLedgerEntry = {
      decision_id,
      question: input.question.trim(),
      chosen_option: input.chosen_option.trim(),
      rationale: input.rationale?.trim() || undefined,
      decided_by: 'human',
      decided_at: at,
      source_task_id: task?.task_id ?? projectId,
      scope,
      status: 'active',
    };
    await this.run(async () => {
      await this.api.recordDecisionEntries(projectId, [entry]);
      await this.loadDecisionLedger();
    });
    if (!this.error()) this.notice.set(`Decision ${decision_id} added to the ledger.`);
  }

  async updateDecisionLedgerEntry(
    decisionId: string,
    patch: Partial<Pick<import('../core/decision-ledger').DecisionLedgerEntry, 'chosen_option' | 'rationale' | 'question' | 'tags'>>,
  ): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.updateDecisionLedgerEntry(projectId, decisionId, patch);
      await this.loadDecisionLedger();
    });
  }

  async revokeDecisionLedgerEntry(decisionId: string): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.revokeDecisionLedgerEntry(projectId, decisionId);
      await this.loadDecisionLedger();
    });
  }

  async supersedeDecisionLedgerEntry(
    targetDecisionId: string,
    replacement: DecisionLedgerEntry,
  ): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.supersedeDecisionLedgerEntry(projectId, targetDecisionId, replacement);
      await this.loadDecisionLedger();
    });
  }

  async confirmPendingDecision(confirmId: string): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.confirmPendingDecision(projectId, confirmId);
      await this.reloadProjects();
      await this.loadDecisionLedger();
    });
  }

  async rejectPendingDecision(confirmId: string): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.api.rejectPendingDecision(projectId, confirmId);
      await this.reloadProjects();
    });
  }

  async comparePlanningReviewDiff(reviewBranch: string) {
    const projectId = this.projectId();
    if (!projectId) {
      return { ahead_by: 0, behind_by: 0, commits: [] as Array<{ sha: string; message: string }> };
    }
    return this.api.comparePlanningReviewDiff(projectId, reviewBranch);
  }

  private developCiPollTimer: ReturnType<typeof setTimeout> | undefined;
  private developCiPollBackoffMs = 60_000;

  scheduleDevelopCiPolling(): void {
    if (this.developCiPollTimer) clearTimeout(this.developCiPollTimer);
    const project = this.project();
    if (!project?.repo_url?.trim() || !project.github_pat?.trim()) return;
    const delay = this.developCiPollBackoffMs;
    this.developCiPollTimer = setTimeout(() => {
      void this.refreshDevelopCiAttention(false).finally(() => {
        this.developCiPollBackoffMs = Math.min(300_000, Math.floor(this.developCiPollBackoffMs * 1.25));
        this.scheduleDevelopCiPolling();
      });
    }, delay);
  }

  stopDevelopCiPolling(): void {
    if (this.developCiPollTimer) clearTimeout(this.developCiPollTimer);
    this.developCiPollTimer = undefined;
    this.developCiPollBackoffMs = 60_000;
  }

  async readProjectScoringConfig(projectId: string) {
    return this.api.readProjectScoringConfig(projectId);
  }

  async saveProjectScoringConfig(
    projectId: string,
    config: import('../core/scoring-config').ScoringConfigDocument,
  ): Promise<void> {
    await this.run(async () => {
      await this.api.saveProjectScoringConfig(projectId, config);
      await this.reloadProjects();
    });
  }

  async stopGraphOrchestration(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      await this.refreshOrchestrationUiState();
      const project = await this.api.stopGraphOrchestration(projectId);
      this.applyProject(project);
      await this.reloadTasks();
      this.notice.set('Task graph orchestration stopped.');
    });
  }

  async forceAdvanceOrchestrationTask(taskId?: string): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      const project = await this.api.forceAdvanceOrchestrationTask(projectId, taskId);
      this.applyProject(project);
      await this.reloadTasks();
      this.notice.set(
        taskId
          ? 'Forced orchestration advance for the selected in-flight task.'
          : 'Forced orchestration advance for in-flight tasks.',
      );
      this.ensureOrchestrationWatches(project);
    });
  }

  async toggleGraphOrchestrationPause(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    const run = this.graphOrchestrationRun();
    await this.run(async () => {
      const project = run?.status === 'paused'
        ? await this.api.resumeGraphOrchestration(projectId)
        : await this.api.pauseGraphOrchestration(projectId);
      this.applyProject(project);
      await this.reloadTasks();
      this.notice.set(orchestrationRunLabel(project.graph_orchestration) ?? 'Task graph orchestration updated.');
      this.ensureOrchestrationWatches(project);
    });
  }

  async toggleOrchestrationTaskPause(taskId: string): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    await this.run(async () => {
      const paused = this.isOrchestrationTaskPaused(taskId);
      const project = paused
        ? await this.api.resumeOrchestrationTask(projectId, taskId)
        : await this.api.pauseOrchestrationTask(projectId, taskId);
      this.applyProject(project);
      await this.reloadTasks();
      this.notice.set(paused ? 'Task resumed in orchestration run.' : 'Task paused (excluded from orchestration).');
      if (project.graph_orchestration?.status === 'running') this.ensureOrchestrationWatches(project);
    });
  }

  loadGraphOrchestrationTraceText(projectId?: string): string {
    const id = projectId ?? this.projectId();
    if (!id) return '';
    return this.api.getGraphOrchestrationTraceText(id);
  }

  clearGraphOrchestrationTrace(projectId?: string): void {
    const id = projectId ?? this.projectId();
    if (!id) return;
    this.api.clearGraphOrchestrationTrace(id);
  }

  async executeSubprojectChat(): Promise<void> {
    const editor = this.editorProject();
    if (!editor) return;
    let runId: string | undefined;
    let projectId = editor.project_id;
    await this.run(async () => {
      const result = await this.api.executeProjectChat(editor.project_id);
      runId = result.message.run_id;
      projectId = result.project.project_id;
      this.rememberMessage(result.message);
      this.projects.update((projects) => projects.map((item) => (
        item.project_id === result.project.project_id ? result.project : item
      )));
      this.applyConversation(await this.api.listProjectMessages(editor.project_id));
    });
    if (runId && !this.error()) {
      this.chatAgentWaitMode.set('waiting');
      this.agentComms.ensureProjectWatch(projectId);
      const task = this.selectedTask();
      if (task?.output_type === 'subproject') this.agentComms.ensureTaskWatch(task.task_id);
    }
  }

  async approveAgentBuildSpec(): Promise<void> {
    const selection = this.selection().kind;
    const buildMessage = CURSOR_EXECUTE_PLAN_USER_MESSAGE;
    const buildOptions = { mode: 'agent' as const };
    if (selection === 'project') {
      await this.sendProjectMessage(buildMessage, buildOptions);
      return;
    }
    if (selection === 'subproject') {
      await this.sendSubprojectMessage(buildMessage, buildOptions);
      return;
    }
    await this.sendTaskMessage(buildMessage, buildOptions);
  }

  private async sendSubprojectMessage(
    message: string,
    sendOptions?: { delivery?: 'steer'; mode?: 'agent' | 'plan' },
  ): Promise<void> {
    const editor = this.editorProject();
    if (!editor) return;
    const projectId = editor.project_id;
    let runId: string | undefined;
    this.chatAgentWaitMode.set('waiting');
    await this.run(async () => {
      const sent = await this.api.sendProjectMessage(projectId, message, sendOptions);
      runId = sent.run_id;
      this.rememberMessage(sent);
      await this.reloadProjects();
      this.applyConversation(await this.api.listProjectMessages(projectId, { syncAgent: false }));
    });
    if (runId && !this.error()) {
      this.agentComms.ensureProjectWatch(projectId);
    } else if (this.error()) {
      this.chatAgentWaitMode.set('idle');
    }
  }

  async requestGrillingFullDetails(question: GrillingQuestion): Promise<void> {
    const message = buildGrillingFullDetailsSteerMessage(question);
    const selection = this.selection();
    if (selection.kind === 'task' || selection.kind === 'subproject') {
      await this.sendTaskMessage(message, { delivery: 'steer' });
      return;
    }
    await this.sendProjectMessage(message, { delivery: 'steer' });
  }

  async acceptAgentGrillingRecommendations(questions: GrillingQuestion[]): Promise<void> {
    const message = formatGrillingReplyAcceptRecommendations(questions);
    if (this.selection().kind === 'project') {
      await this.sendProjectMessage(message);
      return;
    }
    await this.sendTaskMessage(message);
  }

  async sendTaskMessage(message: string, sendOptions?: { delivery?: 'steer'; mode?: 'agent' | 'plan' }): Promise<void> {
    let task = this.selectedTask();
    if (!task) return;
    const taskId = task.task_id;
    if (isBrainstormRootTask(task) && (isBrainstormingAbandoned(task) || task.status === 'DONE')) {
      await this.run(async () => {
        const patch: { brainstorming_abandoned: boolean; status?: TaskStatus; manual?: boolean } = {
          brainstorming_abandoned: false,
        };
        if (task!.status === 'DONE') {
          patch.status = 'DOING';
          patch.manual = true;
        }
        this.replaceTask(await this.api.updateTask(task!.project_id, taskId, patch));
      });
      if (this.error()) return;
      task = this.tasks().find((item) => item.task_id === taskId) ?? task;
    }
    const layeredSession = this.generateTasksSessionFor(taskId);
    if (layeredSession && isGenerateTasksEndCommand(message)) {
      await this.abortDiscoverySession(taskId, task.project_id);
    }
    if (layeredSession && isGraphCompleteCommand(message)) {
      const awaiting: GenerateTasksSessionState = {
        ...layeredSession,
        awaitingGraphJson: true,
      };
      this.generateTasksSession.set(awaiting);
      await this.persistDiscoverySession(task.project_id, awaiting);
    }
    this.clearTaskPanelError(taskId);
    this.patchTaskStatus(taskId, 'DOING');
    this.agentComms.registerPendingReply(taskId);
    this.chatAgentWaitMode.set('waiting');
    let runId: string | undefined;
    let watchProjectId: string | undefined;
    await this.run(async () => {
      const sent = await this.api.sendTaskMessage(taskId, message, sendOptions);
      runId = sent.run_id;
      this.rememberMessage(sent);
      if (task.output_type === 'subproject' && task.subproject_id) {
        watchProjectId = task.subproject_id;
        await this.reloadTasks();
        this.applyConversation(await this.api.listProjectMessages(task.subproject_id, { syncAgent: false }));
      } else {
        this.applyTaskConversation(await this.api.listTaskMessages(taskId, { syncAgent: false }));
      }
    });
    if (this.error()) {
      this.adoptGlobalErrorAsTaskPanel(taskId);
      this.patchTaskStatus(taskId, 'REVIEW');
      this.chatAgentWaitMode.set('idle');
      this.syncDoingBackgroundWatches();
      return;
    }
    if (runId) {
      if (watchProjectId) {
        this.agentComms.ensureProjectWatch(watchProjectId);
        this.agentComms.ensureTaskWatch(taskId);
      } else {
        if (this.generateTasksSessionFor(taskId)) {
          await this.waitForTaskAgentTurn(taskId, runId);
          await this.run(async () => {
            this.applyTaskConversation(await this.api.listTaskMessages(taskId));
          });
          await this.tryImportDiscoveryJson(task.project_id, taskId, runId);
        }
        this.agentComms.ensureTaskWatch(taskId);
      }
    } else {
      this.chatAgentWaitMode.set('idle');
    }
    this.syncDoingBackgroundWatches();
  }

  async approve(): Promise<void> {
    const task = this.selectedTask();
    if (!task) return;
    const taskId = task.task_id;
    this.patchTaskStatus(taskId, 'DOING');
    this.syncDoingBackgroundWatches();
    try {
      const prepared = await this.api.prepareApprove(taskId);
      this.replaceTask(prepared.task);
      this.rememberMessage(prepared.message);
      const local = await this.api.listTaskMessages(taskId, { syncAgent: false });
      this.applyTaskConversation(local);
      this.notice.set('Merging pull request in the background.');
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Could not start merge.');
      this.patchTaskStatus(taskId, 'REVIEW');
      this.syncDoingBackgroundWatches();
      return;
    }
    this.agentComms.registerPendingReply(taskId);
    this.agentComms.ensureTaskWatch(taskId);
    void this.finishApproveMerge(taskId);
  }

  async move(taskId: string, direction: -1 | 1): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    const reordered = reorderTaskIds(this.tasks(), taskId, direction);
    if (reordered === 'edge') {
      this.error.set(null);
      this.notice.set('No sibling task in that direction.');
      return;
    }
    if (reordered === 'missing') return;
    await this.run(async () => {
      this.applyTasksList(await this.api.reorderTasks(projectId, reordered));
    });
  }

  async deleteTask(taskId: string): Promise<void> {
    await this.deleteTasks([taskId]);
  }

  async deleteTasks(taskIds: readonly string[]): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    const unique = [...new Set(taskIds.map((id) => id.trim()).filter(Boolean))].filter((id) => id !== 'project');
    if (unique.length === 0) return;
    for (const taskId of unique) {
      this.agentComms.stopTaskWatch(taskId);
      this.taskChatCache.delete(taskId);
    }
    this.stopWatch();
    await this.run(async () => {
      for (const taskId of unique) {
        const task = this.tasks().find((item) => item.task_id === taskId);
        if (!task) continue;
        await this.api.deleteTask(task.project_id, taskId);
      }
      await this.reloadTasks();
      this.selection.set({ kind: 'project' });
      this.messages.set([]);
      this.artifacts.set([]);
      this.notice.set(unique.length === 1 ? 'Task deleted.' : `${unique.length} tasks deleted.`);
    });
    await this.run(async () => {
      this.applyConversation(await this.api.listProjectMessages(projectId));
    });
    this.continueProjectWatch(projectId);
  }

  async saveCodeOutput(output: Omit<TaskCodeOutput, 'task_id'>): Promise<void> {
    const task = this.selectedTask();
    if (!task) return;
    await this.run(async () => {
      const saved = await this.api.saveCodeOutput(task.task_id, output);
      this.codeOutputs.update((current) => ({ ...current, [task.task_id]: saved }));
      await this.reloadTask(task.task_id);
      this.notice.set('Code output saved.');
    });
  }

  async saveResearchOutput(output: Omit<TaskResearchOutput, 'task_id'>): Promise<void> {
    const task = this.selectedTask();
    if (!task) return;
    await this.run(async () => {
      const saved = await this.api.saveResearchOutput(task.task_id, output);
      this.researchOutputs.update((current) => ({ ...current, [task.task_id]: saved }));
      await this.reloadTask(task.task_id);
      this.notice.set('Research output saved.');
    });
  }

  codeOutput(taskId: string): TaskCodeOutput | null {
    return this.codeOutputs()[taskId] ?? null;
  }

  researchOutput(taskId: string): TaskResearchOutput | null {
    return this.researchOutputs()[taskId] ?? null;
  }

  private continueProjectWatch(projectId: string): void {
    this.agentComms.ensureProjectWatch(projectId);
    const agentId = this.projects().find((item) => item.project_id === projectId)?.cursor_agent_id;
    if (agentId && this.api.agentHasQueuedCursorRuns(agentId)) {
      this.chatAgentWaitMode.set('waiting');
    } else if (unansweredRun(this.messages())) {
      this.chatAgentWaitMode.set('waiting');
    }
  }

  private continueTaskWatch(taskId: string): void {
    this.agentComms.ensureTaskWatch(taskId);
    const task = this.tasks().find((item) => item.task_id === taskId);
    if (task) {
      this.syncChatAgentWaitForTask(task, this.messages());
    }
  }

  private subprojectCursorAgentId(subprojectId: string): string | undefined {
    return this.projects().find((item) => item.project_id === subprojectId)?.cursor_agent_id;
  }

  private syncDoingBackgroundWatches(): void {
    this.agentComms.syncTaskWatches(
      this.tasks(),
      (id) => this.subprojectCursorAgentId(id),
      (taskId) => this.taskChatCache.get(taskId)?.messages ?? [],
    );
    void this.api.syncAgentStatusWatches(this.tasks());
  }

  private async syncTaskPanelAfterOpen(
    taskId: string,
    kind: 'task' | 'subproject',
    existing: ProjectTask | undefined,
    generation: number,
  ): Promise<void> {
    if (generation !== this.panelRefreshGeneration) return;
    this.chatAgentSyncing.set(true);
    try {
      if (kind === 'subproject' && existing?.subproject_id) {
        const page = await this.api.listProjectMessages(existing.subproject_id);
        if (generation !== this.panelRefreshGeneration) return;
        const freshTask = this.tasks().find((item) => item.task_id === taskId) ?? existing;
        this.cacheSubprojectTaskChat(taskId, page, freshTask);
        this.applyConversation(page);
        this.continueProjectWatch(existing.subproject_id);
      } else {
        const result = await this.api.listTaskMessages(taskId);
        if (generation !== this.panelRefreshGeneration) return;
        this.applyTaskConversation(result);
        await this.refreshOutput(result.task);
        this.continueTaskWatch(taskId);
        const projectId = this.projectId();
        if (projectId) {
          await this.recoverDiscoveryProgress(projectId, taskId);
        }
      }
      if (generation === this.panelRefreshGeneration) {
        this.clearTaskPanelError(taskId);
      }
    } catch (error) {
      if (generation === this.panelRefreshGeneration) {
        this.setTaskPanelError(taskId, {
          message: error instanceof Error ? error.message : 'This task could not connect to the backend agent.',
          connectionFailed: true,
        });
      }
    } finally {
      if (generation === this.panelRefreshGeneration) {
        this.chatAgentSyncing.set(false);
      }
    }
  }

  private async syncProjectPanelAfterOpen(projectId: string, generation: number): Promise<void> {
    if (generation !== this.panelRefreshGeneration) return;
    this.chatAgentSyncing.set(true);
    try {
      const page = await this.api.listProjectMessages(projectId);
      if (generation !== this.panelRefreshGeneration) return;
      this.applyConversation(page);
      await this.refreshPendingChanges();
      this.continueProjectWatch(projectId);
    } catch (error) {
      if (generation === this.panelRefreshGeneration) {
        this.error.set(error instanceof Error ? error.message : 'Could not sync project chat.');
      }
    } finally {
      if (generation === this.panelRefreshGeneration) {
        this.chatAgentSyncing.set(false);
      }
    }
  }

  private async finishApproveMerge(taskId: string): Promise<void> {
    try {
      const merged = await this.api.executeApproveMerge(taskId);
      this.replaceTask(merged);
      const refreshed = await this.api.listTaskMessages(taskId, { syncAgent: false });
      this.applyTaskConversation(refreshed);
      await this.reloadTasks();
      await this.refreshPendingChanges();
      if (merged.status === 'DONE') {
        this.notice.set('Pull request merged. Task is DONE.');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Merge failed.';
      if (message.includes(BRANCH_SYNC_AGENT_SENTINEL)) {
        const refreshed = await this.api.listTaskMessages(taskId, { syncAgent: false });
        this.applyTaskConversation(refreshed);
        this.continueTaskWatch(taskId);
        this.agentComms.ensureTaskWatch(taskId);
        this.notice.set('Working branch is behind source — syncing; Battleplan will retry the merge automatically when branches match.');
      } else if (message.includes(MERGE_CONFLICT_AGENT_RECOVERY_SENTINEL)) {
        const refreshed = await this.api.listTaskMessages(taskId);
        this.applyTaskConversation(refreshed);
        this.continueTaskWatch(taskId);
        this.agentComms.ensureTaskWatch(taskId);
        this.notice.set('Merge conflict — the task agent is resolving it.');
      } else {
        this.setTaskPanelError(taskId, { message, connectionFailed: false });
        const refreshed = await this.api.listTaskMessages(taskId, { syncAgent: false });
        this.applyTaskConversation(refreshed);
        if (refreshed.task.status === 'REVIEW') {
          this.patchTaskStatus(taskId, 'REVIEW');
        }
      }
    } finally {
      this.syncDoingBackgroundWatches();
    }
  }

  private async finishReleaseProjectChanges(projectId: string): Promise<void> {
    let runId: string | undefined;
    try {
      const message = await this.api.executeReleaseProjectChanges(projectId);
      runId = message.run_id ?? undefined;
      await this.refreshPendingChanges();
      const page = await this.api.listProjectMessages(projectId, { syncAgent: false });
      this.projects.update((projects) => projects.map((item) => (
        item.project_id === page.project?.project_id && page.project ? page.project : item
      )));
      if (this.watchingProjectChat(projectId)) this.applyConversation(page);
      this.notice.set('Release merge complete. Version bump agent started.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Release failed.';
      if (message.includes(BRANCH_SYNC_AGENT_SENTINEL)) {
        try {
          this.applyConversation(await this.api.listProjectMessages(projectId, { syncAgent: false }));
        } catch {
          // ignore secondary failure
        }
        this.notice.set('Release: source branch is behind Target — the project agent is syncing. Retry Release Changes after the push.');
        this.agentComms.ensureProjectWatch(projectId);
      } else if (message.includes(MERGE_CONFLICT_AGENT_RECOVERY_SENTINEL)) {
        try {
          this.applyConversation(await this.api.listProjectMessages(projectId, { syncAgent: false }));
        } catch {
          // ignore secondary failure
        }
        this.notice.set('Release merge conflict — the project agent is resolving it. Retry Release Changes after the push.');
        this.agentComms.ensureProjectWatch(projectId);
      } else {
        this.error.set(message);
        try {
          const page = await this.api.listProjectMessages(projectId, { syncAgent: false });
          this.applyConversation(page);
        } catch {
          // ignore secondary failure
        }
        return;
      }
      this.error.set(message);
      return;
    }
    if (runId) {
      this.chatAgentWaitMode.set('waiting');
      this.agentComms.ensureProjectWatch(projectId);
    }
    this.syncDoingBackgroundWatches();
  }

  private cacheTaskConversation(result: { messages: ChatMessage[]; task: ProjectTask; artifacts: ChatArtifact[] }): void {
    this.taskChatCache.set(result.task.task_id, {
      messages: result.messages,
      artifacts: result.artifacts ?? [],
      task: cloneProjectTask(result.task),
    });
  }

  private cacheSubprojectTaskChat(taskId: string, page: ConversationPage, task: ProjectTask): void {
    this.taskChatCache.set(taskId, {
      messages: page.messages,
      artifacts: page.artifacts ?? [],
      task: cloneProjectTask(task),
    });
  }

  private applyCachedTaskSnapshot(taskId: string, cachedTask: ProjectTask): void {
    const live = this.tasks().find((item) => item.task_id === taskId);
    const subprojectAgentId = live?.subproject_id ? this.subprojectCursorAgentId(live.subproject_id) : undefined;
    const pollActive = live
      ? taskBackgroundPollActive(live, subprojectAgentId, this.agentComms.isTaskPolling(taskId))
      : this.agentComms.isTaskPolling(taskId);
    const merged = coalesceCachedTaskStatus(live, { ...cachedTask, task_id: taskId }, pollActive);
    this.replaceTask(merged);
    this.taskChatCache.set(taskId, {
      messages: this.messages(),
      artifacts: this.artifacts(),
      task: cloneProjectTask(merged),
    });
  }

  private watchProject(projectId: string, _runId: string): Promise<void> {
    this.agentComms.ensureProjectWatch(projectId);
    this.chatAgentWaitMode.set('waiting');
    return Promise.resolve();
  }

  private watchingTaskChat(taskId: string, selection: Selection): boolean {
    if (selection.kind === 'task' || selection.kind === 'subproject') return selection.taskId === taskId;
    return false;
  }

  private watchingProjectChat(projectId: string): boolean {
    const selection = this.selection();
    if (selection.kind === 'project') return this.projectId() === projectId;
    if (selection.kind === 'subproject') {
      const task = this.selectedTask();
      return task?.subproject_id === projectId;
    }
    return false;
  }

  private watchTask(taskId: string, _runId: string): Promise<void> {
    this.agentComms.ensureTaskWatch(taskId);
    this.chatAgentWaitMode.set('waiting');
    return Promise.resolve();
  }

  private stopWatch(): void {
    this.chatAgentWaitMode.set('idle');
  }

  private applyConversation(page: ConversationPage): void {
    this.messages.set(page.messages);
    this.artifacts.set(page.artifacts ?? []);
    if (this.watchingProjectChat(this.projectId() ?? '')) {
      this.chatLatestAgentRun.set(page.latestAgentRun);
      this.chatPendingCursorDialog.set(page.pendingCursorDialog ?? []);
      if (page.cursorUsePlanMode !== undefined) {
        this.cursorUsePlanMode.set(page.cursorUsePlanMode);
      }
    }
    if (page.project) {
      this.projects.update((projects) => projects.map((item) => (
        item.project_id === page.project!.project_id ? page.project! : item
      )));
      const rootId = this.projectId();
      if (rootId && page.project.project_id === rootId) {
        this.syncProjectContext(page.project);
      }
    }
  }

  private applyTaskConversation(result: {
    messages: ChatMessage[];
    task: ProjectTask;
    artifacts: ChatArtifact[];
    latestAgentRun?: AgentRunTextSource;
    pendingCursorDialog?: import('../core/agent-interaction-prompt').GrillingQuestion[];
    cursorUsePlanMode?: boolean;
  }): void {
    const taskId = result.task.task_id;
    const live = this.tasks().find((item) => item.task_id === taskId);
    const previous = live?.status;
    const subprojectAgentId = live?.subproject_id ? this.subprojectCursorAgentId(live.subproject_id) : undefined;
    const inbound = cloneProjectTask({ ...result.task, task_id: taskId });
    const backgroundPollActive = taskBackgroundPollActive(
      live,
      subprojectAgentId,
      this.agentComms.isTaskPolling(taskId),
    );
    const pollActive = shouldCoalesceInboundTaskStatus(
      live,
      inbound,
      result.messages,
      backgroundPollActive,
      result.latestAgentRun,
    );
    const task = coalesceCachedTaskStatus(live, inbound, pollActive);
    this.cacheTaskConversation({ ...result, task });
    this.replaceTask(task);
    if (previous !== task.status) {
      this.syncDoingBackgroundWatches();
    }
    if (this.watchingTaskChat(taskId, this.selection())) {
      this.messages.set(result.messages);
      this.artifacts.set(result.artifacts ?? []);
      this.chatLatestAgentRun.set(result.latestAgentRun);
      this.chatPendingCursorDialog.set(result.pendingCursorDialog ?? []);
      if (result.cursorUsePlanMode !== undefined) {
        this.cursorUsePlanMode.set(result.cursorUsePlanMode);
      }
      this.syncChatAgentWaitForTask(result.task, result.messages, result.latestAgentRun);
    }
  }

  async setCursorUsePlanMode(usePlanMode: boolean): Promise<void> {
    const selection = this.selection();
    this.cursorPlanModeSaving.set(true);
    try {
      if (selection.kind === 'project') {
        const project = this.project();
        if (!project) return;
        this.cursorUsePlanMode.set(usePlanMode);
        const updated = await this.api.setProjectCursorPlanMode(project.project_id, usePlanMode);
        this.projects.update((items) => items.map((item) => (
          item.project_id === updated.project_id ? updated : item
        )));
        this.syncProjectContext(updated);
        return;
      }
      if (selection.kind === 'task' || selection.kind === 'code' || selection.kind === 'research') {
        const task = this.selectedTask();
        if (!task) return;
        this.cursorUsePlanMode.set(usePlanMode);
        const updated = await this.api.setTaskCursorPlanMode(task.task_id, usePlanMode);
        this.replaceTask(updated);
      }
    } finally {
      this.cursorPlanModeSaving.set(false);
    }
  }

  private syncChatAgentWaitForTask(
    task: ProjectTask,
    messages: ChatMessage[],
    latestAgentRun?: AgentRunTextSource,
  ): void {
    const agentId = task.cursor_agent_id;
    if (agentId && this.api.agentHasQueuedCursorRuns(agentId)) {
      this.chatAgentWaitMode.set('waiting');
      return;
    }
    if (task.latest_run_id && taskTurnAwaitingCompletion(messages, task.task_id, task.latest_run_id, latestAgentRun)) {
      this.chatAgentWaitMode.set('waiting');
      return;
    }
    this.chatAgentWaitMode.set('idle');
  }

  private waitForTaskAgentTurn(taskId: string, runId: string): Promise<void> {
    this.agentComms.ensureTaskWatch(taskId);
    return new Promise((resolve) => {
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        unsub();
        resolve();
      };
      const unsub = this.agentComms.observeTask(taskId, (update) => {
        if (hasAssistant(update.messages, runId, update.latestAgentRun)) done();
      });
      setTimeout(done, POLL_ATTEMPTS * POLL_INTERVAL_MS);
    });
  }

  private rememberMessage(message: ChatMessage): void {
    this.messages.update((messages) => messages.some((item) => item.message_id === message.message_id)
      ? messages
      : [...messages, message]);
  }

  private async reloadProjects(): Promise<void> {
    this.projects.set(await this.api.listProjects());
    const projectId = this.projectId();
    if (projectId) {
      try {
        await this.projectService.reload(projectId);
      } catch {
        // keep existing project context cache
      }
    }
  }

  /** When a project is loaded (cold open or restored tab), re-sync orchestration and agent watches. */
  private async recoverGraphOrchestrationForProject(projectId: string): Promise<void> {
    let project = this.projects().find((item) => item.project_id === projectId);
    if (!project) {
      project = (await this.api.listProjects()).find((item) => item.project_id === projectId);
      if (project) {
        this.projects.update((items) => {
          if (items.some((item) => item.project_id === projectId)) return items;
          return [...items, project!];
        });
      }
    }
    if (!project || !isOrchestrationRunActive(project.graph_orchestration)) return;
    const updated = await this.api.reconcileGraphOrchestration(projectId);
    this.applyProject(updated);
    this.ensureOrchestrationWatches(updated);
  }

  private applyProject(project: Project): void {
    this.projects.update((items) => items.map((item) => (
      item.project_id === project.project_id ? project : item
    )));
    this.syncProjectContext(project);
    if (this.projectId() === project.project_id) {
      void this.loadDecisionLedger();
      this.scheduleDevelopCiPolling();
    }
  }

  private syncProjectContext(project: Project): void {
    this.projectService.patchProject(project);
  }

  private ensureOrchestrationWatches(project: Project): void {
    this.syncDoingBackgroundWatches();
    const tasks = this.tasks();
    for (const taskId of project.graph_orchestration?.active_task_ids ?? []) {
      const task = tasks.find((item) => item.task_id === taskId);
      if (task && (task.status === 'DOING' || task.status === 'REVIEW')) {
        this.agentComms.ensureTaskWatch(taskId);
      }
    }
  }

  private async reloadTasks(options?: { skipPendingRefresh?: boolean }): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    const tasks = await this.api.listTasks(projectId);
    this.applyTasksList(tasks);
    const code: Record<string, TaskCodeOutput | null> = {};
    const research: Record<string, TaskResearchOutput | null> = {};
    await Promise.all(tasks.map(async (task) => {
      if (task.output_type === 'code') code[task.task_id] = await this.api.getCodeOutput(task.task_id);
      else if (task.output_type === 'research') research[task.task_id] = await this.api.getResearchOutput(task.task_id);
    }));
    this.codeOutputs.set(code);
    this.researchOutputs.set(research);
    if (!options?.skipPendingRefresh) {
      await this.refreshPendingChanges();
    }
    const fresh = (await this.api.listProjects()).find((item) => item.project_id === projectId);
    if (fresh) {
      this.applyProject(fresh);
      if (isOrchestrationRunActive(fresh.graph_orchestration)) this.ensureOrchestrationWatches(fresh);
    }
    this.syncDoingBackgroundWatches();
    this.syncGraphRecoveryAutoAdvance();
  }

  /** Reload tasks and orchestration run state after background agent sync (mindmap + watches). */
  private async refreshOrchestrationUiState(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    const generation = ++this.orchestrationRefreshGeneration;
    try {
      const tasks = await this.api.listTasks(projectId);
      if (generation !== this.orchestrationRefreshGeneration) return;
      this.applyTasksList(tasks);
      const fresh = (await this.api.listProjects()).find((item) => item.project_id === projectId);
      if (generation !== this.orchestrationRefreshGeneration) return;
      if (fresh) {
        this.applyProject(fresh);
        if (isOrchestrationRunActive(fresh.graph_orchestration)) this.ensureOrchestrationWatches(fresh);
      }
      this.syncDoingBackgroundWatches();
    } catch {
      // Transient failures should not break foreground polls.
    }
  }

  private resumeWatchForSelection(): void {
    const projectId = this.projectId();
    if (!projectId) return;
    const selection = this.selection();
    if (selection.kind === 'project') this.continueProjectWatch(projectId);
    else if (selection.kind === 'task' || selection.kind === 'subproject') this.continueTaskWatch(selection.taskId);
    this.syncDoingBackgroundWatches();
  }

  private async refreshOutput(task: ProjectTask): Promise<void> {
    if (task.output_type === 'code') {
      const output = await this.api.getCodeOutput(task.task_id);
      this.codeOutputs.update((current) => ({ ...current, [task.task_id]: output }));
    } else {
      const output = await this.api.getResearchOutput(task.task_id);
      this.researchOutputs.update((current) => ({ ...current, [task.task_id]: output }));
    }
  }

  private async reloadTask(taskId: string): Promise<void> {
    const result = await this.api.listTaskMessages(taskId);
    this.upsertTask(result.task);
  }

  /**
   * Single write path for persisted task rows in UI state. Updates `tasks()`, syncs chat cache,
   * and refreshes agent session watches so mindmap and task panels observe the same row.
   */
  private upsertTask(task: ProjectTask): void {
    this.tasks.update((tasks) => upsertProjectTaskInList(tasks, task));
    this.syncCachedTaskRow(task);
    this.syncDoingBackgroundWatches();
  }

  /** @deprecated Use upsertTask — kept as alias for existing call sites. */
  private replaceTask(task: ProjectTask): void {
    this.upsertTask(task);
  }

  isMindmapTaskHighlighted(taskId: string): boolean {
    return this.mindmapHighlightedTaskIds().includes(taskId);
  }

  private scheduleWorkspaceIngest(projectId: string, areas: WorkspaceChangeArea[]): void {
    const activeId = this.projectId();
    if (activeId && projectId !== activeId) return;
    if (!activeId && !this.projects().some((item) => item.project_id === projectId)) return;
    if (!activeId) {
      this.workspaceIngestProjectId = projectId;
      this.pendingWorkspaceAreas = mergeWorkspaceAreas(this.pendingWorkspaceAreas, areas);
      return;
    }
    if (this.orchestrationStructuralApplyPhase() === 'applying') {
      this.pendingWorkspaceAreas = mergeWorkspaceAreas(this.pendingWorkspaceAreas, areas);
      return;
    }
    this.pendingWorkspaceAreas = mergeWorkspaceAreas(this.pendingWorkspaceAreas, areas);
    const urgent = areas.some((area) => area === 'needs_attention' || area === 'orchestration');
    if (this.workspaceIngestTimer) clearTimeout(this.workspaceIngestTimer);
    if (urgent) {
      this.workspaceIngestTimer = undefined;
      void this.ingestWorkspaceChanges();
      return;
    }
    this.workspaceIngestTimer = setTimeout(() => {
      void this.ingestWorkspaceChanges();
    }, 80);
  }

  private async ingestWorkspaceChanges(): Promise<void> {
    const projectId = this.projectId();
    if (!projectId) return;
    const project = this.project();
    if (!project) return;
    const areas = [...this.pendingWorkspaceAreas];
    this.pendingWorkspaceAreas = [];
    this.workspaceIngestProjectId = null;
    if (areas.includes('ledger')) {
      await this.loadDecisionLedger();
    }
    if (areas.includes('needs_attention') || areas.includes('project')) {
      await this.reloadProjects();
    }
    const prevIds = new Set(this.tasks().map((task) => task.task_id));
    await this.refreshOrchestrationUiState();
    await this.placeMindmapPinsForNewTasks(prevIds);
  }

  private async placeMindmapPinsForNewTasks(previousTaskIds: Set<string>): Promise<void> {
    const projectId = this.projectId();
    const project = this.project();
    if (!projectId || !project) return;
    const nextTasks = this.tasks();
    const newTasks = nextTasks.filter((task) => !previousTaskIds.has(task.task_id));
    if (!newTasks.length) return;
    const edges = graphEdgesForRun(project, nextTasks);
    const placed: string[] = [];
    for (const task of newTasks) {
      if (task.map_x !== undefined && task.map_y !== undefined) continue;
      const pin = suggestMindmapPinForNewTask({ project, task, tasks: nextTasks, edges });
      if (!pin) continue;
      const updated = await this.api.updateTask(projectId, task.task_id, { map_x: pin.x, map_y: pin.y });
      this.upsertTask(updated);
      placed.push(task.task_id);
    }
    if (placed.length) {
      this.flashMindmapTasks(placed);
    }
  }

  private flashMindmapTasks(taskIds: string[]): void {
    const merged = [...new Set([...this.mindmapHighlightedTaskIds(), ...taskIds])];
    this.mindmapHighlightedTaskIds.set(merged);
    if (this.mindmapHighlightTimer) clearTimeout(this.mindmapHighlightTimer);
    this.mindmapHighlightTimer = setTimeout(() => {
      const remaining = this.mindmapHighlightedTaskIds().filter((id) => !taskIds.includes(id));
      this.mindmapHighlightedTaskIds.set(remaining);
    }, 2400);
  }

  /** Replace the full task list after engine load (reload, reorder, tab restore). */
  private applyTasksList(tasks: ProjectTask[]): void {
    this.tasks.set(tasks);
    for (const task of tasks) this.syncCachedTaskRow(task);
    this.syncDoingBackgroundWatches();
  }

  private syncCachedTaskRow(task: ProjectTask): void {
    const cached = this.taskChatCache.get(task.task_id);
    if (!cached) return;
    this.taskChatCache.set(task.task_id, {
      ...cached,
      task: cloneProjectTask(task),
    });
  }

  /** Optimistic root project status before async engine calls complete. */
  private patchRootProjectStatus(projectId: string, status: TaskStatus): void {
    const timestamp = new Date().toISOString();
    this.projects.update((projects) => projects.map((item) => (
      item.project_id === projectId
        ? { ...item, status, updated_at: timestamp }
        : item
    )));
  }

  /** Optimistic status for mindmap/kanban before async engine calls complete. */
  private patchTaskStatus(taskId: string, status: TaskStatus): void {
    const current = this.tasks().find((item) => item.task_id === taskId);
    if (!current || current.status === status) return;
    const patched = cloneProjectTask({ ...current, status, updated_at: new Date().toISOString() });
    this.replaceTask(patched);
    const cached = this.taskChatCache.get(taskId);
    if (cached) {
      this.taskChatCache.set(taskId, {
        ...cached,
        task: cloneProjectTask(patched),
      });
    }
  }

  private setTaskPanelError(taskId: string, error: TaskPanelErrorState): void {
    this.taskPanelErrors.update((current) => ({ ...current, [taskId]: error }));
  }

  private clearTaskPanelError(taskId: string): void {
    this.taskPanelErrors.update((current) => {
      if (!(taskId in current)) return current;
      const next = { ...current };
      delete next[taskId];
      return next;
    });
  }

  private adoptGlobalErrorAsTaskPanel(taskId: string, connectionFailed = false): void {
    const message = this.error();
    if (!message) return;
    this.setTaskPanelError(taskId, { message, connectionFailed });
    this.error.set(null);
  }

  private async run(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      await work();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Request failed.');
    } finally {
      this.busy.set(false);
    }
  }

  private cancelEditorLoading(): void {
    this.editorLoadGeneration++;
    this.editorLoading.set(false);
  }

  private async withEditorLoading(work: () => Promise<void>): Promise<void> {
    const generation = ++this.editorLoadGeneration;
    this.editorLoading.set(true);
    try {
      await work();
    } finally {
      if (generation === this.editorLoadGeneration) {
        this.editorLoading.set(false);
      }
    }
  }
}

function unansweredRun(messages: ChatMessage[]): string | undefined {
  const answered = new Set(
    messages
      .filter((message) => message.role === 'assistant' && message.run_id && isWorkflowTerminalAgentReply(message.content))
      .map((message) => message.run_id),
  );
  return [...messages].reverse().find((message) => message.role === 'user' && message.run_id && !answered.has(message.run_id))?.run_id;
}

function unansweredRunForTask(messages: ChatMessage[], taskId: string): string | undefined {
  const scoped = messages.filter((message) => message.scope === 'task' && message.task_id === taskId);
  return unansweredRun(scoped);
}

function hasAssistant(
  messages: ChatMessage[],
  runId: string,
  latestRun?: AgentRunTextSource,
): boolean {
  return messages.some((message) => (
    message.run_id === runId
    && message.role === 'assistant'
    && agentTurnMayCompleteWorkflow(message.content, latestRun)
  ));
}

function hasUserRun(messages: ChatMessage[], runId: string): boolean {
  return messages.some((message) => message.run_id === runId && message.role === 'user');
}

export type { TaskNode };
