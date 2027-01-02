import { Injectable, inject } from '@angular/core';
import type { AgentRunTextSource } from '../core/agent-run-response';
import type {
  AgentOptionValue,
  AgentType,
  ChatMessage,
  ConversationPage,
  OutputType,
  PendingChange,
  Project,
  ProjectAgent,
  ProjectTask,
  TaskCodeOutput,
  TaskDraft,
  TaskResearchOutput,
  TaskStatus,
} from '../core/models';
import { BrowserCursor } from '../data/cursor-browser';
import { CursorKey } from '../data/cursor-key.service';
import type { ProjectWorkspaceUiState } from '../core/project-ui-state';
import { createBattleplanRepository } from '../data/repository-factory';
import { electronBridge } from '../data/electron-bridge';
import { LocalEngine } from '../data/local-engine';
import {
  type WorkspaceChangeArea,
  type WorkspaceChangeEvent,
  type WorkspaceChangeListener,
  WorkspaceChangeBus,
} from '../core/workspace-change';

@Injectable({ providedIn: 'root' })
export class BattleplanApi {
  private readonly keys = inject(CursorKey);
  private readonly repository = createBattleplanRepository();
  private readonly workspaceBus = new WorkspaceChangeBus();
  private readonly engine = new LocalEngine(
    this.repository,
    new BrowserCursor(() => this.keys.value()),
    undefined,
    undefined,
    () => this.keys.value(),
  );

  constructor() {
    this.engine.attachWorkspaceChangeBus(this.workspaceBus);
    const bridge = electronBridge();
    if (bridge) {
      bridge.on('battleplan:workspace-changed', (payload) => {
        const record = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {};
        const projectId = typeof record['projectId'] === 'string' ? record['projectId'] : '';
        const rawAreas = Array.isArray(record['areas']) ? record['areas'] : ['project', 'tasks'];
        const areas = rawAreas.filter((value): value is WorkspaceChangeArea => (
          value === 'project'
          || value === 'tasks'
          || value === 'orchestration'
          || value === 'ledger'
          || value === 'needs_attention'
          || value === 'messages'
        ));
        if (!projectId) return;
        this.workspaceBus.publish(projectId, areas, new Date().toISOString());
      });
    }
  }

  onWorkspaceChange(listener: WorkspaceChangeListener): () => void {
    return this.workspaceBus.subscribe(listener);
  }

  async syncAgentStatusWatches(tasks: ProjectTask[]): Promise<void> {
    const bridge = electronBridge();
    if (!bridge) return;
    const watches = tasks
      .filter((task) => task.cursor_agent_id && (
        task.status === 'DOING'
        || task.status === 'REVIEW'
        || task.merge_recovery?.phase === 'syncing'
        || task.merge_recovery?.phase === 'merge_retry'
      ))
      .map((task) => ({
        agentId: task.cursor_agent_id as string,
        taskId: task.task_id,
        projectId: task.project_id,
      }));
    await bridge.invoke('agent-monitor:sync-watches', { watches });
  }

  clearAgentRunError(taskId: string): Promise<ProjectTask> {
    return this.engine.clearAgentRunError(taskId);
  }

  listProjects(): Promise<Project[]> {
    return this.engine.listProjects();
  }

  createProject(input: { initial_prompt: string; repo_url?: string; starting_ref?: string }): Promise<Project> {
    return this.engine.createProject(input);
  }

  updateTitle(projectId: string, title: string): Promise<Project> {
    return this.engine.updateProject(projectId, { title });
  }

  updateProject(projectId: string, patch: {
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
    graph_discovery_index?: import('../core/graph-discovery').GraphDiscoveryIndexEntry[];
    discovery_session?: import('../core/graph-discovery').DiscoverySessionState;
    task_templates?: import('../core/n8n-workflow').TaskTemplateDefinition[];
    workflows?: import('../core/n8n-workflow').N8nWorkflowDefinition[];
    template_instance_run?: import('../core/n8n-workflow').TemplateInstanceRunState;
    graph_orchestration?: import('../core/graph-orchestration').GraphOrchestrationRunState | null;
    battleplan_storage_version?: number;
    release_source_ref?: string;
    release_target_ref?: string;
    project_working_branch?: string;
    release_post_merge_prompt?: string;
    prompts?: import('../core/battleplan-prompt-config').BattleplanPromptValues;
    mindmap_theme?: import('../core/mindmap-theme').MindmapThemeId;
    mindmap_placement_version?: number;
    mindmap_placement_pending_revert?: import('../core/models').Project['mindmap_placement_pending_revert'] | null;
    cursor_use_plan_mode?: boolean;
  }): Promise<Project> {
    return this.engine.updateProject(projectId, patch);
  }

