import type {
  ChatArtifact,
  ChatMessage,
  Project,
  ProjectAgent,
  ProjectTask,
  TaskCodeOutput,
  TaskResearchOutput,
} from '../core/models';
import type { DecisionLedgerDocument } from '../core/decision-ledger-document';
import type { ProjectWorkspaceUiState } from '../core/project-ui-state';
import type { TaskGraphsDocument } from '../core/task-graphs-document';
import type { BattleplanRepository } from './repository';

/** In-memory test double for LocalEngine integration specs. */
export class MemoryRepository implements BattleplanRepository {
  projects = new Map<string, Project>();
  tasks = new Map<string, ProjectTask>();
  code = new Map<string, TaskCodeOutput>();
  research = new Map<string, TaskResearchOutput>();
  messages: ChatMessage[] = [];
  artifacts: ChatArtifact[] = [];
  pending = new Map<string, import('../core/models').PendingChange[]>();

  async saveProject(project: Project): Promise<void> { this.projects.set(project.project_id, { ...project }); }
  async getProject(projectId: string): Promise<Project | null> { return this.projects.get(projectId) ?? null; }
  async listProjects(): Promise<Project[]> { return [...this.projects.values()]; }
  async deleteProject(projectId: string): Promise<void> { this.projects.delete(projectId); }
  async saveTask(task: ProjectTask): Promise<void> {
    this.tasks.set(task.task_id, {
      ...task,
      dependencies: [...task.dependencies],
      sibling_dependencies: [...(task.sibling_dependencies ?? [])],
    });
  }
  async saveTasks(tasks: ProjectTask[]): Promise<void> { for (const task of tasks) await this.saveTask(task); }
  async getTask(taskId: string): Promise<ProjectTask | null> { return this.tasks.get(taskId) ?? null; }
  async listTasks(projectId: string): Promise<ProjectTask[]> {
    return [...this.tasks.values()].filter((task) => task.project_id === projectId);
  }
  async deleteTask(taskId: string): Promise<void> { this.tasks.delete(taskId); }
  async getCodeOutput(taskId: string): Promise<TaskCodeOutput | null> { return this.code.get(taskId) ?? null; }
  async saveCodeOutput(output: TaskCodeOutput): Promise<void> { this.code.set(output.task_id, output); }
  async clearCodeOutput(taskId: string): Promise<void> { this.code.delete(taskId); }
  async getResearchOutput(taskId: string): Promise<TaskResearchOutput | null> { return this.research.get(taskId) ?? null; }
  async saveResearchOutput(output: TaskResearchOutput): Promise<void> { this.research.set(output.task_id, output); }
  async clearResearchOutput(taskId: string): Promise<void> { this.research.delete(taskId); }
  async listProjectMessages(projectId: string): Promise<ChatMessage[]> {
    return this.messages.filter((message) => message.scope === 'project' && message.project_id === projectId);
  }
  async listTaskMessages(taskId: string): Promise<ChatMessage[]> {
    return this.messages.filter((message) => message.scope === 'task' && message.task_id === taskId);
  }
  async saveMessage(message: ChatMessage): Promise<void> { this.messages.push(message); }
  async listArtifacts(scope: 'project' | 'task', ownerId: string): Promise<ChatArtifact[]> {
    return this.artifacts.filter((a) => a.scope === scope && (a.scope === 'project' ? a.project_id === ownerId : a.task_id === ownerId));
  }
  async saveArtifact(artifact: ChatArtifact): Promise<void> { this.artifacts.push(artifact); }
  async listPendingChanges(projectId: string) {
    return this.pending.get(projectId) ?? [];
  }
  async savePendingChanges(projectId: string, changes: import('../core/models').PendingChange[]): Promise<void> {
    this.pending.set(projectId, changes);
  }
  async readTaskGraphsDocument(_projectId: string): Promise<TaskGraphsDocument | null> {
    return null;
  }
  async writeTaskGraphsDocument(): Promise<void> { return; }
  async taskGraphsFileExists(): Promise<boolean> { return false; }
  agents = new Map<string, ProjectAgent[]>();
  ledgers = new Map<string, Record<string, import('../core/models').AgentUsageLedger>>();
  async listProjectAgents(projectId: string): Promise<ProjectAgent[]> {
    return this.agents.get(projectId) ?? [];
  }
  async saveProjectAgents(projectId: string, agents: ProjectAgent[]): Promise<void> {
    this.agents.set(projectId, agents);
  }
  async getAgentUsageLedger(projectId: string) {
    return this.ledgers.get(projectId) ?? {};
  }
  async saveAgentUsageLedger(projectId: string, ledger: Record<string, import('../core/models').AgentUsageLedger>): Promise<void> {
    this.ledgers.set(projectId, ledger);
  }
  ui = new Map<string, ProjectWorkspaceUiState>();
  async getProjectUiState(projectId: string): Promise<ProjectWorkspaceUiState | null> {
    return this.ui.get(projectId) ?? null;
  }
  async saveProjectUiState(projectId: string, state: ProjectWorkspaceUiState): Promise<void> {
    this.ui.set(projectId, state);
  }
  gitMirror = new Map<string, string>();
  async writeGitMirrorFile(projectId: string, gitRelativePath: string, content: string): Promise<void> {
    this.gitMirror.set(`${projectId}:${gitRelativePath}`, content);
  }
  async readGitMirrorFile(projectId: string, gitRelativePath: string): Promise<string | null> {
    return this.gitMirror.get(`${projectId}:${gitRelativePath}`) ?? null;
  }
  async ensureLocalWorkspaceLayout(): Promise<void> { return; }
  async stageUpstreamInputsForTask(): Promise<number> { return 0; }
  decisionLedger: DecisionLedgerDocument | null = null;
  async readDecisionLedgerDocument(_projectId: string): Promise<DecisionLedgerDocument | null> {
    return this.decisionLedger;
  }
  async writeDecisionLedgerDocument(_projectId: string, document: DecisionLedgerDocument): Promise<void> {
    this.decisionLedger = document;
  }
}