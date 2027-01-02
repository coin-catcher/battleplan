import { Component, computed, effect, ElementRef, HostListener, inject, NgZone, OnInit, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type {
  AgentKind,
  AgentOptionValue,
  AgentType,
  ChatArtifact,
  ChatMessage,
  OutputType,
  ProjectAgent,
  ProjectTask,
  TaskStatus,
} from './core/models';
import { TASK_STATUSES } from './core/models';
import {
  currentWorkingBranchProject,
  currentWorkingBranchTask,
  sourceBranch,
  targetBranch,
} from './core/git-branch-policy';
import { releaseSourceBranch, releaseTargetBranch } from './core/pending-changes';
import {
  displayReleasePostMergePrompt,
  normalizeReleasePostMergePromptForSave,
} from './core/release-version';
import { updateInstallStepStatus as resolveUpdateInstallStepStatus } from './core/update-install-ui';
import {
  fieldsFromTaskEditorKind,
  MINDMAP_CONNECT_TASK_KINDS,
  mindmapConnectDefaultTitle,
  mindmapConnectTaskLabel,
  taskEditorKindFromTask,
  type MindmapConnectTaskKind,
  type TaskEditorKind,
} from './core/task-editor-kind';
import {
  agentLogoPublicPath,
  agentModelOptionDefinition,
  agentOptionRows,
  agentTypesForKind,
  applyAgentTypeChange,
  defaultOptionValues,
  getAgentTypeDefinition,
  isAgentOptionVisible,
  mergeAgentOptions,
} from './core/agent-types';
import { agentCredentialFieldLabel, agentUsesServiceAccountJson } from './core/agent-api-key';
import { applyDynamicModelsToOptions, selectChoicesForOption } from './core/agent-connection';
import type { AgentOptionDefinition } from './core/agent-types';
import { isAgentDraftId } from './core/agent-id';
import { AgentStatsComponent } from './components/agent-stats/agent-stats.component';
import { NeedsAttentionDrawerComponent } from './components/needs-attention-drawer/needs-attention-drawer.component';
import { ScoringConfigFormComponent } from './components/scoring-config-form/scoring-config-form.component';
import { ProjectDecisionsTabComponent } from './components/project-decisions-tab/project-decisions-tab.component';
import { ProjectAnalysisTabComponent } from './components/project-analysis-tab/project-analysis-tab.component';
import type { DecisionLedgerEntry } from './core/decision-ledger';
import {
  ANSWERED_FROM_LEDGER_NOTE,
  ledgerEntryForGrillingQuestion,
  ledgerEntryProvenanceLabel as formatLedgerEntryProvenance,
} from './core/decision-ledger-ui';
import {
  defaultScoringConfig,
  type ScoringConfigDocument,
} from './core/scoring-config';
import { AgentConnectionService } from './data/agent-connection.service';
import { buildChatTimeline, type ChatTimelineItem } from './core/chat-timeline';
import { isMarkdownPath, prepareMarkdown } from './core/markdown';
import { MINDMAP_THEMES, normalizeMindmapTheme, type MindmapThemeId } from './core/mindmap-theme';
import { applyTheme, THEMES, type ThemeId } from './core/themes';
import { AppPreferences } from './data/app-preferences.service';
import { electronBridge, isElectronApp } from './data/electron-bridge';
import { CursorKey } from './data/cursor-key.service';
import { ProjectPortability } from './data/project-portability.service';
import {
  cardinalAnchor,
  CONNECT_ARROW_LENGTH_PX,
  layoutMindmap,
  mindmapEdgeSvgAttributes,
  mindmapNodesInWorldRect,
  normalizeWorldRect,
  offsetFromCardinal,
  pickCardinalEdge,
  pickConnectHoverSide,
  pickNorthWestCorner,
  pointerToWorld,
  type CardinalDirection,
  type MindmapEdge,
  type MindmapNode,
  mindmapNodeAtPoint,
  type WorldRect,
} from './core/mindmap';
import { graphEdgesForMindmap } from './core/task-ready';
import type { GraphRecoveryStorageSource } from './core/task-graph-interactive-recovery';
import { withRecoveryMapPositions } from './core/graph-recovery-placement';
import { MindmapPlacementService } from './state/mindmap-placement.service';
import { linkKey, type MindmapLinkRef } from './core/link-relocation';
import {
  clampMindmapZoom,
  mindmapScrollFromView,
  mindmapViewCenteredOnWorldPoint,
  mindmapViewFromScroll,
  type MindmapViewState,
} from './core/project-ui-state';
import { MarkdownComponent } from 'ngx-markdown';
import { editorPanelDirty } from './core/editor-dirty';
import { buildTaskEditorSavePatch } from './core/task-editor-save';
import { taskDar, taskInitialPrompt } from './core/task-fields';
import {
  buildDefaultTaskBrief,
  emptyTaskBrief,
  mergeTaskBriefWithDefaults,
  taskEditorRepoPathBaseline,
  TASK_BRIEF_FIELDS,
  type TaskBrief,
} from './core/task-brief';
import { applyTaskBriefDefaults } from './core/task-lifecycle';
import { workflowHintForTask } from './core/task-workflow-lifecycle';
import {
  buildKanbanBoard,
  listKanbanScopeOptions,
  type KanbanScopeId,
} from './core/kanban-board';
import {
  edgeKey,
  incomingEdges,
  outgoingEdges,
  accidentalDependencyCycleTitleLines,
  accidentalDependencyCycles,
  ACCIDENTAL_DEPENDENCY_CYCLE_MESSAGE,
  taskGraphValidationOptionsForProject,
  replaceTaskTreeParent,
  taskEdgeKindLabel,
  taskGraphEdgesBeforeMutation,
  TASK_EDGE_KINDS,
  validateTaskGraphEdges,
  wouldTreeParentCreateCycle,
  type TaskEdgeKind,
  type TaskGraphEdge,
} from './core/task-graph';
import {
  logGraphTabDisposition,
  logGraphTabError,
  logGraphTabTrace,
  summarizeTaskGraphEdges,
} from './core/task-graph-tab-debug';
import { normalChildIds, normalParentIds, pickPrimaryParentId, rootTaskIds } from './core/dependencies';
import { libraryAgentsForKind, taskResearchChatStarted } from './core/agent-bindings';
import { BattleplanStore } from './state/battleplan-store.service';
import { isDiscoveryRootTask as taskIsDiscoveryRoot } from './core/task-generate-eligibility';
import {
  isBrainstormRootTask,
  isBrainstormingAbandoned,
} from './core/brainstorm-session';
import { TASK_GRAPHS_FORMAT_UPGRADE_BODY } from './core/task-graphs-migrate';
import {
  MINDMAP_PLACEMENT_MIGRATE_OFFER_BODY,
  MINDMAP_PLACEMENT_MIGRATE_OFFER_TITLE,
  MINDMAP_PLACEMENT_MIGRATE_REVIEW_BODY,
  MINDMAP_PLACEMENT_MIGRATE_REVIEW_TITLE,
  mindmapNeedsInteractivePlacementMigration,
} from './core/mindmap-placement-migration';
import {
  PLAN_ARTIFACT_PATH_RE,
  resolveAgentInteractionPrompt,
  resolvePlanBuildEligibility,
  type PlanBuildEligibility,
} from './core/agent-interaction-prompt';
import {
  BATTLEPLAN_PROMPT_DEFINITIONS,
  battleplanPromptFormFromProject,
  normalizePromptOverridesForSave,
  type BattleplanPromptId,
} from './core/battleplan-prompt-config';
import { battleplanProjectDir } from './core/battleplan-storage';
import { ExternalLinksClickDirective } from './core/external-link-click.directive';
import { CollapsibleSectionComponent } from './components/collapsible-section/collapsible-section.component';
import { GrillingQuestionsComponent } from './components/grilling-questions/grilling-questions.component';
import type { GrillingQuestion } from './core/agent-interaction-prompt';

@Component({
  selector: 'app-root',
  imports: [
    FormsModule,
    MarkdownComponent,
    AgentStatsComponent,
    NeedsAttentionDrawerComponent,
    ScoringConfigFormComponent,
    ProjectDecisionsTabComponent,
    ProjectAnalysisTabComponent,
    ExternalLinksClickDirective,
    CollapsibleSectionComponent,
    GrillingQuestionsComponent,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit {
  readonly store = inject(BattleplanStore);
  private readonly mindmapPlacement = inject(MindmapPlacementService);
  private readonly agentConnections = inject(AgentConnectionService);
  readonly cursorKey = inject(CursorKey);
  readonly preferences = inject(AppPreferences);
  readonly portability = inject(ProjectPortability);
  readonly desktop = isElectronApp();
  readonly taskGraphsFormatUpgradeBody = TASK_GRAPHS_FORMAT_UPGRADE_BODY;
  readonly mindmapPlacementMigrateOfferTitle = MINDMAP_PLACEMENT_MIGRATE_OFFER_TITLE;
  readonly mindmapPlacementMigrateOfferBody = MINDMAP_PLACEMENT_MIGRATE_OFFER_BODY;
  readonly mindmapPlacementMigrateReviewTitle = MINDMAP_PLACEMENT_MIGRATE_REVIEW_TITLE;
  readonly mindmapPlacementMigrateReviewBody = MINDMAP_PLACEMENT_MIGRATE_REVIEW_BODY;
  readonly themes = THEMES;
  readonly mindmapThemes = MINDMAP_THEMES;
  private readonly zone = inject(NgZone);
  readonly statuses = TASK_STATUSES;
  readonly mindmapConnectTaskKinds = MINDMAP_CONNECT_TASK_KINDS;
  readonly mindmapConnectTaskLabel = mindmapConnectTaskLabel;
  readonly signingOpen = signal(false);
  readonly githubPatOpen = signal(false);
  readonly zoom = signal(1);
  readonly dragPins = signal<Record<string, { x: number; y: number }>>({});
  readonly connectHover = signal<{ nodeId: string; direction: CardinalDirection } | null>(null);
  readonly connectionSession = signal<{
    fromNodeId: string;
    fromKind: 'project' | 'task';
    direction: CardinalDirection;
    headX: number;
    headY: number;
    draggingHead: boolean;
  } | null>(null);
  readonly connectionDropTarget = signal<{ nodeId: string; direction: CardinalDirection } | null>(null);
  readonly connectPanel = signal<{ sourceId: string; sourceKind: 'project' | 'task'; direction: CardinalDirection } | null>(null);
  readonly convertPanel = signal<{ taskId: string } | null>(null);
  readonly hoveredConvert = signal<string | null>(null);
  readonly editingNodeId = signal<string | null>(null);
  readonly editDraft = signal('');
  readonly mapDraggingNodeId = signal<string | null>(null);
  readonly mapGroupSelection = signal<readonly string[]>([]);
  readonly mapMarquee = signal<WorldRect | null>(null);
  readonly mapStage = viewChild<ElementRef<HTMLElement>>('mapStage');
  readonly chatTranscript = viewChild<ElementRef<HTMLElement>>('chatTranscript');
  private mapGroupProjectId: string | undefined;
  private edgeHoldTimer: ReturnType<typeof setTimeout> | undefined;
  private convertHoldTimer: ReturnType<typeof setTimeout> | undefined;
  private connectionPointerCleanup: (() => void) | undefined;
  private connectMenuContext: {
    sourceId: string;
    sourceKind: 'project' | 'task';
    direction: CardinalDirection;
  } | null = null;
  private edgeLongPressFired = false;
  private mapHoverFrame = 0;
  private readonly addTaskHoldMs = 450;
  private readonly connectClickMaxMs = 280;
  private readonly convertHoldMs = 280;
  readonly mindmapLinkDropTargetId = signal<string | null>(null);
  private mindmapLinkDragActive = false;
  private readonly onMapPointerMoveCapture = (event: PointerEvent): void => {
    this.onMapPointerMove(event);
  };
  private readonly onMapDismissCapture = (event: PointerEvent): void => {
    this.onMapDismissPointerDown(event);
  };
  readonly activeMindmapTheme = computed(() => normalizeMindmapTheme(this.store.project()?.mindmap_theme));

  readonly map = computed(() => {
    const project = this.store.project();
    const pins = this.dragPins();
    const session = project?.graph_recovery_session;
    const revealed = session?.active && session.mode === 'staged'
      ? new Set(session.revealed_task_ids ?? [])
      : null;
    let tasks = this.store.tasks()
      .filter((task) => !revealed || revealed.has(task.task_id))
      .map((task) => this.mindmapPlacement.taskWithDragPin(task, pins[task.task_id]));
    const draggingMindmap = Boolean(this.mapDraggingNodeId()) || Object.keys(pins).length > 0;
    if (project && revealed && !draggingMindmap) {
      tasks = withRecoveryMapPositions(project, tasks, revealed);
    }
    const projectPin = this.mindmapPlacement.projectPin(project, pins['project']);
    const { useFramedCoordinates } = this.mindmapPlacement.layoutOptions(project, tasks, draggingMindmap);
    return layoutMindmap(
      project?.title ?? 'Project',
      tasks,
      projectPin,
      project?.status,
      graphEdgesForMindmap(project ?? null, tasks),
      { useFramedCoordinates },
    );
  });

  apiKey = '';
  keyError = '';
  replacingKey = false;
  githubPatDraft = '';
  githubPatError = '';
  replacingGithubPat = false;
  readonly themeId = signal<ThemeId>('harbor');
  readonly paneWidth = signal(640);
  readonly updatePrompt = signal<{ version: string; notes: string } | null>(null);
  readonly updateInstalling = signal(false);
  readonly updateInstallPhase = signal<
    'preparing' | 'downloading' | 'saving' | 'launching' | 'quitting' | null
  >(null);
  readonly updateInstallMessage = signal('');
  readonly updateDownloadPercent = signal<number | null>(null);
  readonly unsavedPromptOpen = signal(false);
  readonly autoSaveEnabled = signal(false);
  private pendingNavigation: (() => Promise<void>) | null = null;

  title = '';
  initialPrompt = '';
  repoUrl = '';
  startingRef = 'main';
  projectRepo = '';
  projectBranch = 'develop';
  projectTargetBranch = 'main';
  projectWorkingBranch = '';
  projectGithubPat = '';
  projectDar = '';
  releasePostMergePrompt = '';
  defaultResearchAgentId = '';
  defaultCodeAgentId = '';
  mindmapTheme: MindmapThemeId = 'dark';
  taskResearchAgentId = '';
  taskCodeAgentId = '';
  taskCursorChatLink = '';
  chatDraft = '';
  taskTitle = '';
  taskInitialPrompt = '';
  readonly taskPageTab = signal<'chat' | 'details' | 'graph'>('chat');
  readonly projectPageTab = signal<'chat' | 'git' | 'prompts' | 'skills' | 'agents' | 'graph' | 'decisions' | 'analysis' | 'orchestration'>('chat');
  readonly projectScoringConfig = signal<ScoringConfigDocument>(defaultScoringConfig());
  readonly projectScoringConfigLoaded = signal(false);
  readonly battleplanPromptDefinitions = BATTLEPLAN_PROMPT_DEFINITIONS;
  battleplanPromptForm: Record<BattleplanPromptId, string> = battleplanPromptFormFromProject(null);
  taskBriefForm: TaskBrief = emptyTaskBrief();
  readonly taskBriefFields = TASK_BRIEF_FIELDS;
  readonly projectViewMode = signal<'mindmap' | 'kanban'>('mindmap');
  readonly kanbanScopeId = signal<KanbanScopeId>('main');
  private kanbanScopeProjectId = '';
  graphHierarchyChildId = '';
  graphHierarchyParentId = '';
  projectGraphAttachTaskId = '';
  graphOrderFromId = '';
  graphFlowFromId = '';
  graphFlowKind: TaskEdgeKind = 'fork';
  graphFlowBreakCondition = '';
  graphRecoveryDraftKind: TaskEdgeKind = 'ordering';
  graphRecoveryBreakCondition = 'human:REVIEW';
  graphRecoveryParentDraft = 'project';
  readonly taskEdgeKinds = TASK_EDGE_KINDS;
  readonly graphRecoverySession = computed(() => this.store.project()?.graph_recovery_session);

  /** Recovery / validation strip — hidden unless there is something actionable. */
  readonly showGraphRecoveryBanner = computed(() => {
    const project = this.store.project();
    if (!project) return false;
    if (this.graphRecoverySession()?.active) return true;
    if (project.task_graph_validation_issue?.trim()) return true;
    return this.mindmapPlacementLegacyUnconverted();
  });
  readonly graphRecoveryModalOpen = computed(() => Boolean(this.graphRecoverySession()?.pending));
  readonly graphRecoveryStartModalOpen = signal(false);
  readonly graphCycleWarning = signal<{
    edges: TaskGraphEdge[];
    cycleLines: string[];
  } | null>(null);
  readonly taskEdgeKindLabel = taskEdgeKindLabel;
  readonly ACCIDENTAL_DEPENDENCY_CYCLE_MESSAGE = ACCIDENTAL_DEPENDENCY_CYCLE_MESSAGE;
  private taskLinkSyncKey = '';
  /** Tracks store task row revisions so the editor re-binds when `tasks()` updates. */
  private taskPanelStoreSyncKey = '';

  readonly kanbanScopeOptions = computed(() => listKanbanScopeOptions(this.store.tasks()));

  readonly kanbanBoard = computed(() => {
    const project = this.store.project();
    if (!project) return [];
    return buildKanbanBoard(this.store.tasks(), project, this.store.agents(), this.kanbanScopeId());
  });

  readonly agentInteractionPrompt = computed(() => {
    const selection = this.store.selection();
    const messages = this.store.messages();
    const artifacts = this.store.artifacts();
    if (selection.kind === 'subproject') {
      const task = this.store.selectedTask();
      if (!task?.subproject_id) return null;
      return resolveAgentInteractionPrompt({
        messages,
        artifacts,
        projectId: task.subproject_id,
        taskStatus: task.status,
        latestAgentRun: this.store.chatLatestAgentRun(),
        pendingCursorQuestions: this.store.chatPendingCursorDialog(),
      });
    }
    if (selection.kind === 'task') {
      const task = this.store.selectedTask();
      if (!task) return null;
      return resolveAgentInteractionPrompt({
        messages,
        artifacts,
        taskId: task.task_id,
        taskStatus: task.status,
        latestAgentRun: this.store.chatLatestAgentRun(),
        pendingCursorQuestions: this.store.chatPendingCursorDialog(),
      });
    }
    if (selection.kind === 'project') {
      const project = this.store.project();
      if (!project) return null;
      return resolveAgentInteractionPrompt({
        messages,
        artifacts,
        latestAgentRun: this.store.chatLatestAgentRun(),
        projectId: project.project_id,
        taskStatus: project.status ?? 'REVIEW',
        pendingCursorQuestions: this.store.chatPendingCursorDialog(),
      });
    }
    return null;
  });

  readonly grillingLedgerByQuestionId = computed(() => {
    const prompt = this.agentInteractionPrompt();
    const task = this.store.selectedTask();
    const project = this.store.project();
    if (!prompt?.questions.length || !task || !project) return {};
    const entries = this.store.decisionLedgerEntries();
    const map: Record<string, DecisionLedgerEntry> = {};
    for (const question of prompt.questions) {
      const row = ledgerEntryForGrillingQuestion(entries, task, question);
      if (row) map[question.id] = row;
    }
    return map;
  });

  readonly planBuildEligible = computed(() => {
    const selection = this.store.selection();
    const messages = this.store.messages();
    const artifacts = this.store.artifacts();
    const latestAgentRun = this.store.chatLatestAgentRun();
    if (selection.kind === 'subproject') {
      const task = this.store.selectedTask();
      if (!task?.subproject_id) return null;
      return resolvePlanBuildEligibility({
        messages,
        artifacts,
        projectId: task.subproject_id,
        taskStatus: task.status,
        latestAgentRun,
      });
    }
    if (selection.kind === 'task') {
      const task = this.store.selectedTask();
      if (!task) return null;
      return resolvePlanBuildEligibility({
        messages,
        artifacts,
        taskId: task.task_id,
        taskStatus: task.status,
        latestAgentRun,
      });
    }
    if (selection.kind === 'project') {
      const project = this.store.project();
      if (!project) return null;
      return resolvePlanBuildEligibility({
        messages,
        artifacts,
        projectId: project.project_id,
        taskStatus: project.status ?? 'REVIEW',
        latestAgentRun,
      });
    }
    return null;
  });

  subprojectInitialPrompt = '';
  outputType: OutputType = 'code';
  taskEditorKind: TaskEditorKind = 'code';
  taskRepoPath = '';
  taskExecuteMode: 'script' | 'workflow' = 'script';
  taskExecuteScript = '';
  taskExecuteWorkflowId = '';
  dependencies: string[] = [];
  siblingDependencies: string[] = [];
  readonly releaseChangesModalOpen = signal(false);
  readonly graphOrchestrationTraceModalOpen = signal(false);
  readonly graphOrchestrationTraceText = signal('');
  readonly graphOrchestrationTraceCopyNotice = signal('');
  readonly graphOrchestrationBlockersModalOpen = signal(false);
  releaseBranchOptions: string[] = [];
  releaseSourceBranchDraft = '';
  releaseTargetBranchDraft = '';
  releaseBranchesLoading = false;
  releaseBranchLoadError = '';
  pendingBranchOptions: string[] = [];
  pendingBranchesLoading = false;
  private pendingBranchesLoadSignature = '';
  readonly selectedMindmapLink = signal<MindmapLinkRef | null>(null);
  readonly linkEndpointDrag = signal<{ link: MindmapLinkRef; end: 'from' | 'to'; x: number; y: number } | null>(null);
  readonly mindmapLinkKey = linkKey;
  readonly mindmapEdgeSvgAttributes = mindmapEdgeSvgAttributes;
  readonly displayMindmapEdges = computed(() => {
    const edges = this.map().edges;
    const drag = this.linkEndpointDrag();
    if (!drag) return edges;
    const key = linkKey(drag.link);
    return edges.map((edge) => {
      if (linkKey(edge) !== key) return edge;
      if (drag.end === 'from') return { ...edge, x1: drag.x, y1: drag.y };
      return { ...edge, x2: drag.x, y2: drag.y };
    });
  });

  readonly mindmapConnectionPreview = computed(() => {
    const session = this.connectionSession();
    if (!session) return null;
    const fromNode = this.map().nodes.find((node) => node.id === session.fromNodeId);
    if (!fromNode) return null;
    const start = cardinalAnchor(fromNode, session.direction);
    const drop = this.connectionDropTarget();
    if (drop && session.draggingHead) {
      const target = this.map().nodes.find((node) => node.id === drop.nodeId);
      if (target) {
        const end = cardinalAnchor(target, drop.direction);
        return { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
      }
    }
    return { x1: start.x, y1: start.y, x2: session.headX, y2: session.headY };
  });
  codeRepo = '';
  codeBranch = '';
  codeMergeBase = '';
  codeMessage = '';
  codeLink = '';
  researchRepo = '';
  researchBranch = '';
  researchMergeBase = '';
  researchMessage = '';
  researchLink = '';
  researchPath = '';

  agentType: AgentType = 'OpenAI';
  agentName = '';
  agentUrl = '';
  agentApiKey = '';
  agentAdminApiKey = '';
  agentOptions: Record<string, AgentOptionValue> = {};
  agentDynamicModelChoices: string[] = [];
  agentNameTouched = false;
  agentUrlTouched = false;
  agentApiKeyEdited = false;
  agentApiKeyFocused = false;
  agentAdminApiKeyEdited = false;
  agentAdminApiKeyFocused = false;
  readonly agentTestMessage = signal<string | null>(null);
  readonly agentTestSuccess = signal(false);
  private agentTestFadeTimer: ReturnType<typeof setTimeout> | undefined;

  private mapViewProjectId = '';
  private pendingMapView: MindmapViewState | null | undefined;
  private uiPersistTimer: ReturnType<typeof setTimeout> | undefined;
  private titleSignature = '';
  private boundTaskFormId = '';
  private boundAgentFormId = '';
  private outputSignature = '';
  private chatTranscriptScrollObserver: ResizeObserver | undefined;
  private chatTranscriptScrollTimer: ReturnType<typeof setTimeout> | undefined;
  private lastChatPanelScrollKey = '';
  private chatScrollSignature = '';
  private readonly onMapWheelCapture = (event: WheelEvent): void => {
    this.onMapWheel(event);
  };

  constructor() {
    effect((onCleanup) => {
      const stage = this.mapStage()?.nativeElement;
      if (!stage) return;
      stage.addEventListener('wheel', this.onMapWheelCapture, { passive: false });
      stage.addEventListener('pointermove', this.onMapPointerMoveCapture);
      onCleanup(() => stage.removeEventListener('wheel', this.onMapWheelCapture));
      onCleanup(() => stage.removeEventListener('pointermove', this.onMapPointerMoveCapture));
    });
    effect((onCleanup) => {
      if (!this.connectPanel()) return;
      window.addEventListener('pointerdown', this.onMapDismissCapture, true);
      onCleanup(() => window.removeEventListener('pointerdown', this.onMapDismissCapture, true));
    });
    effect(() => {
      const selection = this.store.selection();
      const project = selection.kind === 'subproject' ? this.store.editorProject() : this.store.project();
      const signature = project
        ? `${project.project_id}:${project.title}:${project.repo_url ?? ''}:${project.starting_ref ?? ''}:${project.github_pat ?? ''}:${project.dar ?? ''}:${project.mindmap_theme ?? 'dark'}:${project.release_post_merge_prompt ?? ''}:${project.initial_prompt}:${project.cursor_agent_id ?? ''}:${selection.kind}`
        : '';
      if (signature === this.titleSignature) return;
      this.titleSignature = signature;
      this.title = project?.title ?? '';
      this.projectRepo = project?.repo_url ?? '';
      if (project) {
        this.projectBranch = sourceBranch(project);
        this.projectTargetBranch = targetBranch(project);
        this.projectWorkingBranch = currentWorkingBranchProject(project);
      }
      this.projectGithubPat = project?.github_pat ?? '';
      this.projectDar = project?.dar ?? '';
      if (selection.kind === 'project' && project) {
        this.releasePostMergePrompt = displayReleasePostMergePrompt(project);
        this.battleplanPromptForm = battleplanPromptFormFromProject(project);
      }
      this.defaultResearchAgentId = project?.default_research_agent_id ?? '';
      this.defaultCodeAgentId = project?.default_code_agent_id ?? '';
      if (selection.kind === 'project' && project?.cursor_use_plan_mode !== undefined) {
        this.store.cursorUsePlanMode.set(project.cursor_use_plan_mode);
      }
      if (selection.kind === 'project') {
        this.mindmapTheme = normalizeMindmapTheme(this.store.project()?.mindmap_theme);
      }
      if (selection.kind === 'subproject') {
        this.subprojectInitialPrompt = project?.initial_prompt ?? '';
      }
    });
    effect(() => {
      const projectId = this.store.project()?.project_id;
      if (projectId === this.mapGroupProjectId) return;
      this.mapGroupProjectId = projectId;
      this.clearMapGroupSelection();
    });

    effect(() => {
      const projectId = this.store.projectId();
      this.store.projectService.active();
      const ctx = projectId ? this.store.projectService.context(projectId) : null;
      const repo = ctx?.policy.repository_url?.trim() ?? '';
      const source = ctx ? sourceBranch(ctx.project, ctx.docGit) : '';
      const target = ctx ? targetBranch(ctx.project, ctx.docGit) : '';
      const project = ctx?.project;
      const canList = Boolean(projectId && repo);
      if (project) {
        this.pendingBranchOptions = this.ensureBranchInList(this.pendingBranchOptions, [source, target]);
      }
      if (!canList) {
        this.pendingBranchesLoading = false;
        this.pendingBranchesLoadSignature = '';
        if (!projectId) this.pendingBranchOptions = [];
        return;
      }
      const loadSignature = `${projectId}:${repo}:${source}:${target}:${project?.github_pat ?? ''}`;
      if (loadSignature === this.pendingBranchesLoadSignature) return;
      this.pendingBranchesLoadSignature = loadSignature;
      this.pendingBranchOptions = [];
      this.pendingBranchesLoading = true;
      void this.store.loadReleaseBranchOptions(projectId!)
        .then((branches) => {
          if (this.pendingBranchesLoadSignature !== loadSignature) return;
          this.pendingBranchOptions = this.ensureBranchInList(branches, [source, target]);
        })
        .catch(() => {
          if (this.pendingBranchesLoadSignature !== loadSignature) return;
          this.pendingBranchOptions = this.ensureBranchInList([], [source, target]);
        })
        .finally(() => {
          if (this.pendingBranchesLoadSignature === loadSignature) this.pendingBranchesLoading = false;
        });
    });

    effect(() => {
      const projectId = this.store.project()?.project_id;
      const stage = this.mapStage()?.nativeElement;
      if (!projectId || !stage || this.mapViewProjectId === projectId) return;
      const view = this.pendingMapView;
      this.pendingMapView = undefined;
      const apply = (): void => {
        if (this.mapViewProjectId === projectId) return;
        if (stage.clientWidth === 0) {
          requestAnimationFrame(apply);
          return;
        }
        this.mapViewProjectId = projectId;
        this.applyMindmapView(view ?? null);
      };
      requestAnimationFrame(apply);
    });

    effect(() => {
      const selection = this.store.selection();
      const task = this.store.selectedTask();
      const onTaskPanel = selection.kind === 'task'
        || selection.kind === 'subproject'
        || selection.kind === 'code'
        || selection.kind === 'research';
      if (!onTaskPanel || !task) {
        this.boundTaskFormId = '';
        this.taskPanelStoreSyncKey = '';
        return;
      }
      const storeSyncKey = `${task.task_id}:${task.updated_at}:${task.status}`;
      if (this.boundTaskFormId === task.task_id) {
        if (this.taskPanelStoreSyncKey !== storeSyncKey) {
          this.taskPanelStoreSyncKey = storeSyncKey;
          this.bindTaskEditorFromTask(task);
        }
        const linkSyncKey = `${task.dependencies.join('|')}|${(task.sibling_dependencies ?? []).join('|')}`;
        if (this.taskLinkSyncKey !== linkSyncKey) {
          this.taskLinkSyncKey = linkSyncKey;
          this.dependencies = [...task.dependencies];
          this.siblingDependencies = [...(task.sibling_dependencies ?? [])];
        }
        return;
      }
      this.taskPanelStoreSyncKey = storeSyncKey;
      this.bindTaskEditorFromTask(task, { resetPageTab: selection.kind === 'task' });
    });

    effect(() => {
      const selection = this.store.selection();
      if (selection.kind === 'agent') {
        const agent = this.store.selectedAgent();
        if (!agent || this.boundAgentFormId === agent.agent_id) return;
        this.bindAgentForm(agent);
        return;
      }
      if (selection.kind === 'agent-create') {
        const key = `create:${selection.role}`;
        if (this.boundAgentFormId === key) return;
        this.boundAgentFormId = key;
        this.resetAgentFormForRole(selection.role);
        return;
      }
      this.boundAgentFormId = '';
    });

    effect(() => {
      if (!this.desktop) return;
      const selection = this.store.selection();
      const projectId = this.store.projectId();
      const exportEnabled = Boolean(this.store.project());
      const orchestrationTraceEnabled = Boolean(this.store.project());
      const closeEnabled = Boolean(projectId) && this.store.openTabs().includes(projectId!);
      const saveEnabled = this.editorIsDirty()
        || ((selection.kind === 'project' && Boolean(this.title.trim()))
        || (selection.kind === 'subproject' && Boolean(this.title.trim()))
        || selection.kind === 'task'
        || selection.kind === 'agent'
        || selection.kind === 'agent-create');
      void electronBridge()?.invoke('menu:sync-state', {
        exportEnabled,
        saveEnabled,
        closeEnabled,
        orchestrationTraceEnabled,
      });
    });
    effect(() => {
      if (!this.desktop) return;
      const projects = this.store.rootProjects().map((project) => ({
        id: project.project_id,
        title: project.title,
      }));
      void electronBridge()?.invoke('menu:rebuild', {
        projects,
        themeId: this.themeId(),
      });
    });

    effect(() => {
      const projectId = this.store.projectId();
      if (!projectId) return;
      if (this.kanbanScopeProjectId === projectId) return;
      this.kanbanScopeProjectId = projectId;
      this.kanbanScopeId.set('main');
    });

    effect(() => {
      const options = this.kanbanScopeOptions();
      const current = this.kanbanScopeId();
      if (options.some((option) => option.id === current)) return;
      this.kanbanScopeId.set(options[0]?.id ?? 'main');
    });
    effect(() => {
      const pending = this.graphRecoverySession()?.pending;
      if (!pending || pending.kind !== 'edge') return;
      this.graphRecoveryDraftKind = pending.edge.kind;
      this.graphRecoveryBreakCondition = pending.edge.break_condition ?? 'human:REVIEW';
    });
    effect((onCleanup) => {
      if (!this.convertPanel()) return;
      window.addEventListener('pointerdown', this.onMapDismissCapture, true);
      onCleanup(() => window.removeEventListener('pointerdown', this.onMapDismissCapture, true));
    });

    effect((onCleanup) => {
      const key = this.chatPanelScrollKey();
      if (!key) {
        this.lastChatPanelScrollKey = '';
        this.chatScrollSignature = '';
        return;
      }
      if (key !== this.lastChatPanelScrollKey) {
        this.lastChatPanelScrollKey = key;
        this.chatScrollSignature = '';
      }
      if (this.store.editorLoading()) return;
      const signature = `${key}:${this.store.messages().length}:${this.store.artifacts().length}`;
      if (signature === this.chatScrollSignature) return;
      this.chatScrollSignature = signature;
      onCleanup(() => this.clearChatTranscriptInitialScroll());
      queueMicrotask(() => this.scheduleChatTranscriptScrollToBottom());
    });

    effect(() => {
      const task = this.store.selectedTask();
      const selection = this.store.selection();
      if (!task || (selection.kind !== 'code' && selection.kind !== 'research')) return;
      const output = selection.kind === 'code'
        ? this.store.codeOutput(task.task_id)
        : this.store.researchOutput(task.task_id);
      const signature = `${selection.kind}:${task.task_id}:${output?.pr_link ?? ''}:${output?.branch ?? ''}:${output && 'path' in output ? output.path : ''}`;
      if (signature === this.outputSignature) return;
      this.outputSignature = signature;
      const project = this.store.project();
      if (selection.kind === 'code') {
        this.codeRepo = output?.repo ?? '';
        this.codeBranch = task.brief?.git?.working_branch?.trim()
          || output?.branch?.trim()
          || (project ? currentWorkingBranchTask(task, project) : '');
        this.codeMergeBase = output?.merge_base_ref?.trim() ?? '';
        this.codeMessage = output?.pr_message ?? '';
        this.codeLink = output?.pr_link ?? '';
        return;
      }
      const research = this.store.researchOutput(task.task_id);
      this.researchRepo = research?.repo ?? '';
      this.researchBranch = task.brief?.git?.working_branch?.trim()
        || research?.branch?.trim()
        || (project ? currentWorkingBranchTask(task, project) : '');
      this.researchMergeBase = research?.merge_base_ref?.trim() ?? '';
      this.researchMessage = research?.pr_message ?? '';
      this.researchLink = research?.pr_link ?? '';
      this.researchPath = research?.path ?? `research/${task.project_id}/${task.task_id}/`;
    });
  }

  async ngOnInit(): Promise<void> {
    await this.preferences.restore();
    this.themeId.set(this.preferences.theme());
    this.paneWidth.set(this.preferences.paneWidth());
    this.autoSaveEnabled.set(this.preferences.autoSave());
    applyTheme(this.themeId(), !this.desktop);
    if (this.cursorKey.ready()) {
      const restored = await this.store.loadProjects();
      if (restored) {
        this.pendingMapView = restored.mindmapView;
        this.mapViewProjectId = '';
        this.paneWidth.set(restored.paneWidth);
      }
    }
    electronBridge()?.on('update:available', (payload) => {
      const info = payload as { version?: string; releaseNotes?: string | null };
      const version = info.version ?? 'new';
      const notes = typeof info.releaseNotes === 'string' ? info.releaseNotes : 'A newer Battleplan release is available.';
      this.zone.run(() => this.updatePrompt.set({ version, notes }));
    });
    electronBridge()?.on('menu:action', (action) => {
      this.zone.run(() => this.handleMenuAction(String(action)));
    });
    electronBridge()?.on('menu:open-project', (projectId) => {
      this.zone.run(() => {
        void this.guardUnsavedChanges(async () => {
          await this.activateProjectTab(String(projectId));
        });
      });
    });
    electronBridge()?.on('menu:theme', (themeId) => {
      this.zone.run(() => this.applyThemeChoice(themeId as ThemeId));
    });
    electronBridge()?.on('update:status', (payload) => {
      const info = payload as { upToDate?: boolean; current?: string };
      if (info.upToDate) this.zone.run(() => this.store.notice.set(`Battleplan ${info.current ?? ''} is up to date.`));
    });
    electronBridge()?.on('update:progress', (payload) => {
      const info = payload as {
        phase?: 'preparing' | 'downloading' | 'saving' | 'launching' | 'quitting';
        message?: string;
        percent?: number;
      };
      this.zone.run(() => {
        this.updateInstalling.set(true);
        if (info.phase) this.updateInstallPhase.set(info.phase);
        if (info.message?.trim()) this.updateInstallMessage.set(info.message.trim());
        if (info.phase === 'downloading' && typeof info.percent === 'number') {
          this.updateDownloadPercent.set(info.percent);
        } else if (info.phase !== 'downloading') {
          this.updateDownloadPercent.set(null);
        }
      });
    });
  }

  @HostListener('window:beforeunload')
  onBeforeUnload(): void {
    void this.flushProjectUiPersist();
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      this.saveCurrent();
      return;
    }
    if (this.handleMindmapDeleteKey(event)) {
      return;
    }
    if (event.key !== 'Escape' || this.unsavedPromptOpen() || this.editingNodeId()) {
      return;
    }
    const selection = this.store.selection();
    const closingCreate =
      selection.kind === 'agent-create'
      || (selection.kind === 'agent' && isAgentDraftId(selection.agentId));
    if (!closingCreate) return;
    event.preventDefault();
    this.cancelAgentCreate();
  }

  private handleMenuAction(action: string): void {
    switch (action) {
      case 'new-project':
        void this.guardUnsavedChanges(async () => {
          this.store.showCreate();
        });
        break;
      case 'close-project':
        void this.guardUnsavedChanges(async () => {
          await this.closeActiveProject();
        });
        break;
      case 'import-project':
        this.importProject();
        break;
      case 'export-project':
        this.exportProject();
        break;
      case 'save':
        this.saveCurrent();
        break;
      case 'check-for-updates':
        this.checkForUpdates();
        break;
      case 'cursor-api-key':
        this.openCursorKey();
        break;
      case 'github-pat':
        this.openGithubPat();
        break;
      case 'graph-orchestration-trace':
        this.openGraphOrchestrationTraceModal();
        break;
      default:
        break;
    }
  }

  openGraphOrchestrationBlockersModal(): void {
    if (!this.store.project()) {
      this.store.notice.set('Open a project to view orchestration dispatch blockers.');
      return;
    }
    this.graphOrchestrationBlockersModalOpen.set(true);
  }

  closeGraphOrchestrationBlockersModal(): void {
    this.graphOrchestrationBlockersModalOpen.set(false);
  }

  openOrchestrationStructuralApprovals(): void {
    this.store.openNeedsAttentionDrawer('approvals');
  }

  openNeedsAttentionBadge(): void {
    if (this.store.orchestrationPendingStructural()?.status === 'pending') {
      this.openOrchestrationStructuralApprovals();
      return;
    }
    this.store.openNeedsAttentionDrawer();
  }

  async approveOrchestrationCrossGraph(fromTaskId: string): Promise<void> {
    await this.store.approveOrchestrationCrossGraphPrerequisite(fromTaskId);
  }

  openGraphOrchestrationTraceModal(): void {
    if (!this.store.project()) {
      this.store.notice.set('Open a project to view the task graph orchestration trace.');
      return;
    }
    this.graphOrchestrationTraceText.set(this.store.loadGraphOrchestrationTraceText());
    this.graphOrchestrationTraceCopyNotice.set('');
    this.graphOrchestrationTraceModalOpen.set(true);
  }

  closeGraphOrchestrationTraceModal(): void {
    this.graphOrchestrationTraceModalOpen.set(false);
    this.graphOrchestrationTraceCopyNotice.set('');
  }

  refreshGraphOrchestrationTraceModal(): void {
    this.graphOrchestrationTraceText.set(this.store.loadGraphOrchestrationTraceText());
    this.graphOrchestrationTraceCopyNotice.set('');
  }

  clearGraphOrchestrationTraceModal(): void {
    this.store.clearGraphOrchestrationTrace();
    this.graphOrchestrationTraceText.set(this.store.loadGraphOrchestrationTraceText());
    this.graphOrchestrationTraceCopyNotice.set('Trace cleared for this project session.');
  }

  async copyGraphOrchestrationTrace(): Promise<void> {
    const text = this.graphOrchestrationTraceText();
    try {
      await navigator.clipboard.writeText(text);
      this.graphOrchestrationTraceCopyNotice.set('Copied to clipboard.');
    } catch {
      this.graphOrchestrationTraceCopyNotice.set('Could not copy — select the text below and copy manually.');
    }
  }

  saveCurrent(): void {
    void this.persistEditorChangesWithFeedback();
  }

  editorIsDirty(): boolean {
    const selection = this.store.selection();
    const project = selection.kind === 'subproject' ? this.store.editorProject() : this.store.project();
    return editorPanelDirty(
      selection.kind,
      {
        title: this.title,
        repo_url: this.projectRepo,
        starting_ref: this.projectBranch,
        release_target_ref: this.projectTargetBranch,
        project_working_branch: this.projectWorkingBranch,
        github_pat: this.projectGithubPat,
        dar: selection.kind === 'project'
          ? this.battleplanPromptForm.project_standing_context
          : this.projectDar,
        mindmap_theme: this.mindmapTheme,
        initial_prompt: selection.kind === 'subproject' ? this.subprojectInitialPrompt : undefined,
        release_post_merge_prompt: selection.kind === 'project'
          ? this.battleplanPromptForm.release_post_merge
          : undefined,
        default_research_agent_id: this.defaultResearchAgentId,
        default_code_agent_id: this.defaultCodeAgentId,
        battleplan_prompts: selection.kind === 'project' ? this.battleplanPromptForm : undefined,
      },
      {
        title: this.taskTitle,
        brief: this.taskBriefForm,
        initial_prompt: this.taskInitialPrompt,
        output_type: this.outputType,
        editor_kind: this.taskEditorKind,
        dependencies: this.dependencies,
        sibling_dependencies: this.siblingDependencies,
        research_agent_id: this.taskResearchAgentId,
        code_agent_id: this.taskCodeAgentId,
        repo_path: this.taskRepoPath,
        execute_config: this.taskExecuteConfigPatch(),
      },
      project,
      this.store.selectedTask(),
      this.agentEditorForm(),
      this.store.selectedAgent(),
      selection.kind === 'agent-create' ? selection.role : undefined,
    );
  }

  private agentEditorForm() {
    return {
      type: this.agentType,
      name: this.agentName,
      url: this.agentUrl,
      api_key: this.agentApiKey,
      admin_api_key: this.agentAdminApiKey,
      options: this.agentOptions,
      apiKeyEdited: this.agentApiKeyEdited,
      adminApiKeyEdited: this.agentAdminApiKeyEdited,
    };
  }

  onEditorFieldBlur(): void {
    if (!this.autoSaveEnabled() || !this.editorIsDirty()) return;
    void this.persistEditorChanges();
  }

  onEditorFieldAutoSave(): void {
    this.onEditorFieldBlur();
  }

  onTaskKindChange(): void {
    const mapped = fieldsFromTaskEditorKind(this.taskEditorKind);
    this.outputType = mapped.output_type;
    const task = this.store.selectedTask();
    if (task && mapped.node_kind !== task.node_kind) {
      this.taskBriefForm = mergeTaskBriefWithDefaults(
        this.taskBriefForm,
        applyTaskBriefDefaults({
          title: this.taskTitle,
          initialPrompt: this.taskInitialPrompt,
          dar: task ? taskDar(task) : '',
          outputType: mapped.output_type,
          nodeKind: mapped.node_kind,
          projectDar: this.store.project()?.dar,
          repoUrl: this.store.project()?.repo_url,
          lifecyclePhase: mapped.lifecycle_phase ?? task.lifecycle_phase,
        }, {
          lifecyclePhase: mapped.lifecycle_phase ?? task.lifecycle_phase,
          nodeKind: mapped.node_kind,
        }),
      );
    }
    this.onEditorFieldAutoSave();
  }

  private taskKindPatch(): {
    output_type: OutputType;
    node_kind?: import('./core/task-node-kind').TaskNodeKind;
    lifecycle_phase?: import('./core/models').LifecyclePhase;
  } {
    return fieldsFromTaskEditorKind(this.taskEditorKind);
  }

  private taskExecuteConfigPatch(): import('./core/n8n-workflow').ExecuteTaskConfig | undefined {
    if (this.taskEditorKind !== 'execute') return undefined;
    return {
      mode: this.taskExecuteMode,
      script: this.taskExecuteMode === 'script' ? this.taskExecuteScript : undefined,
      workflow_id: this.taskExecuteMode === 'workflow' ? this.taskExecuteWorkflowId || undefined : undefined,
    };
  }

  private async persistEditorChanges(): Promise<boolean> {
    const selection = this.store.selection();
    if (selection.kind === 'project') {
      await this.store.saveProject({
        title: this.title.trim(),
        repo_url: this.projectRepo.trim(),
        release_source_ref: this.projectBranch.trim() || 'develop',
        release_target_ref: this.projectTargetBranch.trim() || 'main',
        project_working_branch: this.projectWorkingBranch.trim() || undefined,
        github_pat: this.projectGithubPat.trim(),
        dar: this.battleplanPromptForm.project_standing_context,
        default_research_agent_id: this.defaultResearchAgentId,
        default_code_agent_id: this.defaultCodeAgentId,
        mindmap_theme: this.mindmapTheme,
        release_post_merge_prompt: normalizeReleasePostMergePromptForSave(this.battleplanPromptForm.release_post_merge),
        prompts: normalizePromptOverridesForSave(this.battleplanPromptForm),
      });
    } else if (selection.kind === 'subproject') {
      await this.store.saveEditorProject({
        title: this.title.trim(),
        repo_url: this.projectRepo.trim(),
        release_source_ref: this.projectBranch.trim() || 'develop',
        github_pat: this.projectGithubPat.trim(),
        dar: this.projectDar,
        initial_prompt: this.subprojectInitialPrompt,
      });
    } else if (selection.kind === 'task') {
      const task = this.store.selectedTask();
      if (!task) return false;
      await this.store.saveTask(buildTaskEditorSavePatch(task, {
        title: this.taskTitle,
        initial_prompt: this.taskInitialPrompt,
        editor_kind: this.taskEditorKind,
        dependencies: this.dependencies,
        sibling_dependencies: this.siblingDependencies,
        research_agent_id: this.taskResearchAgentId,
        code_agent_id: this.taskCodeAgentId,
        repo_path: this.taskRepoPath,
        brief: this.taskBriefForm,
        execute_config: this.taskExecuteConfigPatch(),
        cursor_chat_link: this.taskCursorChatLink,
      }));
      if (!this.store.error()) {
        this.outputType = fieldsFromTaskEditorKind(this.taskEditorKind).output_type;
        const updated = this.store.selectedTask();
        if (updated) {
          this.bindTaskEditorFromTask(updated);
        }
      }
    } else if (selection.kind === 'agent' || selection.kind === 'agent-create') {
      await this.store.saveAgentFromEditor(this.agentEditorForm());
      this.agentApiKeyEdited = false;
      this.agentApiKeyFocused = false;
      this.agentAdminApiKeyEdited = false;
      this.agentAdminApiKeyFocused = false;
      const agent = this.store.selectedAgent();
      if (agent) this.bindAgentForm(agent);
    } else {
      return true;
    }
    return !this.store.error();
  }

  private async persistEditorChangesWithFeedback(): Promise<boolean> {
    const selection = this.store.selection();
    const ok = await this.persistEditorChanges();
    if (ok) {
      if (!this.store.notice()) {
        if (selection.kind === 'task') this.store.notice.set('Task saved.');
        else if (selection.kind === 'project' || selection.kind === 'subproject') {
          this.store.notice.set('Project saved.');
        } else if (selection.kind === 'agent' || selection.kind === 'agent-create') {
          this.store.notice.set('Agent saved.');
        } else {
          this.store.notice.set('Saved.');
        }
      }
      return true;
    }
    const reason = this.store.error() ?? 'Unknown error.';
    this.store.notice.set(`Save failed: ${reason}`);
    return false;
  }

  private bindTaskEditorFromTask(task: ProjectTask, options?: { resetPageTab?: boolean }): void {
    const linkSyncKey = `${task.dependencies.join('|')}|${(task.sibling_dependencies ?? []).join('|')}`;
    this.boundTaskFormId = task.task_id;
    this.taskLinkSyncKey = linkSyncKey;
    if (options?.resetPageTab) {
      this.taskPageTab.set('chat');
    }
    this.taskTitle = task.title;
    this.taskInitialPrompt = taskInitialPrompt(task);
    this.outputType = task.output_type;
    this.taskEditorKind = taskEditorKindFromTask(task);
    this.taskRepoPath = taskEditorRepoPathBaseline(task);
    this.taskExecuteMode = task.execute_config?.mode ?? 'script';
    this.taskExecuteScript = task.execute_config?.script ?? '';
    this.taskExecuteWorkflowId = task.execute_config?.workflow_id ?? '';
    this.dependencies = [...task.dependencies];
    this.siblingDependencies = [...(task.sibling_dependencies ?? [])];
    this.taskResearchAgentId = task.research_agent_id ?? '';
    this.taskCodeAgentId = task.code_agent_id ?? '';
    this.taskCursorChatLink = taskCursorChatLinkForTask(task);
    if (task.cursor_use_plan_mode !== undefined) {
      this.store.cursorUsePlanMode.set(task.cursor_use_plan_mode);
    }
    const project = this.store.project();
    const briefInput = {
      title: task.title,
      initialPrompt: taskInitialPrompt(task),
      dar: taskDar(task),
      outputType: task.output_type,
      nodeKind: task.node_kind,
      projectDar: project?.dar,
      repoUrl: project?.repo_url,
      lifecyclePhase: task.lifecycle_phase,
    };
    this.taskBriefForm = mergeTaskBriefWithDefaults(
      task.brief,
      applyTaskBriefDefaults(briefInput, {
        lifecyclePhase: task.lifecycle_phase,
        nodeKind: task.node_kind,
      }),
    );
    const defaultRepo = project?.repo_url?.trim() ?? '';
    if (task.output_type === 'code') {
      const out = this.store.codeOutput(task.task_id);
      this.codeRepo = out?.repo?.trim() || defaultRepo;
      this.codeBranch = task.brief?.git?.working_branch?.trim()
        || out?.branch?.trim()
        || (project ? currentWorkingBranchTask(task, project) : '');
      this.codeMergeBase = out?.merge_base_ref?.trim() ?? '';
      this.codeMessage = out?.pr_message ?? '';
      this.codeLink = out?.pr_link ?? '';
    } else if (task.output_type === 'research') {
      const out = this.store.researchOutput(task.task_id);
      this.researchRepo = out?.repo?.trim() || defaultRepo;
      this.researchBranch = task.brief?.git?.working_branch?.trim()
        || out?.branch?.trim()
        || (project ? currentWorkingBranchTask(task, project) : '');
      this.researchMergeBase = out?.merge_base_ref?.trim() ?? '';
      this.researchMessage = out?.pr_message ?? '';
      this.researchLink = out?.pr_link ?? '';
      this.researchPath = out?.path ?? `research/${task.project_id}/${task.task_id}/`;
    }
  }

  private async guardUnsavedChanges(navigate: () => Promise<void>): Promise<void> {
    if (!this.editorIsDirty()) {
      await navigate();
      return;
    }
    if (this.autoSaveEnabled()) {
      void this.finishUnsavedSaveAndNavigate(navigate);
      return;
    }
    this.pendingNavigation = navigate;
    this.unsavedPromptOpen.set(true);
  }

  confirmTaskGraphsFormatUpgrade(): void {
    void this.store.confirmTaskGraphsFormatUpgrade();
  }

  mindmapPlacementMigrateOfferOpen(): boolean {
    const id = this.store.mindmapPlacementMigrateOfferProjectId();
    return Boolean(id && id === this.store.projectId());
  }

  mindmapPlacementMigrationReviewOpen(): boolean {
    const review = this.store.mindmapPlacementMigrationReview();
    return Boolean(review && review.projectId === this.store.projectId());
  }

  dismissMindmapPlacementMigrateOffer(): void {
    this.store.dismissMindmapPlacementMigrateOffer();
  }

  confirmMindmapPlacementMigration(): void {
    void this.store.confirmMindmapPlacementMigration();
  }

  acceptMindmapPlacementMigration(): void {
    void this.store.acceptMindmapPlacementMigration();
  }

  mindmapPlacementLegacyUnconverted(): boolean {
    const project = this.store.project();
    if (!project) return false;
    if (this.mindmapPlacementMigrateOfferOpen() || this.mindmapPlacementMigrationReviewOpen()) return false;
    return mindmapNeedsInteractivePlacementMigration(project, this.store.tasks());
  }

  revertMindmapPlacementMigration(): void {
    void this.store.revertMindmapPlacementMigration();
  }

  unsavedChoice(choice: 'no' | 'yes' | 'yes-always'): void {
    void this.resolveUnsavedChoice(choice);
  }

  private async resolveUnsavedChoice(choice: 'no' | 'yes' | 'yes-always'): Promise<void> {
    const navigate = this.pendingNavigation;
    if (!navigate) return;
    if (choice === 'no') {
      this.pendingNavigation = null;
      this.unsavedPromptOpen.set(false);
      await navigate();
      return;
    }
    if (choice === 'yes-always') {
      this.autoSaveEnabled.set(true);
      void this.preferences.saveAutoSave(true);
    }
    this.pendingNavigation = null;
    this.unsavedPromptOpen.set(false);
    void this.finishUnsavedSaveAndNavigate(navigate);
  }

  retryEditorSave(): void {
    void this.persistEditorChangesOptimistic();
  }

  private async finishUnsavedSaveAndNavigate(navigate: () => Promise<void>): Promise<void> {
    const saved = await this.persistEditorChangesOptimistic();
    if (!saved) {
      return;
    }
    if (this.editorIsDirty()) {
      const updated = this.store.selectedTask();
      if (updated && this.store.selection().kind === 'task') {
        this.bindTaskEditorFromTask(updated);
      }
    }
    if (this.editorIsDirty()) {
      this.store.editorSaveError.set(
        'Save succeeded but the editor still has unsynced fields. Fix the fields or use No to discard and leave.',
      );
      return;
    }
    await navigate();
  }

  private async persistEditorChangesOptimistic(): Promise<boolean> {
    const selection = this.store.selection();
    if (selection.kind === 'project') {
      return this.store.saveProjectFromEditor({
        title: this.title.trim(),
        repo_url: this.projectRepo.trim(),
        release_source_ref: this.projectBranch.trim() || 'develop',
        release_target_ref: this.projectTargetBranch.trim() || 'main',
        project_working_branch: this.projectWorkingBranch.trim() || undefined,
        github_pat: this.projectGithubPat.trim(),
        dar: this.battleplanPromptForm.project_standing_context,
        default_research_agent_id: this.defaultResearchAgentId,
        default_code_agent_id: this.defaultCodeAgentId,
        mindmap_theme: this.mindmapTheme,
        release_post_merge_prompt: normalizeReleasePostMergePromptForSave(this.battleplanPromptForm.release_post_merge),
        prompts: normalizePromptOverridesForSave(this.battleplanPromptForm),
      });
    }
    if (selection.kind === 'subproject') {
      return this.store.saveEditorProjectFromEditor({
        title: this.title.trim(),
        repo_url: this.projectRepo.trim(),
        release_source_ref: this.projectBranch.trim() || 'develop',
        github_pat: this.projectGithubPat.trim(),
        dar: this.projectDar,
        initial_prompt: this.subprojectInitialPrompt,
      });
    }
    if (selection.kind === 'task') {
      const task = this.store.selectedTask();
      if (!task) return false;
      const ok = await this.store.saveTaskFromEditor(buildTaskEditorSavePatch(task, {
        title: this.taskTitle,
        initial_prompt: this.taskInitialPrompt,
        editor_kind: this.taskEditorKind,
        dependencies: this.dependencies,
        sibling_dependencies: this.siblingDependencies,
        research_agent_id: this.taskResearchAgentId,
        code_agent_id: this.taskCodeAgentId,
        repo_path: this.taskRepoPath,
        brief: this.taskBriefForm,
        execute_config: this.taskExecuteConfigPatch(),
        cursor_chat_link: this.taskCursorChatLink,
      }));
      if (ok) {
        this.outputType = fieldsFromTaskEditorKind(this.taskEditorKind).output_type;
        const updated = this.store.selectedTask();
        if (updated) {
          this.bindTaskEditorFromTask(updated);
        }
      }
      return ok;
    }
    if (selection.kind === 'agent' || selection.kind === 'agent-create') {
      await this.store.saveAgentFromEditor(this.agentEditorForm());
      if (this.store.error()) {
        this.store.editorSaveError.set(this.store.error());
        return false;
      }
      this.agentApiKeyEdited = false;
      this.agentApiKeyFocused = false;
      this.agentAdminApiKeyEdited = false;
      this.agentAdminApiKeyFocused = false;
      const agent = this.store.selectedAgent();
      if (agent) this.bindAgentForm(agent);
      return true;
    }
    return true;
  }

  checkForUpdates(): void {
    if (!this.desktop) {
      this.store.notice.set('Updates are only available in the desktop app.');
      return;
    }
    void electronBridge()?.invoke<{ ok: boolean; upToDate?: boolean; message?: string; current?: string; latest?: string }>('update:check')
      .then((result) => {
        if (!result.ok) {
          this.store.error.set(result.message ?? 'Could not check for updates.');
          return;
        }
        if (result.upToDate) {
          this.store.notice.set(`Battleplan ${result.current ?? ''} is up to date.`);
        }
      });
  }

  chooseTheme(event: Event): void {
    this.applyThemeChoice((event.target as HTMLSelectElement).value as ThemeId);
  }

  applyThemeChoice(theme: ThemeId): void {
    this.themeId.set(theme);
    applyTheme(theme, !this.desktop);
    void this.preferences.saveTheme(theme);
  }

  projectTabTitle(projectId: string): string {
    const project = this.store.projects().find((item) => item.project_id === projectId);
    const title = project?.title ?? 'Project';
    if (this.projectTabShowsDirty(projectId)) return `${title} *`;
    return title;
  }

  projectTabShowsDirty(projectId: string): boolean {
    if (this.store.projectId() !== projectId) return false;
    if (this.store.selection().kind !== 'project') return false;
    return this.editorIsDirty();
  }

  setProjectPageTab(tab: 'chat' | 'git' | 'prompts' | 'skills' | 'agents' | 'graph' | 'decisions' | 'analysis' | 'orchestration'): void {
    this.projectPageTab.set(tab);
    if (tab === 'graph') {
      this.logGraphUi('project_graph_tab_opened');
    }
    if (tab === 'decisions') {
      void this.store.loadDecisionLedger();
    }
    if (tab === 'orchestration') {
      void this.loadProjectScoringConfig();
    }
  }

  async loadProjectScoringConfig(): Promise<void> {
    const project = this.store.project();
    if (!project) return;
    try {
      const config = await this.store.readProjectScoringConfig(project.project_id);
      this.projectScoringConfig.set(config);
      this.projectScoringConfigLoaded.set(true);
    } catch (error) {
      this.store.error.set(error instanceof Error ? error.message : String(error));
    }
  }

  async saveProjectScoringConfig(config: ScoringConfigDocument): Promise<void> {
    const project = this.store.project();
    if (!project) return;
    try {
      await this.store.saveProjectScoringConfig(project.project_id, config);
      this.projectScoringConfig.set(config);
      this.store.notice.set('Scoring config saved to Source branch; agents steered to refresh.');
    } catch (error) {
      this.store.error.set(error instanceof Error ? error.message : String(error));
    }
  }

  resetProjectScoringConfigDefaults(): void {
    this.projectScoringConfig.set(defaultScoringConfig());
  }

  private logGraphUi(
    step: string,
    extra: Record<string, unknown> = {},
    focusTaskId?: string,
  ): void {
    logGraphTabDisposition('ui', step, this.store.project() ?? null, this.store.tasks(), focusTaskId, {
      busy: this.store.busy(),
      error: this.store.error(),
      notice: this.store.notice(),
      selection_kind: this.store.selection().kind,
      ...extra,
    });
  }

  projectGitRepoFolder(project: import('./core/models').Project): string {
    return battleplanProjectDir(project.project_id);
  }

  decisionDispatchChipNote(task: ProjectTask, decisionId: string): string | null {
    const entry = this.store.decisionLedgerEntries().find((row) => row.decision_id === decisionId);
    if (!entry) return null;
    const applicable = this.store.applicableLedgerEntriesForTask(task.task_id);
    if (applicable.some((row) => row.decision_id === decisionId)) {
      return ANSWERED_FROM_LEDGER_NOTE;
    }
    return formatLedgerEntryProvenance(entry, this.store.taskTitleById());
  }

  taskDecisionsSentSummary(task: ProjectTask): string {
    const ids = task.last_dispatch_decision_ids ?? [];
    if (ids.length === 0) return 'None on last dispatch';
    if (ids.length === 1) return `Last dispatch: ${ids[0]}`;
    return `Last dispatch: ${ids.length} decisions`;
  }

  ledgerEntryProvenanceLabel(entry: DecisionLedgerEntry): string {
    return formatLedgerEntryProvenance(entry, this.store.taskTitleById());
  }

  battleplanPromptFieldName(id: BattleplanPromptId): string {
    return `battleplanPrompt-${id}`;
  }

  onBattleplanPromptBlur(): void {
    this.projectDar = this.battleplanPromptForm.project_standing_context;
    this.releasePostMergePrompt = this.battleplanPromptForm.release_post_merge;
    this.onEditorFieldBlur();
  }

  async activateProjectTab(projectId: string): Promise<void> {
    if (projectId === this.store.projectId()) return;
    await this.flushProjectUiPersist();
    const restored = await this.store.switchProjectTab(projectId, {
      paneWidth: this.paneWidth(),
      mindmapView: this.captureMindmapView(),
    });
    this.pendingMapView = restored.mindmapView;
    this.mapViewProjectId = '';
    this.paneWidth.set(restored.paneWidth);
  }

  async closeActiveProject(): Promise<void> {
    await this.flushProjectUiPersist();
    const restored = await this.store.closeActiveProjectTab({
      paneWidth: this.paneWidth(),
      mindmapView: this.captureMindmapView(),
    });
    if (restored) {
      this.pendingMapView = restored.mindmapView;
      this.mapViewProjectId = '';
      this.paneWidth.set(restored.paneWidth);
    } else {
      this.pendingMapView = null;
      this.mapViewProjectId = '';
    }
  }

  releasePendingChanges(): void {
    const project = this.store.project();
    if (!project) return;
    if (!project.repo_url?.trim()) {
      this.store.error.set('Add a repository URL on the project before releasing.');
      return;
    }
    if (!project.github_pat?.trim()) {
      this.store.error.set('Add a GitHub token on the project before releasing.');
      return;
    }
    this.releaseBranchLoadError = '';
    this.releaseSourceBranchDraft = releaseSourceBranch(project);
    this.releaseTargetBranchDraft = releaseTargetBranch(project);
    this.releaseBranchOptions = [];
    this.releaseChangesModalOpen.set(true);
    this.releaseBranchesLoading = true;
    void this.store.loadReleaseBranchOptions(project.project_id)
      .then((branches) => {
        this.releaseBranchOptions = this.ensureBranchInList(branches, [
          this.releaseSourceBranchDraft,
          this.releaseTargetBranchDraft,
        ]);
      })
      .catch((error) => {
        this.releaseBranchLoadError = error instanceof Error ? error.message : 'Could not list branches.';
        this.releaseBranchOptions = this.ensureBranchInList([], [
          this.releaseSourceBranchDraft,
          this.releaseTargetBranchDraft,
        ]);
      })
      .finally(() => {
        this.releaseBranchesLoading = false;
      });
  }

  cancelReleaseChanges(): void {
    this.releaseChangesModalOpen.set(false);
  }

  confirmReleaseChanges(): void {
    this.releaseChangesModalOpen.set(false);
    void this.store.confirmReleasePendingChanges(this.releaseSourceBranchDraft, this.releaseTargetBranchDraft);
  }

  private ensureBranchInList(branches: string[], extra: string[]): string[] {
    const merged = new Set(branches);
    for (const name of extra) {
      if (name.trim()) merged.add(name.trim());
    }
    return [...merged].sort((left, right) => left.localeCompare(right));
  }

  canConfigurePendingBranches(): boolean {
    const projectId = this.store.projectId();
    return projectId ? this.store.projectService.hasRepository(projectId) : false;
  }

  pendingSourceBranchName(): string {
    return this.store.projectService.sourceBranch();
  }

  pendingTargetBranchName(): string {
    return this.store.projectService.targetBranch();
  }

  refreshPendingChangesFromGit(): void {
    void this.store.refreshPendingChanges();
  }

  pendingChangesEmptyLabel(): string {
    if (!this.canConfigurePendingBranches()) {
      return 'Add a repository URL to sync pending changes from GitHub.';
    }
    return `No commits on ${this.pendingSourceBranchName()} ahead of ${this.pendingTargetBranchName()}.`;
  }

  onPendingSourceBranchChange(branch: string): void {
    if (branch === this.pendingSourceBranchName()) return;
    void this.store.updateReleaseBranchRefs(branch, this.pendingTargetBranchName());
  }

  onPendingTargetBranchChange(branch: string): void {
    if (branch === this.pendingTargetBranchName()) return;
    void this.store.updateReleaseBranchRefs(this.pendingSourceBranchName(), branch);
  }

  startResize(event: PointerEvent): void {
    event.preventDefault();
    const startX = event.clientX;
    const start = this.paneWidth();
    const move = (ev: PointerEvent) => {
      const next = Math.min(window.innerWidth - 360, Math.max(320, start + ev.clientX - startX));
      this.paneWidth.set(next);
    };
    const up = () => {
      this.scheduleProjectUiPersist();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  onMapStageScroll(): void {
    this.scheduleProjectUiPersist();
  }

  private captureMindmapView(): MindmapViewState | null {
    const stage = this.mapStage()?.nativeElement;
    if (!stage) return null;
    return mindmapViewFromScroll(stage.scrollLeft, stage.scrollTop, this.zoom());
  }

  private applyMindmapView(view: MindmapViewState | null): void {
    const stage = this.mapStage()?.nativeElement;
    if (!stage) return;
    if (!view) {
      this.centerMap();
      return;
    }
    const scroll = mindmapScrollFromView(view);
    this.zoom.set(scroll.zoom);
    queueMicrotask(() => {
      stage.scrollLeft = scroll.scrollLeft;
      stage.scrollTop = scroll.scrollTop;
    });
  }

  private scheduleProjectUiPersist(): void {
    if (this.uiPersistTimer) clearTimeout(this.uiPersistTimer);
    this.uiPersistTimer = setTimeout(() => {
      void this.flushProjectUiPersist();
    }, 400);
  }

  private async flushProjectUiPersist(): Promise<void> {
    const projectId = this.store.projectId();
    const mindmapView = this.captureMindmapView();
    if (!projectId || !mindmapView) return;
    await this.store.saveProjectWorkspaceUi(projectId, this.paneWidth(), mindmapView);
  }

  private centerMap(): void {
    const stage = this.mapStage()?.nativeElement;
    if (!stage) return;
    const layout = this.map();
    const project = layout.nodes.find((node) => node.id === 'project');
    const view = mindmapViewCenteredOnWorldPoint(
      project?.x ?? layout.width / 2,
      project?.y ?? layout.height / 2,
      stage.clientWidth,
      stage.clientHeight,
      this.zoom(),
    );
    const scroll = mindmapScrollFromView(view);
    stage.scrollLeft = scroll.scrollLeft;
    stage.scrollTop = scroll.scrollTop;
    this.scheduleProjectUiPersist();
  }

  private zoomAt(offsetX: number, offsetY: number, factor: number): void {
    const stage = this.mapStage()?.nativeElement;
    const previous = this.zoom();
    const next = clampZoom(previous * factor);
    if (!stage || next === previous) {
      this.zoom.set(next);
      this.scheduleProjectUiPersist();
      return;
    }
    const worldX = (stage.scrollLeft + offsetX) / previous;
    const worldY = (stage.scrollTop + offsetY) / previous;
    this.zoom.set(next);
    queueMicrotask(() => {
      stage.scrollLeft = worldX * next - offsetX;
      stage.scrollTop = worldY * next - offsetY;
      this.scheduleProjectUiPersist();
    });
  }

  showCursorKey(): boolean {
    return !this.cursorKey.ready() || this.signingOpen();
  }

  showGithubPat(): boolean {
    return this.githubPatOpen();
  }

  openCursorKey(): void {
    this.keyError = '';
    this.replacingKey = false;
    this.signingOpen.set(true);
  }

  closeCursorKey(): void {
    this.apiKey = '';
    this.keyError = '';
    this.replacingKey = false;
    this.signingOpen.set(false);
  }

  saveCursorKey(): void {
    this.keyError = '';
    void this.cursorKey.save(this.apiKey).then(() => {
      this.apiKey = '';
      this.replacingKey = false;
      this.signingOpen.set(false);
      if (this.store.projects().length === 0) void this.store.loadProjects();
    }).catch((error) => {
      this.keyError = error instanceof Error ? error.message : 'Could not save that key.';
    });
  }

  clearCursorKey(): void {
    void this.cursorKey.clear();
    this.apiKey = '';
    this.replacingKey = false;
    this.signingOpen.set(true);
  }

  openGithubPat(): void {
    this.githubPatError = '';
    this.githubPatDraft = this.preferences.githubPat();
    this.replacingGithubPat = false;
    this.githubPatOpen.set(true);
  }

  closeGithubPat(): void {
    this.githubPatDraft = '';
    this.githubPatError = '';
    this.replacingGithubPat = false;
    this.githubPatOpen.set(false);
  }

  saveGithubPat(): void {
    this.githubPatError = '';
    void this.preferences.saveGithubPat(this.githubPatDraft).then(() => {
      this.closeGithubPat();
      this.store.notice.set('GitHub token saved for desktop updates.');
    }).catch((error) => {
      this.githubPatError = error instanceof Error ? error.message : 'Could not save that token.';
    });
  }

  clearGithubPat(): void {
    void this.preferences.clearGithubPat();
    this.githubPatDraft = '';
    this.replacingGithubPat = true;
  }

  planMarkdown(value: string | undefined): string {
    return prepareMarkdown(value ?? '');
  }

  chatMessageMarkdown(message: ChatMessage): string {
    const eligibility = this.planBuildEligible();
    const prompt = this.agentInteractionPrompt();
    if (
      message.role === 'assistant'
      && eligibility
      && message.message_id === eligibility.assistantMessageId
    ) {
      const content = message.content?.trim() ?? '';
      const plan = eligibility.planMarkdown.trim();
      if (plan && (!content || (plan.length > content.length + 40 && !content.includes(plan.slice(0, Math.min(80, plan.length)))))) {
        return content ? `${content}\n\n---\n\n${plan}` : plan;
      }
    }
    if (message.role === 'assistant' && prompt?.kind === 'build_spec' && message.message_id === prompt.messageId) {
      const plan = prompt.buildSpecMarkdown?.trim();
      const content = message.content?.trim() ?? '';
      if (plan && plan !== content && !content.includes(plan.slice(0, Math.min(80, plan.length)))) {
        return content ? `${content}\n\n---\n\n${plan}` : plan;
      }
    }
    return message.content ?? '';
  }

  otherTasks(): ProjectTask[] {
    const current = this.store.selectedTask();
    return this.store.tasks().filter((task) => task.task_id !== current?.task_id);
  }

  taskHasChildren(taskId: string): boolean {
    const tasks = this.store.tasks();
    const task = tasks.find((item) => item.task_id === taskId);
    if (!task) return false;
    const byId = new Map(tasks.map((item) => [item.task_id, item]));
    return normalChildIds(task, byId).length > 0;
  }

  taskHasParent(taskId: string): boolean {
    return normalParentIds(taskId, this.store.tasks()).length > 0;
  }

  taskTopRightControlPoint(node: MindmapNode, slotFromRight: number): { x: number; y: number } {
    return {
      x: node.x + node.width / 2 - 14 - slotFromRight * 28,
      y: node.y - node.height / 2 + 14,
    };
  }

  orchestrationMindmapControls(node: MindmapNode): Array<'play' | 'stop' | 'pause'> {
    if (node.kind !== 'task') return [];
    const controls: Array<'play' | 'stop' | 'pause'> = [];
    if (this.taskHasParent(node.id)) controls.push('pause');
    if (this.store.graphOrchestrationActive()) {
      if (this.store.isTaskOrchestrationExecuting(node.id)) controls.push('stop');
    } else if (this.taskHasChildren(node.id)) {
      controls.push('play');
    }
    return controls;
  }

  playTaskGraph(taskId: string, event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    void this.store.startGraphOrchestration(taskId);
  }

  stopTaskGraphFromNode(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    void this.store.stopGraphOrchestration();
  }

  toggleTaskGraphPause(taskId: string, event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    if (!this.store.graphOrchestrationActive()) return;
    if (!this.store.isTaskInOrchestrationScope(taskId)) return;
    void this.store.toggleOrchestrationTaskPause(taskId);
  }

  isMindmapLinkSelected(edge: MindmapEdge): boolean {
    const selected = this.selectedMindmapLink();
    return Boolean(selected && linkKey(selected) === linkKey(edge));
  }

  mindmapLinkHandleVisible(edge: MindmapEdge, end: 'from' | 'to'): boolean {
    return this.isMindmapLinkSelected(edge);
  }

  mindmapLinkHandlePoint(edge: MindmapEdge, end: 'from' | 'to'): { x: number; y: number } {
    const drag = this.linkEndpointDrag();
    if (drag && linkKey(drag.link) === linkKey(edge) && drag.end === end) {
      return { x: drag.x, y: drag.y };
    }
    return end === 'from' ? { x: edge.x1, y: edge.y1 } : { x: edge.x2, y: edge.y2 };
  }

  onMindmapLinkPointerDown(edge: MindmapEdge, event: PointerEvent): void {
    event.stopPropagation();
    event.preventDefault();
    this.selectedMindmapLink.set({ kind: edge.kind, from: edge.from, to: edge.to });
  }

  onMindmapLinkHandlePointerDown(edge: MindmapEdge, end: 'from' | 'to', event: PointerEvent): void {
    event.stopPropagation();
    event.preventDefault();
    if (event.button !== 0) return;
    const link: MindmapLinkRef = { kind: edge.kind, from: edge.from, to: edge.to };
    this.selectedMindmapLink.set(link);
    const start = this.mindmapLinkHandlePoint(edge, end);
    this.linkEndpointDrag.set({ link, end, x: start.x, y: start.y });
    this.mindmapLinkDropTargetId.set(null);
    this.mindmapLinkDragActive = true;
    this.connectHover.set(null);
    const stage = this.mapStage()?.nativeElement;
    if (!stage) return;
    const originalEndId = end === 'from' ? link.from : link.to;
    const move = (ev: PointerEvent): void => {
      const rect = stage.getBoundingClientRect();
      const world = pointerToWorld(ev.clientX, ev.clientY, rect, stage.scrollLeft, stage.scrollTop, this.zoom());
      this.linkEndpointDrag.set({ link, end, x: world.x, y: world.y });
      const outsidePx = 10 / this.zoom();
      let dropId: string | null = null;
      for (const candidate of [...this.map().nodes].reverse()) {
        if (candidate.id === originalEndId) continue;
        if (pickConnectHoverSide(candidate, world.x, world.y, outsidePx)) {
          dropId = candidate.id;
          break;
        }
      }
      if (!dropId) {
        const hit = mindmapNodeAtPoint(this.map().nodes, world.x, world.y);
        if (hit && hit.id !== originalEndId) dropId = hit.id;
      }
      this.mindmapLinkDropTargetId.set(dropId);
      document.body.style.cursor = dropId ? 'copy' : 'grabbing';
    };
    const finish = (ev: PointerEvent): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      document.body.style.cursor = '';
      this.mindmapLinkDragActive = false;
      this.mindmapLinkDropTargetId.set(null);
      this.linkEndpointDrag.set(null);
      const rect = stage.getBoundingClientRect();
      const world = pointerToWorld(ev.clientX, ev.clientY, rect, stage.scrollLeft, stage.scrollTop, this.zoom());
      const outsidePx = 10 / this.zoom();
      let dropNodeId: string | null = null;
      for (const candidate of [...this.map().nodes].reverse()) {
        if (candidate.id === originalEndId) continue;
        if (pickConnectHoverSide(candidate, world.x, world.y, outsidePx)) {
          dropNodeId = candidate.id;
          break;
        }
      }
      if (!dropNodeId) {
        const target = mindmapNodeAtPoint(this.map().nodes, world.x, world.y);
        if (target && target.id !== originalEndId) dropNodeId = target.id;
      }
      if (!dropNodeId || dropNodeId === originalEndId) return;
      const anchorId = end === 'from' ? link.to : link.from;
      if (dropNodeId === anchorId && dropNodeId !== 'project') return;
      if (link.kind === 'child' || link.kind === 'sibling' || link.kind === 'project-root') {
        void this.store.relocateMindmapLink(link, end, dropNodeId);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  }

  isMapSelected(node: MindmapNode): boolean {
    const selection = this.store.selection();
    if (node.kind === 'project') return selection.kind === 'project';
    return (selection.kind === 'task' || selection.kind === 'subproject' || selection.kind === 'code' || selection.kind === 'research')
      && selection.taskId === node.id;
  }

  isMapGroupSelected(node: MindmapNode): boolean {
    return this.mapGroupSelection().includes(node.id);
  }

  mapMarqueeStyle(rect: WorldRect): { left: string; top: string; width: string; height: string } {
    return {
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.right - rect.left}px`,
      height: `${rect.bottom - rect.top}px`,
    };
  }

  clearMapGroupSelection(): void {
    this.mapGroupSelection.set([]);
    this.mapMarquee.set(null);
  }

  private worldPointFromPointer(event: PointerEvent): { x: number; y: number } | null {
    const stage = this.mapStage()?.nativeElement;
    if (!stage) return null;
    return pointerToWorld(
      event.clientX,
      event.clientY,
      stage.getBoundingClientRect(),
      stage.scrollLeft,
      stage.scrollTop,
      this.zoom(),
    );
  }

  private chatPanelScrollKey(): string | null {
    const selection = this.store.selection();
    const projectId = this.store.project()?.project_id;
    if (!projectId) return null;
    switch (selection.kind) {
      case 'project':
        return `${projectId}:project`;
      case 'task':
        return selection.taskId ? `${projectId}:task:${selection.taskId}` : null;
      case 'subproject':
        return selection.taskId ? `${projectId}:subproject:${selection.taskId}` : null;
      default:
        return null;
    }
  }

  private clearChatTranscriptInitialScroll(): void {
    this.chatTranscriptScrollObserver?.disconnect();
    this.chatTranscriptScrollObserver = undefined;
    if (this.chatTranscriptScrollTimer) {
      clearTimeout(this.chatTranscriptScrollTimer);
      this.chatTranscriptScrollTimer = undefined;
    }
  }

  private scheduleChatTranscriptScrollToBottom(attempt = 0): void {
    const element = this.chatTranscript()?.nativeElement;
    if (!element) {
      if (attempt < 30) {
        requestAnimationFrame(() => this.scheduleChatTranscriptScrollToBottom(attempt + 1));
      }
      return;
    }
    this.clearChatTranscriptInitialScroll();
    const scrollToBottom = (): void => {
      element.scrollTop = element.scrollHeight;
    };
    scrollToBottom();
    requestAnimationFrame(scrollToBottom);
    this.chatTranscriptScrollObserver = new ResizeObserver(scrollToBottom);
    this.chatTranscriptScrollObserver.observe(element);
    this.chatTranscriptScrollTimer = setTimeout(() => {
      scrollToBottom();
      this.clearChatTranscriptInitialScroll();
    }, 3000);
  }

  timeline(): ChatTimelineItem[] {
    return buildChatTimeline(this.store.messages(), this.store.artifacts());
  }

  planBuildForMessage(message: ChatMessage): PlanBuildEligibility | null {
    if (message.role !== 'assistant') return null;
    const eligible = this.planBuildEligible();
    if (eligible?.assistantMessageId === message.message_id) return eligible;
    return null;
  }

  planBuildForArtifact(artifact: ChatArtifact): PlanBuildEligibility | null {
    const eligible = this.planBuildEligible();
    if (!eligible) return null;
    const path = artifact.path ?? artifact.name ?? '';
    if (!PLAN_ARTIFACT_PATH_RE.test(path) || !artifact.text?.trim()) return null;
    return eligible;
  }

  speaker(message: ChatMessage): string {
    if (message.role === 'change') return 'Update';
    return message.role === 'user' ? 'You' : 'Cursor';
  }

  markdownArtifact(artifact: ChatArtifact): boolean {
    return artifact.content_type === 'text' && isMarkdownPath(artifact.path);
  }

  onMindmapThemeChange(): void {
    void this.store.saveMindmapTheme(this.mindmapTheme);
  }

  onCursorUsePlanModeChange(usePlanMode: boolean): void {
    void this.store.setCursorUsePlanMode(usePlanMode);
  }

  saveProject(): void {
    void this.store.saveProject({
      title: this.title.trim(),
      repo_url: this.projectRepo.trim(),
      release_source_ref: this.projectBranch.trim() || 'develop',
      release_target_ref: this.projectTargetBranch.trim() || 'main',
      project_working_branch: this.projectWorkingBranch.trim() || undefined,
      github_pat: this.projectGithubPat.trim(),
      dar: this.projectDar,
      mindmap_theme: this.mindmapTheme,
      default_research_agent_id: this.defaultResearchAgentId,
      default_code_agent_id: this.defaultCodeAgentId,
      release_post_merge_prompt: normalizeReleasePostMergePromptForSave(this.releasePostMergePrompt),
    });
  }

  saveSubproject(): void {
    void this.store.saveEditorProject({
      title: this.title.trim(),
      repo_url: this.projectRepo.trim(),
      release_source_ref: this.projectBranch.trim() || 'develop',
      github_pat: this.projectGithubPat.trim(),
      dar: this.projectDar,
      initial_prompt: this.subprojectInitialPrompt,
    });
  }

  taskWorkflowHint(task: ProjectTask): string | undefined {
    return workflowHintForTask(task);
  }

  isDiscoveryRootTask(task: ProjectTask): boolean {
    return taskIsDiscoveryRoot(task);
  }


  /** Discovery interview: user may Send after the agent’s first reply. */
  taskDiscoveryInterviewActive(task: ProjectTask): boolean {
    if (!taskIsDiscoveryRoot(task)) return false;
    return this.store.messages().some((message) => message.role === 'assistant');
  }

  /** Approximate Goal + Start Discovery before the first agent reply. */
  showDiscoverySetup(task: ProjectTask): boolean {
    return taskIsDiscoveryRoot(task)
      && !this.store.hasActiveDiscoverySession(task.task_id)
      && !isBrainstormingAbandoned(task)
      && !this.taskDiscoveryInterviewActive(task);
  }

  brainstormAbandoned(task: ProjectTask): boolean {
    return isBrainstormRootTask(task) && isBrainstormingAbandoned(task);
  }

  showAbandonBrainstorming(task: ProjectTask): boolean {
    if (!isBrainstormRootTask(task) || isBrainstormingAbandoned(task) || task.status === 'ABANDONED') {
      return false;
    }
    return this.store.hasActiveDiscoverySession(task.task_id) || this.taskDiscoveryInterviewActive(task);
  }

  brainstormChatComposerVisible(task: ProjectTask): boolean {
    if (!taskIsDiscoveryRoot(task)) return true;
    return this.taskDiscoveryInterviewActive(task)
      || isBrainstormingAbandoned(task)
      || (isBrainstormRootTask(task) && task.status === 'DONE');
  }

  /** Discovery root after Start Discovery was clicked (session active or chat underway). */
  discoveryStarted(task: ProjectTask): boolean {
    return taskIsDiscoveryRoot(task) && (
      this.store.hasActiveDiscoverySession(task.task_id)
      || this.taskDiscoveryInterviewActive(task)
    );
  }

  taskChatComposerEnabled(task: ProjectTask): boolean {
    if (taskIsDiscoveryRoot(task)) return this.brainstormChatComposerVisible(task);
    if (task.status === 'ABANDONED') return false;
    return true;
  }

  /** First chat message for a task that has not been executed yet (composer or Initial Prompt). */
  taskPendingStartMessage(task: ProjectTask): string {
    const draft = this.chatDraft.trim();
    if (draft) return draft;
    if (!this.taskAgentStarted(task)) return this.taskInitialPrompt.trim();
    return '';
  }

  taskChatComposerPlaceholder(task: ProjectTask): string {
    if (isBrainstormRootTask(task) && (isBrainstormingAbandoned(task) || task.status === 'DONE')) {
      return 'Start a new brainstorming session (restarts the grilling workflow).';
    }
    if (!this.taskAgentStarted(task) && !taskIsDiscoveryRoot(task)) {
      return 'Message to start this task, or use Initial Prompt above.';
    }
    return 'Continue this task chat.';
  }

  taskAgentStarted(task: ProjectTask): boolean {
    const project = this.store.project();
    if (!project) return Boolean(task.cursor_agent_id);
    return taskResearchChatStarted(task, project, this.store.agents());
  }

  libraryAgents(kind: AgentKind): ProjectAgent[] {
    return libraryAgentsForKind(this.store.agents(), kind);
  }

  subprojectAgentStarted(): boolean {
    return Boolean(this.store.editorProject()?.cursor_agent_id);
  }

  async executeTask(): Promise<void> {
    this.store.chatActionPending.set('execute');
    try {
      await this.saveTask();
      if (!this.store.error()) await this.store.executeTask();
    } finally {
      this.store.chatActionPending.set(null);
    }
  }

  async startDiscovery(): Promise<void> {
    try {
      await this.saveTask();
      if (!this.store.error()) await this.store.generateTasks();
    } catch {
      // saveTask / generateTasks surface errors on the store
    }
  }

  async executeSubproject(): Promise<void> {
    this.store.chatActionPending.set('execute');
    try {
      await this.store.saveEditorProject({
        title: this.title.trim(),
        repo_url: this.projectRepo.trim(),
        release_source_ref: this.projectBranch.trim() || 'develop',
        github_pat: this.projectGithubPat.trim(),
        dar: this.projectDar,
        initial_prompt: this.subprojectInitialPrompt,
      });
      if (!this.store.error()) await this.store.executeSubprojectChat();
    } finally {
      this.store.chatActionPending.set(null);
    }
  }

  onTaskMergeFieldBlur(): void {
    if (!this.taskMergeOutputDirty()) return;
    void this.saveTaskMergeOutput();
  }

  private taskMergeOutputDirty(): boolean {
    const task = this.store.selectedTask();
    if (!task) return false;
    if (task.output_type === 'code') {
      const out = this.store.codeOutput(task.task_id);
      const configuredBranch = this.store.selectedTask()?.brief?.git?.working_branch?.trim() ?? '';
      return this.codeRepo.trim() !== (out?.repo ?? '').trim()
        || this.codeBranch.trim() !== (configuredBranch || out?.branch || '').trim();
    }
    if (task.output_type === 'research') {
      const out = this.store.researchOutput(task.task_id);
      const configuredBranch = this.store.selectedTask()?.brief?.git?.working_branch?.trim() ?? '';
      return this.researchRepo.trim() !== (out?.repo ?? '').trim()
        || this.researchBranch.trim() !== (configuredBranch || out?.branch || '').trim();
    }
    return false;
  }

  async saveTaskMergeOutput(): Promise<void> {
    const task = this.store.selectedTask();
    if (!task) return;
    const branch = task.output_type === 'code' ? this.codeBranch.trim() : this.researchBranch.trim();
    const briefWithGit: TaskBrief = {
      ...this.taskBriefForm,
      git: branch ? { working_branch: branch } : this.taskBriefForm.git,
    };
    await this.store.saveTask(buildTaskEditorSavePatch(task, {
      title: this.taskTitle,
      initial_prompt: this.taskInitialPrompt,
      editor_kind: this.taskEditorKind,
      dependencies: this.dependencies,
      sibling_dependencies: this.siblingDependencies,
      research_agent_id: this.taskResearchAgentId,
      code_agent_id: this.taskCodeAgentId,
      repo_path: this.taskRepoPath,
      brief: briefWithGit,
      execute_config: this.taskExecuteConfigPatch(),
    }));
    if (task.output_type === 'code') {
      await this.store.saveCodeOutput({
        repo: this.codeRepo.trim(),
        branch,
        pr_message: this.codeMessage,
        pr_link: this.codeLink,
      });
      return;
    }
    if (task.output_type === 'research') {
      await this.store.saveResearchOutput({
        repo: this.researchRepo.trim(),
        branch,
        pr_message: this.researchMessage,
        pr_link: this.researchLink,
        path: this.researchPath.trim() || `research/${task.project_id}/${task.task_id}/`,
      });
    }
  }

  taskApproveMergeBaseLabel(): string {
    const project = this.store.project();
    return project ? sourceBranch(project) : 'develop';
  }

  approveTask(): void {
    void (async () => {
      await this.saveTaskMergeOutput();
      if (this.store.error()) return;
      void this.store.approve();
    })();
  }

  approveProjectRelease(): void {
    void this.store.approveProjectRelease();
  }

  approveAgentBuild(): void {
    void this.store.approveAgentBuildSpec();
  }

  acceptGrillingRecommendations(): void {
    const prompt = this.agentInteractionPrompt();
    if (!prompt || prompt.kind !== 'grilling') return;
    void this.store.acceptAgentGrillingRecommendations(prompt.questions);
  }

  requestGrillingFullDetails(question: GrillingQuestion): void {
    void this.store.requestGrillingFullDetails(question);
  }

  projectRootStatus(project: { status?: TaskStatus }): TaskStatus {
    return project.status ?? 'TODO';
  }

  onProjectStatusChange(event: Event): void {
    const status = (event.target as HTMLSelectElement).value as TaskStatus;
    void this.store.transitionProject(status, true);
  }

  chatActionsLocked(): boolean {
    return this.store.chatActionPending() !== null || this.store.busy();
  }

  chatSendDisabled(): boolean {
    return this.chatActionsLocked() || this.store.chatAgentSyncing();
  }

  planBuildDisabled(): boolean {
    return this.chatActionsLocked();
  }

  taskPanelEditorActive(): boolean {
    const kind = this.store.selection().kind;
    return kind === 'task' || kind === 'subproject';
  }

  retryTaskConnection(taskId: string): void {
    void this.store.retryTaskAgentConnection(taskId);
  }

  deleteProject(): void {
    const project = this.store.project();
    if (project && confirm(`Delete "${project.title}"?`)) void this.store.deleteProject();
  }

  exportProject(): void {
    const project = this.store.project();
    if (!project || !this.portability.supported()) return;
    void this.portability.exportProject(project.project_id).then((result) => {
      if (!result.canceled && result.filePath) this.store.notice.set(`Exported to ${result.filePath}`);
    }).catch((error) => {
      this.store.error.set(error instanceof Error ? error.message : 'Export failed.');
    });
  }

  importProject(overwrite = false): void {
    if (!this.portability.supported()) return;
    void this.portability.importProject(overwrite).then(async (result) => {
      if (result.canceled) return;
      if (result.exists) {
        const ok = confirm('This project already exists. Do you want to overwrite your existing project?');
        if (ok) this.importProject(true);
        return;
      }
      if (result.project) {
        await this.store.loadProjects();
        const mindmapView = await this.store.selectProject(result.project.project_id);
        this.mapViewProjectId = '';
        this.pendingMapView = mindmapView;
        this.store.notice.set(`Imported "${result.project.title}".`);
      }
    }).catch((error) => {
      this.store.error.set(error instanceof Error ? error.message : 'Import failed.');
    });
  }

  dismissUpdate(): void {
    if (this.updateInstalling()) return;
    this.updatePrompt.set(null);
  }

  updateInstallStepStatus(step: 'download' | 'launch' | 'quit'): 'pending' | 'active' | 'done' {
    return resolveUpdateInstallStepStatus(step, this.updateInstallPhase());
  }

  installUpdate(): void {
    this.updateInstalling.set(true);
    this.updateInstallPhase.set('preparing');
    this.updateInstallMessage.set('Preparing download…');
    this.updateDownloadPercent.set(null);
    void electronBridge()?.invoke<{ ok: boolean; message?: string }>('update:install').then((result) => {
      if (!result.ok) {
        this.updateInstalling.set(false);
        this.updateInstallPhase.set(null);
        this.updateInstallMessage.set('');
        this.updateDownloadPercent.set(null);
        this.store.error.set(result.message ?? 'Could not install the update.');
      }
    });
  }

  zoomBy(factor: number): void {
    const stage = this.mapStage()?.nativeElement;
    if (!stage) {
      this.zoom.update((value) => clampZoom(value * factor));
      return;
    }
    this.zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, factor);
  }

  onMapWheel(event: WheelEvent): void {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const stage = this.mapStage()?.nativeElement;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
    this.zone.run(() => this.zoomAt(event.clientX - rect.left, event.clientY - rect.top, factor));
  }

  onStagePointerDown(event: PointerEvent): void {
    const target = event.target as HTMLElement;
    if (target.closest('.map-node, .map-connect-btn, .map-connection-head, .map-connect-panel, .map-panel-option, .map-convert-panel, .map-convert-handle, .map-orchestration-play, .map-orchestration-stop, .map-orchestration-pause, .map-link-handle, .map-link-hit, .zoom-controls, .agent-toolbox')) return;
    this.selectedMindmapLink.set(null);
    if (this.connectPanel()) {
      this.dismissConnectPanel();
      return;
    }
    const startWorld = this.worldPointFromPointer(event);
    if (!startWorld) return;
    const startX = event.clientX;
    const startY = event.clientY;
    let marqueeActive = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!marqueeActive && Math.hypot(dx, dy) < 4) return;
      marqueeActive = true;
      const currentWorld = this.worldPointFromPointer(ev);
      if (!currentWorld) return;
      this.mapMarquee.set(normalizeWorldRect(startWorld.x, startWorld.y, currentWorld.x, currentWorld.y));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (marqueeActive) {
        const box = this.mapMarquee();
        if (box) {
          this.mapGroupSelection.set(mindmapNodesInWorldRect(this.map().nodes, box));
        }
        this.mapMarquee.set(null);
      } else {
        this.clearMapGroupSelection();
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  mindmapNodeZIndex(node: MindmapNode): number {
    const idx = this.map().nodes.findIndex((item) => item.id === node.id);
    return (idx >= 0 ? idx : 0) + 2;
  }

  onNodePointerDown(node: MindmapNode, event: PointerEvent): void {
    if (this.editingNodeId() === node.id) return;
    if ((event.target as HTMLElement).closest('.map-connect-btn, .map-connection-head, .map-connect-panel, .map-orchestration-play, .map-orchestration-stop, .map-orchestration-pause')) return;
    event.stopPropagation();
    const group = this.mapGroupSelection();
    const inGroup = group.includes(node.id);
    if (group.length > 0 && !inGroup) {
      this.clearMapGroupSelection();
    }
    const dragIds = inGroup && group.length > 0 ? [...group] : [node.id];
    const origins = new Map<string, { x: number; y: number }>();
    for (const id of dragIds) {
      const layoutNode = this.map().nodes.find((item) => item.id === id);
      if (layoutNode) origins.set(id, { x: layoutNode.x, y: layoutNode.y });
    }
    const startX = event.clientX;
    const startY = event.clientY;
    let dragged = false;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / this.zoom();
      const dy = (ev.clientY - startY) / this.zoom();
      if (!dragged && Math.hypot(dx, dy) < 4) return;
      dragged = true;
      this.mapDraggingNodeId.set(node.id);
      this.connectHover.set(null);
      this.dragPins.update((pins) => {
        const next = { ...pins };
        for (const [id, origin] of origins) {
          next[id] = { x: origin.x + dx, y: origin.y + dy };
        }
        return next;
      });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      this.mapDraggingNodeId.set(null);
      const pins = this.dragPins();
      if (dragged) {
        void (async () => {
          for (const id of dragIds) {
            const pin = pins[id];
            if (!pin) continue;
            this.store.commitMindmapPosition(id, pin.x, pin.y);
            await this.store.placeNode(id, pin.x, pin.y);
          }
        })();
      } else {
        this.selectMapNode(node);
      }
      this.dragPins.update((pins) => {
        const next = { ...pins };
        for (const id of dragIds) delete next[id];
        return next;
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  selectMapNode(node: MindmapNode): void {
    if (this.isSameMapSelection(node)) return;
    void this.guardUnsavedChanges(async () => {
      if (node.kind === 'project') await this.store.openProjectChat();
      else await this.store.openTask(node.id);
    });
  }

  private isSameMapSelection(node: MindmapNode): boolean {
    const selection = this.store.selection();
    if (node.kind === 'project') return selection.kind === 'project';
    return (selection.kind === 'task' || selection.kind === 'subproject' || selection.kind === 'code' || selection.kind === 'research')
      && selection.taskId === node.id;
  }

  agentLogoFor(type: AgentType): string {
    return agentLogoPublicPath(type);
  }

  agentCredentialFieldLabel(): string {
    return agentCredentialFieldLabel(this.agentType);
  }

  agentUsesServiceAccountJson(): boolean {
    return agentUsesServiceAccountJson(this.agentType);
  }

  agentTypesForSelection(): AgentType[] {
    const selection = this.store.selection();
    const role: AgentKind = selection.kind === 'agent-create'
      ? selection.role
      : (this.store.selectedAgent()?.kind ?? 'research');
    return agentTypesForKind(role);
  }

  visibleAgentOptionRows() {
    return agentOptionRows(this.agentType).filter((row) => isAgentOptionVisible(row, this.agentOptions));
  }

  agentSelectChoices(row: AgentOptionDefinition): string[] {
    return selectChoicesForOption(this.agentType, row.key, row.choices, this.agentDynamicModelChoices);
  }

  agentLocalLlmBrowserNotice(): string | null {
    return this.agentConnections.browserLimitationMessage(this.agentType);
  }

  agentEditorHeaderName(): string {
    return this.agentName.trim() || 'Untitled agent';
  }

  agentShowSaveButton(): boolean {
    const selection = this.store.selection();
    if (selection.kind === 'agent-create') return true;
    if (selection.kind === 'agent') return isAgentDraftId(selection.agentId);
    return false;
  }

  agentShowDeleteButton(): boolean {
    const selection = this.store.selection();
    return selection.kind === 'agent' && !isAgentDraftId(selection.agentId);
  }

  agentStatsPreview(): ProjectAgent | null {
    const selection = this.store.selection();
    if (selection.kind === 'agent') {
      const saved = this.store.selectedAgent();
      if (!saved) return null;
      return {
        ...saved,
        type: this.agentType,
        admin_api_key: this.agentAdminApiKeyEdited
          ? this.agentAdminApiKey.trim() || undefined
          : saved.admin_api_key,
      };
    }
    if (selection.kind === 'agent-create') {
      const now = new Date().toISOString();
      return {
        agent_id: 'preview',
        kind: selection.role,
        type: this.agentType,
        name: this.agentName,
        url: this.agentUrl,
        admin_api_key: this.agentAdminApiKey.trim() || undefined,
        created_at: now,
        updated_at: now,
      };
    }
    return null;
  }

  agentApiKeyInputValue(): string {
    const agent = this.store.selectedAgent();
    if (!this.agentApiKeyEdited && !this.agentApiKeyFocused && agent?.api_key && !isAgentDraftId(agent.agent_id)) {
      return '********';
    }
    return this.agentApiKey;
  }

  onAgentApiKeyFocus(): void {
    this.agentApiKeyFocused = true;
    if (!this.agentApiKeyEdited && this.agentApiKey === '' && this.store.selectedAgent()?.api_key) {
      this.agentApiKey = '';
    }
  }

  onAgentApiKeyInput(value: string): void {
    this.agentApiKeyEdited = true;
    this.agentApiKey = value;
  }

  onAgentApiKeyBlur(): void {
    this.agentApiKeyFocused = false;
    void this.refreshDynamicModelChoices();
    this.onEditorFieldBlur();
  }

  onAgentTypeChange(type: AgentType): void {
    const changed = applyAgentTypeChange({
      previousType: this.agentType,
      nextType: type,
      name: this.agentName,
      url: this.agentUrl,
      options: this.agentOptions,
      nameTouched: this.agentNameTouched,
      urlTouched: this.agentUrlTouched,
    });
    this.agentType = changed.type;
    this.agentName = changed.name;
    this.agentUrl = changed.url;
    this.agentOptions = changed.options;
    this.agentDynamicModelChoices = [];
    void this.refreshDynamicModelChoices();
  }

  onAgentNameInput(value: string): void {
    this.agentNameTouched = true;
    this.agentName = value;
  }

  onAgentUrlInput(value: string): void {
    this.agentUrlTouched = true;
    this.agentUrl = value;
  }

  setAgentOption(key: string, value: AgentOptionValue): void {
    this.agentOptions = { ...this.agentOptions, [key]: value };
  }

  isToolboxAgentSelected(agentId: string): boolean {
    const selection = this.store.selection();
    return selection.kind === 'agent' && selection.agentId === agentId;
  }

  openAgent(agentId: string): void {
    void this.guardUnsavedChanges(async () => {
      this.store.selectAgent(agentId);
    });
  }

  openAgentCreate(role: 'research' | 'code'): void {
    void this.guardUnsavedChanges(async () => {
      this.store.selectAgentCreate(role);
    });
  }

  cancelAgentCreate(): void {
    void this.guardUnsavedChanges(async () => {
      await this.closeAgentCreateFlow();
    });
  }

  private async closeAgentCreateFlow(): Promise<void> {
    const selection = this.store.selection();
    if (selection.kind === 'agent-create') {
      this.boundAgentFormId = '';
      this.store.selection.set({ kind: 'project' });
      return;
    }
    if (selection.kind === 'agent' && isAgentDraftId(selection.agentId)) {
      await this.store.deleteAgent(selection.agentId);
    }
  }

  saveAgentExplicit(): void {
    void this.persistEditorChanges();
  }

  deleteSelectedAgent(): void {
    const selection = this.store.selection();
    if (selection.kind !== 'agent' || isAgentDraftId(selection.agentId)) return;
    const agent = this.store.selectedAgent();
    if (!agent || !confirm(`Delete agent "${agent.name}"?`)) return;
    void this.store.deleteAgent(agent.agent_id);
  }

  testAgentConnection(): void {
    void this.runAgentConnectionTest();
  }

  private agentApiKeyForModelFetch(): string {
    const saved = this.store.selectedAgent();
    return this.agentApiKeyEdited
      ? this.agentApiKey.trim()
      : (saved?.api_key ?? this.agentApiKey).trim();
  }

  private async refreshDynamicModelChoices(): Promise<void> {
    if (!agentModelOptionDefinition(this.agentType)?.dynamic) return;
    const apiKey = this.agentApiKeyForModelFetch();
    if (!apiKey && this.agentType !== 'LocalLLM') return;
    const models = await this.agentConnections.listModels({
      type: this.agentType,
      url: this.agentUrl.trim() || getAgentTypeDefinition(this.agentType).defaultUrl,
      apiKey,
    });
    if (!models.length) return;
    this.agentDynamicModelChoices = models;
    this.agentOptions = applyDynamicModelsToOptions(this.agentType, this.agentOptions, models);
  }

  private async runAgentConnectionTest(): Promise<void> {
    const saved = this.store.selectedAgent();
    const apiKey = this.agentApiKeyEdited
      ? this.agentApiKey.trim()
      : (saved?.api_key ?? this.agentApiKey).trim();
    const result = await this.agentConnections.testConnection({
      type: this.agentType,
      url: this.agentUrl.trim() || getAgentTypeDefinition(this.agentType).defaultUrl,
      apiKey,
    });
    if (this.agentTestFadeTimer) clearTimeout(this.agentTestFadeTimer);
    this.agentTestMessage.set(result.message);
    if (result.ok) {
      this.agentTestSuccess.set(true);
      if (result.models?.length) {
        this.agentDynamicModelChoices = result.models;
        this.agentOptions = applyDynamicModelsToOptions(this.agentType, this.agentOptions, result.models);
      }
      this.agentTestFadeTimer = setTimeout(() => {
        this.agentTestMessage.set(null);
        this.agentTestSuccess.set(false);
      }, 5000);
    } else {
      this.agentTestSuccess.set(false);
    }
    if (saved && !isAgentDraftId(saved.agent_id)) {
      await this.store.persistAgentTestResult(saved.agent_id, {
        last_test_at: new Date().toISOString(),
        last_test_status: result.ok ? 'success' : 'error',
        last_test_message: result.message,
      });
    }
  }

  private resetAgentFormForRole(role: AgentKind): void {
    const type: AgentType = role === 'code' ? 'Cursor Agent' : 'OpenAI';
    const definition = getAgentTypeDefinition(type);
    this.agentType = type;
    this.agentName = definition.defaultName;
    this.agentUrl = definition.defaultUrl;
    this.agentApiKey = '';
    this.agentAdminApiKey = '';
    this.agentOptions = defaultOptionValues(type);
    this.agentDynamicModelChoices = [];
    this.agentNameTouched = false;
    this.agentUrlTouched = false;
    this.agentApiKeyEdited = false;
    this.agentApiKeyFocused = false;
    this.agentAdminApiKeyEdited = false;
    this.agentAdminApiKeyFocused = false;
    this.agentTestMessage.set(null);
    this.agentTestSuccess.set(false);
  }

  private bindAgentForm(agent: ProjectAgent): void {
    this.boundAgentFormId = agent.agent_id;
    this.agentType = agent.type;
    this.agentName = agent.name;
    this.agentUrl = agent.url;
    this.agentApiKey = '';
    this.agentAdminApiKey = '';
    this.agentOptions = mergeAgentOptions(agent.type, agent.options);
    this.agentDynamicModelChoices = [];
    this.agentNameTouched = true;
    this.agentUrlTouched = true;
    this.agentApiKeyEdited = false;
    this.agentApiKeyFocused = false;
    this.agentAdminApiKeyEdited = false;
    this.agentAdminApiKeyFocused = false;
    this.agentTestMessage.set(agent.last_test_status === 'error' ? (agent.last_test_message ?? null) : null);
    this.agentTestSuccess.set(false);
    void this.refreshDynamicModelChoices();
  }

  agentAdminApiKeyInputValue(): string {
    const agent = this.store.selectedAgent();
    if (!this.agentAdminApiKeyEdited && !this.agentAdminApiKeyFocused && agent?.admin_api_key && !isAgentDraftId(agent.agent_id)) {
      return '********';
    }
    return this.agentAdminApiKey;
  }

  onAgentAdminApiKeyFocus(): void {
    this.agentAdminApiKeyFocused = true;
    if (!this.agentAdminApiKeyEdited && this.agentAdminApiKey === '' && this.store.selectedAgent()?.admin_api_key) {
      this.agentAdminApiKey = '';
    }
  }

  onAgentAdminApiKeyInput(value: string): void {
    this.agentAdminApiKeyEdited = true;
    this.agentAdminApiKey = value;
  }

  onAgentAdminApiKeyBlur(): void {
    this.agentAdminApiKeyFocused = false;
    this.onEditorFieldBlur();
  }

  connectButtonPoint(nodeId: string, direction: CardinalDirection): { x: number; y: number } {
    const node = this.map().nodes.find((item) => item.id === nodeId);
    if (!node) return { x: 0, y: 0 };
    return cardinalAnchor(node, direction);
  }

  visibleConnectDirection(nodeId: string): CardinalDirection | null {
    if (this.connectionSession()) return null;
    const panel = this.connectPanel();
    if (panel?.sourceId === nodeId) return panel.direction;
    const hover = this.connectHover();
    if (hover?.nodeId === nodeId) return hover.direction;
    return null;
  }

  isConnectionDropTarget(nodeId: string): boolean {
    return this.connectionDropTarget()?.nodeId === nodeId || this.mindmapLinkDropTargetId() === nodeId;
  }

  connectionDropDirection(nodeId: string): CardinalDirection | null {
    const drop = this.connectionDropTarget();
    return drop?.nodeId === nodeId ? drop.direction : null;
  }

  onMapPointerMove(event: PointerEvent): void {
    if (this.connectionSession() || this.mindmapLinkDragActive || this.connectPanel() || this.convertPanel() || this.editingNodeId() || this.mapDraggingNodeId()) return;
    const target = event.target as HTMLElement;
    if (target.closest('.map-connect-panel, .map-panel-option, .map-connect-btn, .map-connection-head')) return;
    cancelAnimationFrame(this.mapHoverFrame);
    this.mapHoverFrame = requestAnimationFrame(() => {
      const stage = this.mapStage()?.nativeElement;
      if (!stage) return;
      const world = pointerToWorld(
        event.clientX,
        event.clientY,
        stage.getBoundingClientRect(),
        stage.scrollLeft,
        stage.scrollTop,
        this.zoom(),
      );
      const outsidePx = 10 / this.zoom();
      let match: { nodeId: string; direction: CardinalDirection } | null = null;
      for (const node of [...this.map().nodes].reverse()) {
        if (node.kind !== 'task' && node.id !== 'project') continue;
        const direction = pickConnectHoverSide(node, world.x, world.y, outsidePx);
        if (direction) {
          match = { nodeId: node.id, direction };
          break;
        }
      }
      this.connectHover.set(match);
      const threshold = 28 / this.zoom();
      const selection = this.store.selection();
      const selected = this.map().nodes.find((item) => {
        if (selection.kind === 'project') return item.id === 'project';
        if ('taskId' in selection) return item.id === selection.taskId;
        return false;
      });
      if (selected?.shape === 'research') {
        this.hoveredConvert.set(pickNorthWestCorner(selected, world.x, world.y, threshold) ? selected.id : null);
      } else {
        this.hoveredConvert.set(null);
      }
    });
  }

  onConnectPointerDown(node: MindmapNode, direction: CardinalDirection, event: PointerEvent): void {
    event.stopPropagation();
    event.preventDefault();
    if (event.button !== 0) return;
    this.dismissConnectPanel();
    this.connectHover.set(null);
    const downAt = Date.now();
    const downX = event.clientX;
    const downY = event.clientY;
    let addTaskOpened = false;
    const holdTimer = setTimeout(() => {
      addTaskOpened = true;
      const context = {
        sourceId: node.id,
        sourceKind: node.kind,
        direction,
      };
      this.connectMenuContext = context;
      this.connectPanel.set(context);
    }, this.addTaskHoldMs);
    const onUp = (upEvent: PointerEvent): void => {
      clearTimeout(holdTimer);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (addTaskOpened) return;
      const elapsed = Date.now() - downAt;
      const moved = Math.hypot(upEvent.clientX - downX, upEvent.clientY - downY) > 6;
      if (elapsed > this.connectClickMaxMs || moved) return;
      this.beginConnectionSession(node, direction);
    };
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  private beginConnectionSession(node: MindmapNode, direction: CardinalDirection): void {
    const head = offsetFromCardinal(node, direction, CONNECT_ARROW_LENGTH_PX);
    this.connectionSession.set({
      fromNodeId: node.id,
      fromKind: node.kind,
      direction,
      headX: head.x,
      headY: head.y,
      draggingHead: false,
    });
    this.connectionDropTarget.set(null);
    this.connectHover.set(null);
  }

  onConnectionHeadPointerDown(event: PointerEvent): void {
    const session = this.connectionSession();
    if (!session || session.draggingHead) return;
    event.stopPropagation();
    event.preventDefault();
    if (event.button !== 0) return;
    this.connectionSession.update((current) => current ? { ...current, draggingHead: true } : null);
    this.connectionDropTarget.set(null);

    const fromNodeId = session.fromNodeId;
    const onMove = (moveEvent: PointerEvent): void => {
      const stage = this.mapStage()?.nativeElement;
      if (!stage) return;
      const world = pointerToWorld(
        moveEvent.clientX,
        moveEvent.clientY,
        stage.getBoundingClientRect(),
        stage.scrollLeft,
        stage.scrollTop,
        this.zoom(),
      );
      this.connectionSession.update((current) => current
        ? { ...current, headX: world.x, headY: world.y, draggingHead: true }
        : null);
      const outsidePx = 10 / this.zoom();
      let target: { nodeId: string; direction: CardinalDirection } | null = null;
      for (const candidate of [...this.map().nodes].reverse()) {
        if (candidate.id === fromNodeId || candidate.id === 'project') continue;
        const side = pickConnectHoverSide(candidate, world.x, world.y, outsidePx);
        if (side) {
          target = { nodeId: candidate.id, direction: side };
          break;
        }
      }
      this.connectionDropTarget.set(target);
    };

    const finish = (): void => {
      const drop = this.connectionDropTarget();
      const current = this.connectionSession();
      this.connectionSession.set(null);
      this.connectionDropTarget.set(null);
      this.clearConnectionDragListeners();
      if (!drop || !current || drop.nodeId === current.fromNodeId) return;
      if (current.fromKind !== 'task') return;
      void this.linkParentChild(current.fromNodeId, drop.nodeId);
    };

    const onUp = (): void => finish();
    const onCancel = (): void => finish();

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    this.connectionPointerCleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
    onMove(event);
  }

  cancelConnectionSession(): void {
    this.connectionSession.set(null);
    this.connectionDropTarget.set(null);
    this.clearConnectionDragListeners();
  }

  private clearConnectionDragListeners(): void {
    this.connectionPointerCleanup?.();
    this.connectionPointerCleanup = undefined;
  }

  private async linkParentChild(parentId: string, childId: string): Promise<void> {
    await this.pushTaskGraphEdge(parentId, parentId, childId, 'tree');
  }

  onConvertPointerDown(node: MindmapNode, event: PointerEvent): void {
    event.stopPropagation();
    event.preventDefault();
    this.clearConvertHoldTimer();
    this.convertHoldTimer = setTimeout(() => {
      this.convertPanel.set({ taskId: node.id });
    }, this.convertHoldMs);
    const onUp = (): void => {
      this.clearConvertHoldTimer();
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  convertHandlePoint(nodeId: string): { x: number; y: number } {
    const node = this.map().nodes.find((item) => item.id === nodeId);
    if (!node) return { x: 0, y: 0 };
    return { x: node.x - node.width / 2, y: node.y - node.height / 2 };
  }

  showConvertHandle(node: MindmapNode): boolean {
    if (node.shape !== 'research') return false;
    if (this.convertPanel()?.taskId === node.id) return true;
    return this.hoveredConvert() === node.id;
  }

  async confirmConvertTask(to: 'code' | 'subproject', event: Event): Promise<void> {
    event.stopPropagation();
    const panel = this.convertPanel();
    if (!panel) return;
    this.convertPanel.set(null);
    await this.guardUnsavedChanges(async () => {
      await this.store.convertTask(panel.taskId, to);
    });
  }

  onMapDismissPointerDown(event: PointerEvent): void {
    const target = event.target as HTMLElement;
    if (target.closest('.map-connect-panel, .map-panel-option, .map-convert-panel, .map-connect-btn, .map-connection-head, .map-convert-handle, .map-orchestration-play, .map-orchestration-stop, .map-orchestration-pause, .map-link-handle, .map-link-hit')) return;
    this.dismissConnectPanel();
    this.cancelConnectionSession();
    this.convertPanel.set(null);
  }

  dismissConnectPanel(): void {
    this.clearEdgeHoldTimer();
    this.connectPanel.set(null);
    this.connectMenuContext = null;
  }

  onConnectMenuPick(taskKind: MindmapConnectTaskKind, event: PointerEvent): void {
    event.stopPropagation();
    event.preventDefault();
    void this.confirmAddConnectedTask(taskKind);
  }

  async confirmAddConnectedTask(taskKind: MindmapConnectTaskKind): Promise<void> {
    const panel = this.connectPanel() ?? this.connectMenuContext;
    if (!panel) return;
    this.dismissConnectPanel();
    const taskId = await this.store.addConnectedTask({
      sourceId: panel.sourceId,
      sourceKind: panel.sourceKind,
      direction: panel.direction,
      taskKind,
    });
    if (taskId) {
      this.startInlineEdit(taskId, mindmapConnectDefaultTitle(taskKind));
    }
  }

  onNodeDblClick(node: MindmapNode, event: MouseEvent): void {
    event.stopPropagation();
    event.preventDefault();
    this.startInlineEdit(node.id, node.label);
  }

  startInlineEdit(nodeId: string, label: string): void {
    this.dismissConnectPanel();
    this.cancelConnectionSession();
    this.connectHover.set(null);
    this.editingNodeId.set(nodeId);
    this.editDraft.set(label);
  }

  onTaskFieldFocus(): void {
    this.cancelInlineEdit();
  }

  commitInlineEdit(): void {
    const nodeId = this.editingNodeId();
    if (!nodeId) return;
    const draft = this.editDraft().trim();
    const node = this.map().nodes.find((item) => item.id === nodeId);
    const fallback = node?.label ?? '';
    const next = draft || fallback;
    this.editingNodeId.set(null);
    if (nodeId === 'project') this.title = next;
    else if (this.store.selectedTask()?.task_id === nodeId) this.taskTitle = next;
    void this.store.saveMapNodeTitle(nodeId, next);
  }

  cancelInlineEdit(): void {
    this.editingNodeId.set(null);
  }

  onEditKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.commitInlineEdit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelInlineEdit();
    }
  }

  private clearEdgeHoldTimer(): void {
    if (this.edgeHoldTimer) clearTimeout(this.edgeHoldTimer);
    this.edgeHoldTimer = undefined;
  }

  private clearConvertHoldTimer(): void {
    if (this.convertHoldTimer) clearTimeout(this.convertHoldTimer);
    this.convertHoldTimer = undefined;
  }

  async onProjectChange(event: Event): Promise<void> {
    const projectId = (event.target as HTMLSelectElement).value;
    if (!projectId || projectId === this.store.projectId()) return;
    await this.guardUnsavedChanges(async () => {
      await this.activateProjectTab(projectId);
    });
  }

  async onStatusChange(taskId: string, event: Event): Promise<void> {
    const status = (event.target as HTMLSelectElement).value as TaskStatus;
    await this.store.transition(taskId, status, true);
  }

  onStatusModelChange(taskId: string, status: TaskStatus): void {
    const current = this.store.selectedTask();
    if (current?.task_id === taskId && current.status === status) return;
    void this.store.transition(taskId, status, true);
  }

  async createProject(): Promise<void> {
    await this.store.createProject({
      initial_prompt: this.initialPrompt,
      repo_url: this.repoUrl.trim() || undefined,
      starting_ref: this.startingRef.trim() || undefined,
    });
    if (!this.store.error()) {
      this.initialPrompt = '';
    }
  }

  async sendChat(): Promise<void> {
    const selection = this.store.selection();
    const task = selection.kind === 'task' || selection.kind === 'subproject'
      ? this.store.selectedTask()
      : null;
    const message = task && !this.taskAgentStarted(task)
      ? this.taskPendingStartMessage(task)
      : this.chatDraft.trim();
    if (!message) return;
    if (task && !this.taskAgentStarted(task) && !taskIsDiscoveryRoot(task)) {
      this.store.chatActionPending.set('execute');
      try {
        this.taskInitialPrompt = message;
        this.chatDraft = '';
        await this.saveTask();
        if (!this.store.error()) await this.store.executeTask();
      } finally {
        this.store.chatActionPending.set(null);
      }
      return;
    }
    this.store.chatActionPending.set('send');
    try {
      if (selection.kind === 'task' || selection.kind === 'subproject') await this.store.sendTaskMessage(message);
      else await this.store.sendProjectMessage(message);
      if (!this.store.error()) this.chatDraft = '';
    } finally {
      this.store.chatActionPending.set(null);
    }
  }

  async saveTask(): Promise<void> {
    const task = this.store.selectedTask();
    if (!task) return;
    await this.store.saveTask(buildTaskEditorSavePatch(task, {
      title: this.taskTitle,
      initial_prompt: this.taskInitialPrompt,
      editor_kind: this.taskEditorKind,
      dependencies: this.dependencies,
      sibling_dependencies: this.siblingDependencies,
      research_agent_id: this.taskResearchAgentId,
      code_agent_id: this.taskCodeAgentId,
      repo_path: this.taskRepoPath,
      brief: this.taskBriefForm,
      execute_config: this.taskExecuteConfigPatch(),
      cursor_chat_link: this.taskCursorChatLink,
    }));
    if (!this.store.error()) {
      this.outputType = fieldsFromTaskEditorKind(this.taskEditorKind).output_type;
    }
  }

  regenerateTaskBrief(): void {
    const project = this.store.project();
    const task = this.store.selectedTask();
    this.taskBriefForm = applyTaskBriefDefaults({
      title: this.taskTitle,
      initialPrompt: this.taskInitialPrompt,
      dar: task ? taskDar(task) : '',
      outputType: this.outputType,
      nodeKind: task?.node_kind,
      projectDar: project?.dar,
      repoUrl: project?.repo_url,
      lifecyclePhase: task?.lifecycle_phase,
    }, {
      lifecyclePhase: task?.lifecycle_phase,
      nodeKind: task?.node_kind,
    });
    void this.onEditorFieldAutoSave();
  }

  setProjectViewMode(mode: 'mindmap' | 'kanban'): void {
    this.projectViewMode.set(mode);
  }

  setKanbanScope(scopeId: KanbanScopeId): void {
    this.kanbanScopeId.set(scopeId);
  }

  openKanbanTask(taskId: string): void {
    void this.store.openTask(taskId);
  }

  private taskGraphEdgesForEditor(): TaskGraphEdge[] {
    return this.store.taskGraphEdges();
  }

  incomingGraphEdges(taskId: string): TaskGraphEdge[] {
    return incomingEdges(taskId, this.taskGraphEdgesForEditor());
  }

  outgoingGraphEdges(taskId: string): TaskGraphEdge[] {
    return outgoingEdges(taskId, this.taskGraphEdgesForEditor());
  }

  childGraphEdges(taskId: string): TaskGraphEdge[] {
    return this.outgoingGraphEdges(taskId).filter((edge) => edge.kind === 'tree');
  }

  parentGraphEdges(taskId: string): TaskGraphEdge[] {
    return this.incomingGraphEdges(taskId).filter((edge) => edge.kind === 'tree');
  }

  orderingGraphEdges(taskId: string): TaskGraphEdge[] {
    return this.incomingGraphEdges(taskId).filter((edge) => edge.kind === 'ordering');
  }

  flowGraphEdges(taskId: string): TaskGraphEdge[] {
    const kinds = new Set<TaskEdgeKind>(['fork', 'join', 'cycle']);
    return [
      ...this.incomingGraphEdges(taskId),
      ...this.outgoingGraphEdges(taskId),
    ].filter((edge) => kinds.has(edge.kind));
  }

  setTaskPageTab(tab: 'chat' | 'details' | 'graph'): void {
    this.taskPageTab.set(tab);
    if (tab === 'graph') {
      const task = this.store.selectedTask();
      if (task) {
        this.graphHierarchyParentId = this.primaryTreeParentDraft(task.task_id);
        this.logGraphUi('task_graph_tab_opened', {
          draft_parent_id: this.graphHierarchyParentId,
          parent_edges: this.parentGraphEdges(task.task_id).map((edge) => edge.edge_id),
          child_edges: this.childGraphEdges(task.task_id).map((edge) => edge.edge_id),
        }, task.task_id);
      } else {
        logGraphTabTrace('ui', 'task_graph_tab_opened:no_selected_task');
      }
    }
  }

  primaryTreeParentDraft(taskId: string): string {
    const graphParents = this.parentGraphEdges(taskId);
    if (graphParents.length > 0) return graphParents[0]!.from_task_id;
    return pickPrimaryParentId(taskId, this.store.tasks()) ?? '';
  }

  hasRedundantProjectRootLink(taskId: string): boolean {
    return this.isProjectRootTask(taskId) && this.parentGraphEdges(taskId).length > 0;
  }

  private async pushTaskGraphEdge(
    taskId: string,
    from: string,
    to: string,
    kind: TaskEdgeKind,
    breakCondition?: string,
  ): Promise<void> {
    this.logGraphUi('push_edge:start', { task_id: taskId, from, to, kind, breakCondition }, taskId);
    if (!from || !to || from === to) {
      logGraphTabTrace('ui', 'push_edge:skipped', { reason: 'invalid_from_to', from, to, task_id: taskId, kind });
      return;
    }
    const project = this.store.project();
    if (!project) {
      logGraphTabTrace('ui', 'push_edge:skipped', { reason: 'no_project', task_id: taskId, kind });
      return;
    }
    const tasks = this.store.tasks();
    const baseline = taskGraphEdgesBeforeMutation(project, tasks);
    const edges = [...baseline];
    if (kind === 'cycle' && !breakCondition?.trim()) {
      this.store.error.set('Cycle edges require a break condition.');
      logGraphTabTrace('ui', 'push_edge:validation_failed', { reason: 'missing_break_condition', task_id: taskId });
      return;
    }
    const key = edgeKey(from, to, kind);
    if (edges.some((edge) => edge.edge_id === key)) {
      logGraphTabTrace('ui', 'push_edge:skipped', { reason: 'edge_already_exists', edge_id: key, task_id: taskId });
      return;
    }
    edges.push({
      edge_id: key,
      from_task_id: from,
      to_task_id: to,
      kind,
      break_condition: breakCondition?.trim() || undefined,
    });
    this.logGraphUi('push_edge:proposed', {
      edge_id: key,
      baseline: summarizeTaskGraphEdges(baseline),
      proposed: summarizeTaskGraphEdges(edges),
    }, taskId);
    const saved = await this.persistTaskGraphEdges(edges);
    this.logGraphUi(saved ? 'push_edge:done' : 'push_edge:failed', { edge_id: key, saved }, taskId);
  }

  async addHierarchyChildLink(taskId: string): Promise<void> {
    const childId = this.graphHierarchyChildId.trim();
    this.logGraphUi('add_child_link:click', { child_id: childId }, taskId);
    if (!childId) {
      this.store.error.set('Select a child task first.');
      logGraphTabTrace('ui', 'add_child_link:missing_child', { task_id: taskId });
      return;
    }
    const before = this.graphHierarchyChildId;
    await this.pushTaskGraphEdge(taskId, taskId, childId, 'tree');
    if (!this.store.error()) {
      this.graphHierarchyChildId = '';
    } else {
      this.graphHierarchyChildId = before;
    }
  }

  async addOrderingPrerequisite(taskId: string): Promise<void> {
    const fromId = this.graphOrderFromId.trim();
    this.logGraphUi('add_ordering_link:click', { from_id: fromId }, taskId);
    await this.pushTaskGraphEdge(taskId, fromId, taskId, 'ordering');
    this.graphOrderFromId = '';
  }

  async addFlowGraphLink(taskId: string): Promise<void> {
    const fromId = this.graphFlowFromId.trim();
    this.logGraphUi('add_flow_link:click', {
      from_id: fromId,
      kind: this.graphFlowKind,
      break_condition: this.graphFlowBreakCondition,
    }, taskId);
    await this.pushTaskGraphEdge(
      taskId,
      fromId,
      taskId,
      this.graphFlowKind,
      this.graphFlowBreakCondition,
    );
    this.graphFlowFromId = '';
    this.graphFlowBreakCondition = '';
  }

  resolveTaskTitle(taskId: string): string {
    const hit = this.store.tasks().find((item) => item.task_id === taskId);
    if (hit) return hit.title;
    return `(missing task ${taskId.slice(0, 8)}…)`;
  }

  applyGraphRecoveryAlternative(alt: TaskGraphEdge): void {
    this.graphRecoveryDraftKind = alt.kind;
    this.graphRecoveryBreakCondition = alt.break_condition ?? 'human:REVIEW';
  }

  async confirmGraphRecoveryEdge(): Promise<void> {
    const pending = this.graphRecoverySession()?.pending;
    if (!pending || pending.kind !== 'edge') return;
    const kind = this.graphRecoveryDraftKind;
    const edge: TaskGraphEdge = {
      edge_id: edgeKey(pending.edge.from_task_id, pending.edge.to_task_id, kind),
      from_task_id: pending.edge.from_task_id,
      to_task_id: pending.edge.to_task_id,
      kind,
      ...(kind === 'cycle'
        ? { break_condition: this.graphRecoveryBreakCondition.trim() || 'human:REVIEW' }
        : {}),
    };
    await this.store.resolveGraphRecovery({ action: 'apply', edge });
  }

  async attachGraphRecoveryOrphan(): Promise<void> {
    const pending = this.graphRecoverySession()?.pending;
    if (!pending || (pending.kind !== 'orphan' && pending.kind !== 'orphan_review')) return;
    await this.store.resolveGraphRecovery({
      action: 'attach',
      task_id: pending.task_id,
      parent_task_id: this.graphRecoveryParentDraft,
    });
  }

  discardGraphRecoveryOrphan(): void {
    const pending = this.graphRecoverySession()?.pending;
    if (!pending || pending.kind !== 'orphan_review') return;
    void this.store.resolveGraphRecovery({
      action: 'discard',
      task_id: pending.task_id,
    });
  }

  skipGraphRecoveryEdge(): void {
    void this.store.resolveGraphRecovery({ action: 'skip' });
  }

  forceGraphRecovery(): void {
    this.graphRecoveryStartModalOpen.set(true);
  }

  closeGraphRecoveryStartModal(): void {
    this.graphRecoveryStartModalOpen.set(false);
  }

  startGraphRecoveryFrom(source: GraphRecoveryStorageSource): void {
    this.graphRecoveryStartModalOpen.set(false);
    void this.store.forceStartGraphRecovery(source);
  }

  async removeTaskGraphEdge(edgeId: string): Promise<void> {
    const project = this.store.project();
    const task = this.store.selectedTask();
    this.logGraphUi('remove_edge:click', { edge_id: edgeId }, task?.task_id);
    if (!project) {
      logGraphTabTrace('ui', 'remove_edge:skipped', { reason: 'no_project', edge_id: edgeId });
      return;
    }
    const tasks = this.store.tasks();
    const taskIds = new Set(tasks.map((row) => row.task_id));
    const baseline = taskGraphEdgesBeforeMutation(project, tasks);
    const edges = baseline.filter(
      (edge) => edge.edge_id !== edgeId && taskIds.has(edge.from_task_id) && taskIds.has(edge.to_task_id),
    );
    this.logGraphUi('remove_edge:proposed', {
      edge_id: edgeId,
      baseline: summarizeTaskGraphEdges(baseline),
      proposed: summarizeTaskGraphEdges(edges),
    }, task?.task_id);
    await this.persistTaskGraphEdges(edges);
  }

  isProjectRootTask(taskId: string): boolean {
    return rootTaskIds(this.store.tasks()).includes(taskId);
  }

  projectRootTasks(): ProjectTask[] {
    const roots = new Set(rootTaskIds(this.store.tasks()));
    return this.store.tasks().filter((task) => roots.has(task.task_id));
  }

  private async persistTaskGraphEdges(
    edges: TaskGraphEdge[],
    options?: { allowAccidentalDependencyCycles?: boolean },
  ): Promise<boolean> {
    const tasks = this.store.tasks();
    const focus = this.store.selectedTask()?.task_id;
    const project = this.store.project();
    const validateOptions = {
      ...taskGraphValidationOptionsForProject(project),
      ...options,
      allowAccidentalDependencyCycles:
        Boolean(options?.allowAccidentalDependencyCycles)
        || Boolean(project?.task_graph_allow_accidental_cycles),
    };
    this.logGraphUi('persist:start', {
      proposed: summarizeTaskGraphEdges(edges),
      allowAccidentalDependencyCycles: validateOptions.allowAccidentalDependencyCycles ?? false,
      project_allows_accidental_cycles: Boolean(project?.task_graph_allow_accidental_cycles),
    }, focus);
    try {
      validateTaskGraphEdges(edges, new Set(tasks.map((task) => task.task_id)), validateOptions);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid graph edge.';
      const cycles = accidentalDependencyCycles(edges);
      if (!validateOptions.allowAccidentalDependencyCycles && cycles.length > 0 && message.includes('Accidental dependency cycle')) {
        const cycleLines = accidentalDependencyCycleTitleLines(cycles, tasks);
        this.graphCycleWarning.set({ edges, cycleLines });
        logGraphTabTrace('ui', 'persist:cycle_warning', {
          cycle_lines: cycleLines,
          cycle_count: cycles.length,
          proposed: summarizeTaskGraphEdges(edges),
        });
        return false;
      }
      this.store.error.set(message);
      logGraphTabError('ui', 'persist:validate_failed', error, { proposed: summarizeTaskGraphEdges(edges) });
      return false;
    }
    try {
      await this.store.updateProjectTaskGraph(edges, validateOptions);
    } catch (error) {
      logGraphTabError('ui', 'persist:store_failed', error, { proposed: summarizeTaskGraphEdges(edges) });
      throw error;
    }
    this.graphCycleWarning.set(null);
    this.logGraphUi('persist:done', {
      store_task_graph_edges: summarizeTaskGraphEdges(this.store.project()?.task_graph_edges ?? []),
      ui_task_graph_edges: summarizeTaskGraphEdges(this.store.taskGraphEdges()),
    }, focus);
    return true;
  }

  dismissGraphCycleWarning(): void {
    this.graphCycleWarning.set(null);
    logGraphTabTrace('ui', 'persist:cycle_warning_dismissed');
  }

  confirmGraphCycleWarningOverride(): void {
    const pending = this.graphCycleWarning();
    if (!pending) return;
    this.graphCycleWarning.set(null);
    logGraphTabTrace('ui', 'persist:cycle_warning_confirmed', {
      cycle_lines: pending.cycleLines,
      proposed: summarizeTaskGraphEdges(pending.edges),
    });
    void this.persistTaskGraphEdges(pending.edges, { allowAccidentalDependencyCycles: true });
  }

  async setHierarchyParent(taskId: string): Promise<void> {
    const parentId = this.graphHierarchyParentId.trim();
    this.logGraphUi('set_parent:click', { parent_id: parentId || null }, taskId);
    const project = this.store.project();
    if (!project) {
      logGraphTabTrace('ui', 'set_parent:skipped', { reason: 'no_project', task_id: taskId });
      return;
    }
    const tasks = this.store.tasks();
    const baseline = taskGraphEdgesBeforeMutation(project, tasks);
    if (parentId) {
      if (wouldTreeParentCreateCycle(baseline, parentId, taskId)) {
        this.store.error.set('Cannot set that parent: it would create a cycle in the task tree.');
        logGraphTabTrace('ui', 'set_parent:cycle_blocked', { task_id: taskId, parent_id: parentId });
        return;
      }
    }
    const edges = replaceTaskTreeParent(baseline, taskId, parentId || null);
    this.logGraphUi('set_parent:proposed', {
      baseline: summarizeTaskGraphEdges(baseline),
      proposed: summarizeTaskGraphEdges(edges),
    }, taskId);
    const saved = await this.persistTaskGraphEdges(edges);
    if (saved) {
      this.graphHierarchyParentId = parentId;
      this.logGraphUi('set_parent:done', { parent_id: parentId || null }, taskId);
    }
  }

  async clearRedundantProjectRootLink(taskId: string): Promise<void> {
    this.logGraphUi('clear_project_root:click', {}, taskId);
    const project = this.store.project();
    if (!project) return;
    const tasks = this.store.tasks();
    const parents = this.parentGraphEdges(taskId);
    if (parents.length === 0) {
      logGraphTabTrace('ui', 'clear_project_root:skipped', { reason: 'no_graph_parent', task_id: taskId });
      return;
    }
    let edges = taskGraphEdgesBeforeMutation(project, tasks);
    const primary = parents[0]!;
    const key = edgeKey(primary.from_task_id, taskId, 'tree');
    if (!edges.some((edge) => edge.edge_id === key)) {
      edges = replaceTaskTreeParent(edges, taskId, primary.from_task_id);
    }
    await this.persistTaskGraphEdges(edges);
  }

  async attachSelectedTaskToProjectRoot(): Promise<void> {
    const taskId = this.projectGraphAttachTaskId.trim();
    this.logGraphUi('attach_project_root:click', { task_id: taskId });
    if (!taskId) return;
    await this.attachTaskToProjectRoot(taskId);
    this.projectGraphAttachTaskId = '';
  }

  async attachTaskToProjectRoot(taskId: string): Promise<void> {
    this.logGraphUi('detach_to_project_root:start', {}, taskId);
    const project = this.store.project();
    if (!project) return;
    const tasks = this.store.tasks();
    const baseline = taskGraphEdgesBeforeMutation(project, tasks);
    const edges = baseline.filter(
      (edge) => !(edge.kind === 'tree' && edge.to_task_id === taskId),
    );
    this.logGraphUi('detach_to_project_root:proposed', {
      baseline: summarizeTaskGraphEdges(baseline),
      proposed: summarizeTaskGraphEdges(edges),
    }, taskId);
    await this.persistTaskGraphEdges(edges);
  }

  taskBriefLabel(field: (typeof TASK_BRIEF_FIELDS)[number]): string {
    return field.toUpperCase();
  }

  deleteTask(task: ProjectTask): void {
    if (confirm(`Delete "${task.title}"?`)) {
      void this.store.deleteTasks([task.task_id]);
    }
  }

  private handleMindmapDeleteKey(event: KeyboardEvent): boolean {
    if (event.key !== 'Delete') return false;
    if (this.unsavedPromptOpen() || this.editingNodeId() || this.store.busy()) return false;
    if (this.projectViewMode() !== 'mindmap' || !this.store.project()) return false;
    if (this.isEditableKeyboardTarget(event.target)) return false;

    const groupIds = this.mapGroupSelection().filter((id) => id !== 'project');
    if (groupIds.length >= 2) {
      const tasks = groupIds
        .map((id) => this.store.tasks().find((item) => item.task_id === id))
        .filter((task): task is ProjectTask => Boolean(task));
      if (tasks.length < 2) return false;
      event.preventDefault();
      const listing = tasks.map((task) => `• ${task.title}`).join('\n');
      const ok = confirm(`Delete ${tasks.length} selected tasks?\n\n${listing}`);
      if (ok) {
        this.clearMapGroupSelection();
        void this.store.deleteTasks(tasks.map((task) => task.task_id));
      }
      return true;
    }

    const taskId = groupIds.length === 1
      ? groupIds[0]
      : this.mindmapPanelSelectedTaskId();
    if (!taskId) return false;

    const task = this.store.tasks().find((item) => item.task_id === taskId);
    if (!task) return false;

    event.preventDefault();
    if (confirm(`Delete "${task.title}"?`)) {
      this.clearMapGroupSelection();
      void this.store.deleteTasks([task.task_id]);
    }
    return true;
  }

  private mindmapPanelSelectedTaskId(): string | null {
    const selection = this.store.selection();
    if (selection.kind === 'subproject' || selection.kind === 'task' || selection.kind === 'code' || selection.kind === 'research') {
      return selection.taskId ?? null;
    }
    return null;
  }

  private isEditableKeyboardTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.closest('.map-label-input')) return true;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return target.isContentEditable;
  }
}

function taskCursorChatLinkForTask(task: ProjectTask): string {
  const link = task.cursor_chat_link?.trim();
  if (link) return link;
  const agentId = task.cursor_agent_id?.trim();
  if (agentId) return `https://cursor.com/agents/${agentId}`;
  return '';
}

function clampZoom(value: number): number {
  return clampMindmapZoom(value);
}