  setProjectCursorPlanMode(projectId: string, usePlanMode: boolean): Promise<Project> {
    return this.engine.setProjectCursorPlanMode(projectId, usePlanMode);
  }

  transitionProject(projectId: string, status: TaskStatus, manual: boolean): Promise<Project> {
    return this.engine.transitionProject(projectId, status, manual);
  }

  ensureAgentLibrary(projectId: string): Promise<Project> {
    return this.engine.ensureAgentLibrary(projectId);
  }

  deleteProject(projectId: string): Promise<void> {
    return this.engine.deleteProject(projectId);
  }

  listTasks(projectId: string): Promise<ProjectTask[]> {
    return this.engine.listTasks(projectId);
  }

  createTasks(
    projectId: string,
    tasks: TaskDraft[],
    parentTaskId?: string,
    graphEdges?: import('../core/generate-task-graph').GeneratedTaskEdgeDraft[],
    options?: import('../data/local-engine').CreateTasksOptions,
  ): Promise<ProjectTask[]> {
    return this.engine.createTasks(projectId, tasks, parentTaskId, graphEdges, options);
  }

  createTask(projectId: string, input: {
    depends_on?: string;
    title?: string;
    dar?: string;
    initial_prompt?: string;
    output_type?: OutputType;
    node_kind?: import('../core/task-node-kind').TaskNodeKind;
    lifecycle_phase?: import('../core/models').LifecyclePhase;
    map_x?: number;
    map_y?: number;
  }): Promise<ProjectTask> {
    return this.engine.createTask(projectId, input);
  }

  importTaskGraphsFromGitMirror(projectId: string): Promise<ProjectTask[]> {
    return this.engine.importTaskGraphsFromGitMirror(projectId);
  }

  pullTaskGraphsFromSourceBranch(projectId: string): Promise<ProjectTask[]> {
    return this.engine.pullTaskGraphsFromSourceBranch(projectId);
  }

  projectNeedsTaskGraphsFormatUpgrade(projectId: string): Promise<boolean> {
    return this.engine.projectNeedsTaskGraphsFormatUpgrade(projectId);
  }

  confirmTaskGraphsFormatUpgrade(projectId: string): Promise<Project> {
    return this.engine.confirmTaskGraphsFormatUpgrade(projectId);
  }

  syncTaskGraphsToGitMirror(projectId: string): Promise<void> {
    return this.engine.syncTaskGraphsToGitMirror(projectId);
  }

  applyGraphDeltaProposal(projectId: string, proposal: import('../core/graph-delta').GraphDeltaProposal): Promise<ProjectTask[]> {
    return this.engine.applyGraphDeltaProposal(projectId, proposal);
  }

  applyTaskGraphsDocument(
    projectId: string,
    document: import('../core/task-graphs-document').TaskGraphsDocument,
  ): Promise<ProjectTask[]> {
    return this.engine.applyTaskGraphsDocument(projectId, document);
  }

  updateTask(projectId: string, taskId: string, patch: Record<string, unknown>): Promise<ProjectTask> {
    return this.engine.updateTask(projectId, taskId, {
      title: typeof patch['title'] === 'string' ? patch['title'] : undefined,
      dar: typeof patch['dar'] === 'string' ? patch['dar'] : undefined,
      initial_prompt: typeof patch['initial_prompt'] === 'string' ? patch['initial_prompt'] : undefined,
      dependencies: Array.isArray(patch['dependencies']) ? patch['dependencies'] as string[] : undefined,
      sibling_dependencies: Array.isArray(patch['sibling_dependencies']) ? patch['sibling_dependencies'] as string[] : undefined,
      output_type: patch['output_type'] === 'code' || patch['output_type'] === 'research' || patch['output_type'] === 'subproject'
        || patch['output_type'] === 'execute' || patch['output_type'] === 'add_workflow'
        ? patch['output_type']
        : undefined,
      graph_id: typeof patch['graph_id'] === 'string' ? patch['graph_id'] : undefined,
      pattern_id: typeof patch['pattern_id'] === 'string' ? patch['pattern_id'] : undefined,
      template_ids: Array.isArray(patch['template_ids']) ? patch['template_ids'] as string[] : undefined,
      execute_config: patch['execute_config'] as import('../core/n8n-workflow').ExecuteTaskConfig | undefined,
      add_workflow_config: patch['add_workflow_config'] as import('../core/n8n-workflow').AddWorkflowTaskConfig | undefined,
      repo_path: typeof patch['repo_path'] === 'string' ? patch['repo_path'] : undefined,
      cross_graph_edit_rationale: typeof patch['cross_graph_edit_rationale'] === 'string'
        ? patch['cross_graph_edit_rationale']
        : undefined,
      status: typeof patch['status'] === 'string' ? patch['status'] as TaskStatus : undefined,
      manual: typeof patch['manual'] === 'boolean' ? patch['manual'] : undefined,
      map_x: typeof patch['map_x'] === 'number' ? patch['map_x'] : undefined,
      map_y: typeof patch['map_y'] === 'number' ? patch['map_y'] : undefined,
      research_agent_id: typeof patch['research_agent_id'] === 'string' ? patch['research_agent_id'] : undefined,
      code_agent_id: typeof patch['code_agent_id'] === 'string' ? patch['code_agent_id'] : undefined,
      brief: patch['brief'] as import('../core/task-brief').TaskBrief | undefined,
      regenerate_brief: patch['regenerate_brief'] === true ? true : undefined,
      node_kind: patch['node_kind'] as import('../core/task-node-kind').TaskNodeKind | undefined,
      lifecycle_phase: patch['lifecycle_phase'] as import('../core/models').LifecyclePhase | undefined,
      cursor_chat_link: typeof patch['cursor_chat_link'] === 'string' ? patch['cursor_chat_link'] : undefined,
      cursor_use_plan_mode: typeof patch['cursor_use_plan_mode'] === 'boolean'
        ? patch['cursor_use_plan_mode']
        : undefined,
    });
  }

  setTaskCursorPlanMode(taskId: string, usePlanMode: boolean): Promise<ProjectTask> {
    return this.engine.setTaskCursorPlanMode(taskId, usePlanMode);
  }

  deleteTask(projectId: string, taskId: string): Promise<void> {
    return this.engine.deleteTask(projectId, taskId);
  }

  updateProjectTaskGraph(
    projectId: string,
    edges: import('../core/task-graph').TaskGraphEdge[],
    options?: { allowAccidentalDependencyCycles?: boolean },
  ): Promise<ProjectTask[]> {
    return this.engine.updateProjectTaskGraph(projectId, edges, options);
  }

  resolveGraphRecovery(
    projectId: string,
    resolution: import('../core/task-graph-interactive-recovery').GraphRecoveryResolution,
  ): Promise<Project> {
    return this.engine.resolveGraphRecovery(projectId, resolution);
  }

  forceStartGraphRecovery(
    projectId: string,
    options?: { source?: import('../core/task-graph-interactive-recovery').GraphRecoveryStorageSource },
  ): Promise<Project> {
    return this.engine.forceStartGraphRecovery(projectId, options);
  }

  tickGraphRecovery(projectId: string): Promise<Project> {
    return this.engine.tickGraphRecovery(projectId);
  }

  reorderTasks(projectId: string, taskIds: string[]): Promise<ProjectTask[]> {
    return this.engine.reorderTasks(projectId, taskIds);
  }

  transition(projectId: string, taskId: string, status: TaskStatus, manual: boolean): Promise<ProjectTask> {
    return this.engine.transition(projectId, taskId, status, manual);
  }

  getCodeOutput(taskId: string): Promise<TaskCodeOutput | null> {
    return this.engine.getCodeOutput(taskId);
  }

  saveCodeOutput(taskId: string, output: Omit<TaskCodeOutput, 'task_id'>): Promise<TaskCodeOutput> {
    return this.engine.saveCodeOutput(taskId, output);
  }

  getResearchOutput(taskId: string): Promise<TaskResearchOutput | null> {
    return this.engine.getResearchOutput(taskId);
  }

  saveResearchOutput(taskId: string, output: Omit<TaskResearchOutput, 'task_id'>): Promise<TaskResearchOutput> {
    return this.engine.saveResearchOutput(taskId, output);
  }

  listProjectMessages(projectId: string, options?: { syncAgent?: boolean }): Promise<ConversationPage> {
    return this.engine.listProjectMessages(projectId, options);
  }

  getProjectContext(projectId: string): Promise<import('../core/project-context').ProjectContextBundle> {
    return this.engine.getProjectContext(projectId);
  }

  listPendingChanges(projectId: string): Promise<PendingChange[]> {
    return this.engine.listPendingChanges(projectId);
  }

  listProjectAgents(projectId: string): Promise<ProjectAgent[]> {
    return this.engine.listProjectAgents(projectId);
  }

  saveProjectAgents(projectId: string, agents: ProjectAgent[]): Promise<void> {
    return this.engine.saveProjectAgents(projectId, agents);
  }

  savePendingChanges(projectId: string, changes: PendingChange[]): Promise<void> {
    return this.engine.savePendingChanges(projectId, changes);
  }

  recomputePendingChanges(projectId: string, context?: {
    tasks: ProjectTask[];
    codeOutputs: Record<string, TaskCodeOutput | null>;
    researchOutputs: Record<string, TaskResearchOutput | null>;
  }): Promise<PendingChange[]> {
    return this.engine.recomputePendingChanges(projectId, context);
  }

  syncPendingChanges(projectId: string, input: {
    tasks: ProjectTask[];
    codeOutputs: Record<string, TaskCodeOutput | null>;
    researchOutputs: Record<string, TaskResearchOutput | null>;
    current: PendingChange[];
  }): Promise<PendingChange[]> {
    return this.engine.syncPendingChanges(projectId, input);
  }

  sendProjectMessage(
    projectId: string,
    message: string,
    options?: { delivery?: 'steer'; mode?: 'agent' | 'plan' },
  ): Promise<ChatMessage> {
    return this.engine.sendProjectMessage(projectId, message, options);
  }

  generateTasks(projectId: string): Promise<ChatMessage> {
    return this.engine.generateTasks(projectId);
  }

  generateTaskTasks(taskId: string): Promise<ChatMessage> {
    return this.engine.generateTaskTasks(taskId);
  }

  generateLayeredTaskTasks(taskId: string, layer: number, message: string): Promise<ChatMessage> {
    return this.engine.generateLayeredTaskTasks(taskId, layer, message);
  }

  repairGenerateTasksJson(
    taskId: string,
    issues: import('../core/validate-generated-tasks').GeneratedTasksValidationIssue[],
  ): Promise<ChatMessage> {
    return this.engine.repairGenerateTasksJson(taskId, issues);
  }

  repairGenerateTasksJsonForProject(
    projectId: string,
    issues: import('../core/validate-generated-tasks').GeneratedTasksValidationIssue[],
  ): Promise<ChatMessage> {
    return this.engine.repairGenerateTasksJsonForProject(projectId, issues);
  }

  noteProject(projectId: string, message: string): Promise<ChatMessage> {
    return this.engine.noteProject(projectId, message);
  }

  noteTask(taskId: string, message: string): Promise<ChatMessage> {
    return this.engine.noteTask(taskId, message);
  }

  listTaskMessages(
    taskId: string,
    options?: { syncAgent?: boolean; reconcileStatus?: boolean },
  ): Promise<{
    messages: ChatMessage[];
    task: ProjectTask;
    artifacts: ConversationPage['artifacts'];
    latestAgentRun?: AgentRunTextSource;
    cursorUsePlanMode?: boolean;
  }> {
    return this.engine.listTaskMessages(taskId, options);
  }

  sendTaskMessage(
    taskId: string,
    message: string,
    options?: { delivery?: 'steer'; mode?: 'agent' | 'plan' },
  ): Promise<ChatMessage> {
    return this.engine.sendTaskMessage(taskId, message, options);
  }

  executeTask(taskId: string): Promise<ChatMessage> {
    return this.engine.executeTask(taskId);
  }

  executeChildren(projectId: string, parentTaskId: string): Promise<ProjectTask[]> {
    return this.engine.executeChildren(projectId, parentTaskId);
  }

  startGraphOrchestration(
    projectId: string,
    options?: { rootTaskId?: string; descendantsOnly?: boolean },
  ): Promise<Project> {
    return this.engine.startGraphOrchestration(projectId, options);
  }

  stopGraphOrchestration(projectId: string): Promise<Project> {
    return this.engine.stopGraphOrchestration(projectId);
  }

  pauseGraphOrchestration(projectId: string): Promise<Project> {
    return this.engine.pauseGraphOrchestration(projectId);
  }

  resumeGraphOrchestration(projectId: string): Promise<Project> {
    return this.engine.resumeGraphOrchestration(projectId);
  }

  pauseOrchestrationTask(projectId: string, taskId: string): Promise<Project> {
    return this.engine.pauseOrchestrationTask(projectId, taskId);
  }

  resumeOrchestrationTask(projectId: string, taskId: string): Promise<Project> {
    return this.engine.resumeOrchestrationTask(projectId, taskId);
  }

  reconcileGraphOrchestration(projectId: string): Promise<Project> {
    return this.engine.reconcileGraphOrchestration(projectId);
  }

  forceAdvanceOrchestrationTask(projectId: string, taskId?: string): Promise<Project> {
    return this.engine.forceAdvanceOrchestrationTask(projectId, taskId);
  }

  approveOrchestrationCrossGraphPrerequisite(projectId: string, fromTaskId: string): Promise<Project> {
    return this.engine.approveOrchestrationCrossGraphPrerequisite(projectId, fromTaskId);
  }

  getGraphOrchestrationTraceText(projectId: string): string {
    return this.engine.getGraphOrchestrationTraceText(projectId);
  }

  clearGraphOrchestrationTrace(projectId: string): void {
    this.engine.clearGraphOrchestrationTrace(projectId);
  }

  relocateMindmapLink(
    projectId: string,
    link: import('../core/link-relocation').MindmapLinkRef,
    end: 'from' | 'to',
    dropNodeId: string,
  ): Promise<ProjectTask[]> {
    return this.engine.relocateMindmapLink(projectId, link, end, dropNodeId);
  }

  executeProjectChat(projectId: string): Promise<{ message: ChatMessage; project: Project }> {
    return this.engine.executeProjectChat(projectId);
  }

  convertTask(projectId: string, taskId: string, to: 'code' | 'subproject'): Promise<ProjectTask> {
    return this.engine.convertTask(projectId, taskId, to);
  }

  prepareApprove(taskId: string): Promise<{ task: ProjectTask; message: ChatMessage }> {
    return this.engine.prepareApprove(taskId);
  }

  executeApproveMerge(taskId: string): Promise<ProjectTask> {
    return this.engine.executeApproveMerge(taskId);
  }

  retryTaskMergeRecovery(taskId: string): Promise<ProjectTask> {
    return this.engine.retryTaskMergeRecovery(taskId);
  }

  approve(taskId: string): Promise<ProjectTask> {
    return this.engine.approve(taskId);
  }

  listProjectRepoBranches(projectId: string): Promise<string[]> {
    return this.engine.listProjectRepoBranches(projectId);
  }

  prepareReleaseProjectChanges(projectId: string): Promise<Project> {
    return this.engine.prepareReleaseProjectChanges(projectId);
  }

  executeReleaseProjectChanges(projectId: string): Promise<ChatMessage> {
    return this.engine.executeReleaseProjectChanges(projectId);
  }

  releaseProjectChanges(projectId: string): Promise<ChatMessage> {
    return this.engine.releaseProjectChanges(projectId);
  }

  approveProjectRelease(projectId: string): Promise<Project> {
    return this.engine.approveProjectRelease(projectId);
  }

  getAgentUsageLedger(projectId: string): Promise<Record<string, import('../core/models').AgentUsageLedger>> {
    return this.repository.getAgentUsageLedger(projectId);
  }

  getProjectUiState(projectId: string): Promise<ProjectWorkspaceUiState | null> {
    return this.repository.getProjectUiState(projectId);
  }

  saveProjectUiState(projectId: string, state: ProjectWorkspaceUiState): Promise<void> {
    return this.repository.saveProjectUiState(projectId, state);
  }

  agentHasQueuedCursorRuns(agentId: string): boolean {
    return this.engine.agentHasQueuedCursorRuns(agentId);
  }

  listDecisionLedgerEntries(projectId: string) {
    return this.engine.listDecisionLedgerEntries(projectId);
  }

  recordDecisionEntries(
    projectId: string,
    entries: import('../core/decision-ledger').DecisionLedgerEntry[],
  ): Promise<void> {
    return this.engine.recordDecisionEntries(projectId, entries);
  }

  async approveOrchestrationStructuralProposal(projectId: string, selectedOpIndexes?: number[]): Promise<void> {
    const bridge = electronBridge();
    if (bridge) {
      const result = await bridge.invoke<{
        auditId: string;
        alreadyApplied: boolean;
        nothingPending?: boolean;
      }>('engine:approveOrchestrationStructuralProposal', projectId, selectedOpIndexes);
      if (result.nothingPending) {
        throw new Error('No pending structural gap-audit proposal.');
      }
      if (result.auditId) {
        await this.engine.followUpAfterStructuralGapAuditDecision(projectId, result.auditId);
      }
      return;
    }
    return this.engine.approveOrchestrationStructuralProposal(projectId, selectedOpIndexes);
  }

  async rejectOrchestrationStructuralProposal(projectId: string): Promise<void> {
    const bridge = electronBridge();
    if (bridge) {
      const result = await bridge.invoke<{
        auditId: string;
        alreadyApplied: boolean;
      }>('engine:rejectOrchestrationStructuralProposal', projectId);
      if (result.auditId) {
        await this.engine.followUpAfterStructuralGapAuditDecision(projectId, result.auditId);
      }
      return;
    }
    return this.engine.rejectOrchestrationStructuralProposal(projectId);
  }

  revertOrchestrationGapAuditAmendment(projectId: string, auditId: string): Promise<void> {
    return this.engine.revertOrchestrationGapAuditAmendment(projectId, auditId);
  }

  runOnDemandGraphAnalysis(projectId: string, graphId: string): Promise<void> {
    return this.engine.runOnDemandGraphAnalysis(projectId, graphId);
  }

  completeOrchestrationGapAuditReply(projectId: string, replyText: string): Promise<void> {
    return this.engine.completeOrchestrationGapAuditReply(projectId, replyText);
  }

  resolveDecisionConflict(
    projectId: string,
    conflictId: string,
    status: 'resolved' | 'dismissed',
  ): Promise<void> {
    return this.engine.resolveDecisionConflict(projectId, conflictId, status);
  }

  mergeDecisionConflictReview(projectId: string, conflictId: string) {
    return this.engine.mergeDecisionConflictReviewBranch(projectId, conflictId);
  }

  rejectDecisionConflictReview(projectId: string, conflictId: string) {
    return this.engine.rejectDecisionConflictReviewBranch(projectId, conflictId);
  }

  mergePlanningReview(projectId: string, reviewId: string) {
    return this.engine.mergePlanningReview(projectId, reviewId);
  }

  rejectPlanningReview(projectId: string, reviewId: string) {
    return this.engine.rejectPlanningReview(projectId, reviewId);
  }

  refreshDevelopCiAttention(projectId: string) {
    return this.engine.refreshDevelopCiAttention(projectId);
  }

  dispatchDevelopCiMergeFix(projectId: string) {
    return this.engine.dispatchDevelopCiMergeFix(projectId);
  }

  clearImpactAnalysisAttention(projectId: string) {
    return this.engine.clearImpactAnalysisAttention(projectId);
  }

  updateDecisionLedgerEntry(
    projectId: string,
    decisionId: string,
    patch: Partial<Pick<import('../core/decision-ledger').DecisionLedgerEntry, 'chosen_option' | 'rationale' | 'question' | 'tags'>>,
  ) {
    return this.engine.updateDecisionLedgerEntry(projectId, decisionId, patch);
  }

  revokeDecisionLedgerEntry(projectId: string, decisionId: string) {
    return this.engine.revokeDecisionLedgerEntry(projectId, decisionId);
  }

  supersedeDecisionLedgerEntry(
    projectId: string,
    targetDecisionId: string,
    replacement: import('../core/decision-ledger').DecisionLedgerEntry,
  ) {
    return this.engine.supersedeDecisionLedgerEntry(projectId, targetDecisionId, replacement);
  }

  confirmPendingDecision(projectId: string, confirmId: string) {
    return this.engine.confirmPendingDecision(projectId, confirmId);
  }

  rejectPendingDecision(projectId: string, confirmId: string) {
    return this.engine.rejectPendingDecision(projectId, confirmId);
  }

  comparePlanningReviewDiff(projectId: string, reviewBranch: string) {
    return this.engine.comparePlanningReviewDiff(projectId, reviewBranch);
  }

  readProjectScoringConfig(projectId: string) {
    return this.engine.readProjectScoringConfig(projectId);
  }

  saveProjectScoringConfig(
    projectId: string,
    config: import('../core/scoring-config').ScoringConfigDocument,
  ): Promise<void> {
    return this.engine.saveProjectScoringConfig(projectId, config);
  }
}

export type AgentEditorSaveInput = {
  type: AgentType;
  name: string;
  url: string;
  api_key?: string;
  apiKeyEdited: boolean;
  admin_api_key?: string;
  adminApiKeyEdited: boolean;
  options: Record<string, AgentOptionValue>;
};
