import { describe, expect, it, vi } from 'vitest';
import { NO_HUMAN_REVIEW_NEEDED_SENTINEL } from '../core/agent-run-response';
import { newGraphOrchestrationRun } from '../core/graph-orchestration';
import {
  battleplanTaskGraphsGitRelativePath,
  buildTaskGraphsDocument,
} from '../core/task-graphs-document';
import type { ChatArtifact, ChatMessage, Project, ProjectTask, TaskCodeOutput, TaskResearchOutput } from '../core/models';
import type { CursorClient } from './cursor-browser';
import { CursorAgentBusyError } from './cursor-agent-busy';
import { LocalEngine } from './local-engine';
import type { BattleplanRepository } from './repository';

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
  async listArtifacts(): Promise<ChatArtifact[]> { return this.artifacts; }
  async saveArtifact(artifact: ChatArtifact): Promise<void> { this.artifacts.push(artifact); }
  async listPendingChanges(projectId: string): Promise<import('../core/models').PendingChange[]> {
    return this.pending.get(projectId) ?? [];
  }
  async savePendingChanges(projectId: string, changes: import('../core/models').PendingChange[]): Promise<void> {
    this.pending.set(projectId, changes);
  }
  async readTaskGraphsDocument(): Promise<import('../core/task-graphs-document').TaskGraphsDocument | null> {
    return null;
  }
  async writeTaskGraphsDocument(): Promise<void> { return; }
  async taskGraphsFileExists(): Promise<boolean> { return false; }
  agents = new Map<string, import('../core/models').ProjectAgent[]>();
  ledgers = new Map<string, Record<string, import('../core/models').AgentUsageLedger>>();
  async listProjectAgents(projectId: string): Promise<import('../core/models').ProjectAgent[]> {
    return this.agents.get(projectId) ?? [];
  }
  async saveProjectAgents(projectId: string, agents: import('../core/models').ProjectAgent[]): Promise<void> {
    this.agents.set(projectId, agents);
  }
  async getAgentUsageLedger(projectId: string): Promise<Record<string, import('../core/models').AgentUsageLedger>> {
    return this.ledgers.get(projectId) ?? {};
  }
  async saveAgentUsageLedger(
    projectId: string,
    ledger: Record<string, import('../core/models').AgentUsageLedger>,
  ): Promise<void> {
    this.ledgers.set(projectId, ledger);
  }
  ui = new Map<string, import('../core/project-ui-state').ProjectWorkspaceUiState>();
  async getProjectUiState(projectId: string): Promise<import('../core/project-ui-state').ProjectWorkspaceUiState | null> {
    return this.ui.get(projectId) ?? null;
  }
  async saveProjectUiState(
    projectId: string,
    state: import('../core/project-ui-state').ProjectWorkspaceUiState,
  ): Promise<void> {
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
  decisionLedger: import('../core/decision-ledger-document').DecisionLedgerDocument | null = null;
  async readDecisionLedgerDocument(): Promise<import('../core/decision-ledger-document').DecisionLedgerDocument | null> {
    return this.decisionLedger;
  }
  async writeDecisionLedgerDocument(
    _projectId: string,
    document: import('../core/decision-ledger-document').DecisionLedgerDocument,
  ): Promise<void> {
    this.decisionLedger = document;
  }
}

function cursor(): CursorClient & { prompts: string[] } {
  const prompts: string[] = [];
  return {
    prompts,
    async createAgent(input) {
      prompts.push(input.prompt);
      return {
        agent: { id: 'agent-1', name: 'Landscape plan', status: 'RUNNING', url: 'https://cursor.com/agents/agent-1' },
        run: { id: 'run-1', agentId: 'agent-1', status: 'RUNNING' },
      };
    },
    async getAgent() { return { id: 'agent-1', name: 'Agent', status: 'IDLE', url: 'https://cursor.com/agents/agent-1', mode: 'plan' as const }; },
    async updateAgent() { return true; },
    async archiveAgent() {},
    async createRun() { return { id: 'run-2', agentId: 'agent-1', status: 'RUNNING' }; },
    async listRuns() { return []; },
    async getRun() { return { id: 'run-1', agentId: 'agent-1', status: 'RUNNING' }; },
    async streamRunText() { return undefined; },
    async streamRunSnapshot() { return undefined; },
    async listArtifacts() { return []; },
    async downloadArtifact() { return { url: 'https://example.test/file', expiresAt: '2099-01-01T00:00:00.000Z' }; },
  };
}

describe('LocalEngine', () => {
  it('stores a project and the opening prompt locally', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    let tick = 0;
    const engine = new LocalEngine(repo, client, () => `2026-10-02T00:00:0${tick++}.000Z`, () => `id-${tick}`);
    const project = await engine.createProject({
      initial_prompt: 'Map the deletion landscape',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'main',
    });
    expect(project.title).toBe('Landscape plan');
    expect(project.cursor_agent_id).toBe('agent-1');
    expect(client.prompts).toEqual(['Map the deletion landscape']);
    const page = await engine.listProjectMessages(project.project_id);
    expect(page.messages.map((message) => message.content)).toEqual(['Map the deletion landscape']);
    expect(repo.projects.size).toBe(1);
  });

  it('syncs pending changes from a public repo without a project GitHub token', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/compare/main...develop')) {
        return new Response(JSON.stringify({
          ahead_by: 1,
          total_commits: 1,
          commits: [{
            sha: 'abc123',
            html_url: 'https://github.com/coin-catcher/battleplan/commit/abc123',
            commit: { message: 'feat: visible on develop' },
          }],
        }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    }));
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-11-12T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      repo_url: 'https://github.com/coin-catcher/battleplan',
      created_at: '2026-11-12T00:00:00.000Z',
      updated_at: '2026-11-12T00:00:00.000Z',
    });
    const rows = await engine.recomputePendingChanges('p1', {
      tasks: [],
      codeOutputs: {},
      researchOutputs: {},
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.change_id).toBe('abc123');
    const persisted = await repo.listPendingChanges('p1');
    expect(persisted).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('executeReleaseProjectChanges pre-syncs target into source when behind', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-12-14T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      status: 'DOING',
      github_pat: 'ghp_test',
      repo_url: 'https://github.com/coin-catcher/battleplan',
      release_source_ref: 'develop',
      release_target_ref: 'main',
      release_post_merge_prompt: '',
      created_at: '2026-12-14T00:00:00.000Z',
      updated_at: '2026-12-14T00:00:00.000Z',
    });
    await repo.savePendingChanges('p1', [{
      change_id: 'c1',
      task_id: 't1',
      task_title: 'Task',
      summary: 'Change',
      merged_to_develop_at: '2026-12-13T00:00:00.000Z',
    }]);
    const merges: string[] = [];
    const fetchMock = vi.fn(async (target: string, init?: RequestInit) => {
      if (target.includes('/compare/')) {
        return new Response(JSON.stringify({
          ahead_by: 2,
          behind_by: 65,
          status: 'diverged',
          commits: [],
        }), { status: 200 });
      }
      if (target.includes('/branches/')) {
        return new Response(JSON.stringify({ commit: { sha: 'sha' } }), { status: 200 });
      }
      if (target.endsWith('/merges') && init?.method === 'POST') {
        merges.push('merges');
        return new Response(JSON.stringify({ merged: true }), { status: 201 });
      }
      if (target.includes('/pulls?')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (target.includes('/pulls') && init?.method === 'POST') {
        return new Response(JSON.stringify({ number: 99, html_url: 'https://github.com/pr/99' }), { status: 201 });
      }
      if (target.includes('/update-branch')) {
        return new Response(JSON.stringify({ message: 'Updating' }), { status: 202 });
      }
      if (target.includes('/pulls/99') && target.includes('/commits')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (target.includes('/pulls/99') && !target.includes('update')) {
        return new Response(JSON.stringify({ mergeable: true, mergeable_state: 'clean' }), { status: 200 });
      }
      if (target.includes('/merge')) {
        return new Response(JSON.stringify({ merged: true }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    await engine.executeReleaseProjectChanges('p1');
    expect(merges.length).toBeGreaterThan(0);
    expect(await repo.listPendingChanges('p1')).toEqual([]);
    vi.unstubAllGlobals();
  });

  it('executeReleaseProjectChanges merges when source is behind target but ahead', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-12-14T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      status: 'DOING',
      github_pat: 'ghp_test',
      repo_url: 'https://github.com/coin-catcher/battleplan',
      release_source_ref: 'develop',
      release_target_ref: 'main',
      release_post_merge_prompt: '',
      created_at: '2026-12-14T00:00:00.000Z',
      updated_at: '2026-12-14T00:00:00.000Z',
    });
    await repo.savePendingChanges('p1', [{
      change_id: 'c1',
      task_id: 't1',
      task_title: 'Task',
      summary: 'Change',
      merged_to_develop_at: '2026-12-13T00:00:00.000Z',
    }]);
    const fetchMock = vi.fn(async (target: string, init?: RequestInit) => {
      if (target.includes('/compare/')) {
        return new Response(JSON.stringify({
          ahead_by: 2,
          behind_by: 65,
          status: 'diverged',
          commits: [],
        }), { status: 200 });
      }
      if (target.includes('/branches/')) {
        return new Response(JSON.stringify({ commit: { sha: 'sha' } }), { status: 200 });
      }
      if (target.includes('/pulls?')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (target.includes('/pulls') && init?.method === 'POST') {
        return new Response(JSON.stringify({ number: 99, html_url: 'https://github.com/pr/99' }), { status: 201 });
      }
      if (target.includes('/update-branch')) {
        return new Response(JSON.stringify({ message: 'Updating' }), { status: 202 });
      }
      if (target.includes('/pulls/99') && target.includes('/commits')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (target.includes('/pulls/99') && !target.includes('update')) {
        return new Response(JSON.stringify({ mergeable: true, mergeable_state: 'clean' }), { status: 200 });
      }
      if (target.includes('/merge')) {
        return new Response(JSON.stringify({ merged: true }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    await engine.executeReleaseProjectChanges('p1');
    expect(await repo.listPendingChanges('p1')).toEqual([]);
    vi.unstubAllGlobals();
  });

  it('recompute pending changes clears stale rows when source is not ahead of target', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/compare/main...develop')) {
        return new Response(JSON.stringify({
          ahead_by: 0,
          total_commits: 0,
          commits: [],
        }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    }));
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-11-12T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      repo_url: 'https://github.com/coin-catcher/battleplan',
      created_at: '2026-11-12T00:00:00.000Z',
      updated_at: '2026-11-12T00:00:00.000Z',
    });
    await repo.savePendingChanges('p1', [{
      change_id: 'stale',
      task_id: '',
      task_title: 'Old',
      summary: 'Should be removed',
      merged_to_develop_at: '2026-01-01T00:00:00.000Z',
    }]);
    const rows = await engine.recomputePendingChanges('p1');
    expect(rows).toEqual([]);
    expect(await repo.listPendingChanges('p1')).toEqual([]);
    vi.unstubAllGlobals();
  });

  it('imports assistant text from a finished run when listRuns omits the result', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    client.listRuns = async () => [{
      id: 'run-1',
      agentId: 'agent-1',
      status: 'FINISHED',
    }];
    client.getRun = async () => ({
      id: 'run-1',
      agentId: 'agent-1',
      status: 'FINISHED',
      result: 'Here is the battleplan summary.',
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'project',
      project_id: 'p1',
      role: 'user',
      content: 'Plan this feature',
      created_at: '2026-10-02T00:00:00.000Z',
      run_id: 'run-1',
      intent: 'chat',
    });
    const page = await engine.listProjectMessages('p1');
    expect(page.messages.some((message) => message.role === 'assistant' && message.content.includes('battleplan summary'))).toBe(true);
  });

  it('flushes task_graphs.json when task map coordinates are updated', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    let written: import('../core/task-graphs-document').TaskGraphsDocument | null = null;
  const projectId = 'p1';
    repo.writeTaskGraphsDocument = async (pid, doc) => {
      if (pid === projectId) written = doc;
    };
    repo.readTaskGraphsDocument = async () => null;
    await repo.saveProject({
      project_id: projectId,
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      task_graphs_format_version: 2,
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask(projectId, { title: 'Node', map_x: 6400, map_y: 6400 });
    written = null;
    await engine.updateTask(projectId, task.task_id, { map_x: 6550, map_y: 6650 });
    expect(written).toBeTruthy();
    const node = written!.nodes.find((row) => row.task_id === task.task_id);
    expect(node?.map_x).toBe(6550);
    expect(node?.map_y).toBe(6650);
  });

  it('persists map coordinates when creating a task', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { map_x: 800, map_y: 900 });
    expect(task.map_x).toBe(800);
    expect(task.map_y).toBe(900);
    const clamped = await engine.createTask('p1', { map_x: 50_000, map_y: -20_000, title: 'Far' });
    expect(clamped.map_x).toBeLessThan(13_000);
    expect(clamped.map_y).toBeGreaterThan(0);
  });

  it('marks a task BLOCKED without calling Cursor', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    let tick = 0;
    const engine = new LocalEngine(repo, client, () => `2026-10-02T00:00:0${tick++}.000Z`, () => `id-${tick}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { title: 'Map sources' });
    const blocked = await engine.transition('p1', task.task_id, 'BLOCKED', true);
    expect(blocked.status).toBe('BLOCKED');
    expect(client.prompts).toEqual([]);
    const notes = await repo.listTaskMessages(task.task_id);
    expect(notes.some((note) => note.content.includes('BLOCKED'))).toBe(true);
  });

  it('prepends task DAR to the first Cursor message while keeping chat separate', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    let tick = 0;
    const engine = new LocalEngine(repo, client, () => `2026-10-02T00:00:0${tick++}.000Z`, () => `id-${tick}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      dar: 'Project rules',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'main',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', {
      title: 'Implement',
      output_type: 'code',
      dar: 'Task rules',
      initial_prompt: 'Please implement the feature.',
    });
    const sent = await engine.executeTask(task.task_id);
    expect(client.prompts[0]).toContain('Project rules');
    expect(client.prompts[0]).toContain('Task rules');
    expect(client.prompts[0]).toContain('Please implement the feature.');
    expect(sent.content).toBe('Please implement the feature.');
  });

  it('allows DAR updates after the agent starts without resubmitting initial prompt', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    let tick = 0;
    const engine = new LocalEngine(repo, client, () => `2026-10-02T00:00:0${tick++}.000Z`, () => `id-${tick}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'main',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', {
      title: 'Implement',
      output_type: 'code',
      dar: 'Original rules',
      initial_prompt: 'Please implement the feature.',
    });
    await engine.executeTask(task.task_id);
    const updated = await engine.updateTask('p1', task.task_id, {
      dar: 'Revised rules',
      initial_prompt: 'Please implement the feature.',
    });
    expect(updated.dar).toBe('Revised rules');
  });

  it('logs Task brief updated only when brief content changes', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { title: 'Implement', output_type: 'code' });
    const briefNoteCount = async () => (
      await repo.listTaskMessages(task.task_id)
    ).filter((note) => note.content.includes('Task brief updated')).length;
    const patched = await engine.updateTask('p1', task.task_id, {
      brief: { ...(task.brief ?? { goal: '', scope: '', context: '', acceptance: '', verify: '', timebox: '', forbidden: '', report: '', standing: '' }), goal: 'Updated goal' },
    });
    expect(await briefNoteCount()).toBe(1);
    const stored = await repo.getTask(task.task_id);
    const countBeforeResave = await briefNoteCount();
    await engine.updateTask('p1', task.task_id, { brief: stored!.brief! });
    expect(await briefNoteCount()).toBe(countBeforeResave);
  });

  it('allows code → research kind correction when only research output exists', async () => {
    const repo = new MemoryRepository();
    let tick = 0;
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => `id-${tick++}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { output_type: 'code', title: 'Brainstorm root' });
    await repo.saveResearchOutput({
      task_id: task.task_id,
      repo: 'https://github.com/coin-catcher/custom',
      branch: 'main',
      pr_message: '',
      pr_link: '',
      path: 'research/p1/t1/OUT.md',
    });
    const updated = await engine.updateTask('p1', task.task_id, {
      output_type: 'research',
      node_kind: 'brainstorm',
      lifecycle_phase: 'discover',
    });
    expect(updated.output_type).toBe('research');
    expect(updated.node_kind).toBe('brainstorm');
  });

  it('clears code output metadata when changing kind to brainstorm with both records', async () => {
    const repo = new MemoryRepository();
    let tick = 0;
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => `id-${tick++}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { output_type: 'code', title: 'Brainstorm root', node_kind: 'work' });
    await repo.saveCodeOutput({
      task_id: task.task_id,
      repo: 'https://github.com/coin-catcher/custom',
      branch: 'cursor/task-1',
      pr_message: 'PR',
      pr_link: 'https://example.com/pr',
    });
    await repo.saveResearchOutput({
      task_id: task.task_id,
      repo: 'https://github.com/coin-catcher/custom',
      branch: 'main',
      pr_message: '',
      pr_link: '',
      path: 'research/p1/t1/OUT.md',
    });
    const updated = await engine.updateTask('p1', task.task_id, {
      output_type: 'research',
      node_kind: 'brainstorm',
      lifecycle_phase: 'discover',
    });
    expect(updated.node_kind).toBe('brainstorm');
    expect(await repo.getCodeOutput(task.task_id)).toBeNull();
    expect(await repo.getResearchOutput(task.task_id)).not.toBeNull();
  });

  it('rejects output_type change when both code and research outputs exist', async () => {
    const repo = new MemoryRepository();
    let tick = 0;
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => `id-${tick++}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { output_type: 'code', title: 'Mixed' });
    await repo.saveCodeOutput({
      task_id: task.task_id,
      repo: 'https://github.com/coin-catcher/custom',
      branch: 'cursor/task-1',
      pr_message: 'PR',
      pr_link: 'https://example.com/pr',
    });
    await repo.saveResearchOutput({
      task_id: task.task_id,
      repo: 'https://github.com/coin-catcher/custom',
      branch: 'main',
      pr_message: '',
      pr_link: '',
      path: 'research/p1/t1/OUT.md',
    });
    await expect(engine.updateTask('p1', task.task_id, { output_type: 'research' })).rejects.toThrow(/Split mixed outputs/);
  });

  it('defaults research task DAR and no default for code tasks', async () => {
    const repo = new MemoryRepository();
    let tick = 0;
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => `id-${tick++}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const research = await engine.createTask('p1', { output_type: 'research', title: 'Research' });
    const code = await engine.createTask('p1', { output_type: 'code', title: 'Code' });
    expect(research.dar).toContain('list of tasks');
    expect(code.dar ?? '').toBe('');
  });

  it('createTasks with graph edges ignores stale project edges and validates', async () => {
    const repo = new MemoryRepository();
    let tick = 0;
    const engine = new LocalEngine(
      repo,
      cursor(),
      () => `2026-10-02T00:00:0${tick}.000Z`,
      () => `id-${tick++}`,
    );
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
      task_graph_edges: [{
        edge_id: 'fork:ghost->gone',
        from_task_id: 'ghost',
        to_task_id: 'gone',
        kind: 'fork',
      }],
    });
    const research = await engine.createTask('p1', { title: 'Research parent', output_type: 'research' });
    await engine.createTasks('p1', [
      { title: 'Architect contracts', prompt: 'Doc only', output_type: 'research', depends_on: [] },
      { title: 'Implement edge fn', prompt: 'Code', output_type: 'code', depends_on: ['Architect contracts'] },
    ], research.task_id, [
      { from: 'Architect contracts', to: 'Implement edge fn', kind: 'fork' },
    ]);
    const project = await repo.getProject('p1');
    expect(project?.task_graph_edges?.some((edge) => edge.from_task_id === 'ghost')).toBe(false);
    expect(project?.task_graph_edges?.some((edge) => edge.kind === 'fork')).toBe(true);
  });

  it('createTasks persists tasks before research output (matches file repo requireTask)', async () => {
    class FileLikeRepository extends MemoryRepository {
      override async saveResearchOutput(output: TaskResearchOutput): Promise<void> {
        if (!(await this.getTask(output.task_id))) {
          throw new Error(`Task ${output.task_id} was not found.`);
        }
        return super.saveResearchOutput(output);
      }
    }
    const repo = new FileLikeRepository();
    let tick = 0;
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => `id-${tick++}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const created = await engine.createTasks('p1', [
      { title: 'Layer 1 partition A', prompt: 'Research brief', output_type: 'research', depends_on: [] },
    ]);
    expect(created).toHaveLength(1);
    const output = await repo.getResearchOutput(created[0].task_id);
    expect(output?.path).toBeTruthy();
  });

  it('splits a both-output draft into research then code', async () => {
    const repo = new MemoryRepository();
    let tick = 0;
    const engine = new LocalEngine(
      repo,
      cursor(),
      () => `2026-10-02T00:00:0${tick}.000Z`,
      () => `id-${tick++}`,
    );
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const tasks = await engine.createTasks('p1', [{
      title: 'Survey vendors',
      prompt: 'Write up the vendors, then script the checks.',
      output_type: 'both',
      depends_on: [],
    }]);
    expect(tasks.map((task) => task.title)).toEqual(['Survey vendors (research)', 'Survey vendors (code)']);
    expect(tasks[0].dependencies).toEqual([tasks[1].task_id]);
    expect(tasks[1].dependencies).toEqual([]);
  });

  it('links a connected task on the source task instead of the new task', async () => {
    const repo = new MemoryRepository();
    let tick = 0;
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => `task-${tick++}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const parent = await engine.createTask('p1', { title: 'Parent' });
    const child = await engine.createTask('p1', { title: 'Child', depends_on: parent.task_id });
    const savedParent = await repo.getTask(parent.task_id);
    const savedChild = await repo.getTask(child.task_id);
    expect(savedParent?.dependencies).toEqual([child.task_id]);
    expect(savedChild?.dependencies).toEqual([]);
  });

  it('allows a child task to execute while its parent is still TODO', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    let tick = 0;
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => `task-${tick++}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'main',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const parent = await engine.createTask('p1', { title: 'Parent', output_type: 'code' });
    const child = await engine.createTask('p1', {
      title: 'Child',
      output_type: 'code',
      depends_on: parent.task_id,
      initial_prompt: 'Go',
    });
    expect((await repo.getTask(parent.task_id))?.dependencies).toContain(child.task_id);
    await engine.executeTask(child.task_id);
    expect(client.prompts.length).toBe(1);
  });

  it('abandons child tasks when a parent is abandoned', async () => {
    const repo = new MemoryRepository();
    let tick = 0;
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => `task-${tick++}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const parent = await engine.createTask('p1', { title: 'Parent' });
    const child = await engine.createTask('p1', { title: 'Child', depends_on: parent.task_id });
    await engine.transition('p1', parent.task_id, 'ABANDONED', true);
    const savedChild = await repo.getTask(child.task_id);
    expect(savedChild?.status).toBe('ABANDONED');
  });

  it('starts graph orchestration and marks run completed when graph is already done', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-11-09T00:00:00.000Z', () => 'id-orch');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'main',
      created_at: '2026-11-09T00:00:00.000Z',
      updated_at: '2026-11-09T00:00:00.000Z',
    });
    const done = await engine.createTask('p1', { title: 'Only', output_type: 'code', initial_prompt: 'x' });
    await engine.updateTask('p1', done.task_id, { status: 'DONE', manual: true });
    const project = await engine.startGraphOrchestration('p1', {});
    expect(project.graph_orchestration?.status).toBe('completed');
    expect(project.graph_orchestration?.transitions.some((row) => row.kind === 'finish')).toBe(true);
  });

  it('retries Cursor createRun with delivery steer on agent_busy', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    let createCalls = 0;
    client.createRun = async (_agentId, input) => {
      createCalls += 1;
      if (createCalls === 1) {
        throw new CursorAgentBusyError('agent-task');
      }
      expect(input.delivery).toBe('steer');
      return { id: 'run-steer', agentId: 'agent-task', status: 'RUNNING' };
    };
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-steer');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { title: 'Work', output_type: 'code', initial_prompt: 'Go' });
    task.cursor_agent_id = 'agent-task';
    task.status = 'DOING';
    await repo.saveTask(task);
    const sent = await engine.sendTaskMessage(task.task_id, 'Updated instructions please');
    expect(sent.run_id).toBe('run-steer');
    expect(createCalls).toBe(2);
  });

  it('graph orchestration initializes a TODO task without a Cursor agent', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-orch-init');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'main',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const root = await engine.createTask('p1', {
      title: 'Root',
      output_type: 'code',
      initial_prompt: 'Implement root task',
    });
    await engine.startGraphOrchestration('p1', { rootTaskId: root.task_id });
    const saved = await repo.getTask(root.task_id);
    expect(saved?.status).toBe('DOING');
    expect(saved?.cursor_agent_id).toBeTruthy();
    expect(client.prompts.length).toBe(1);
  });

  it('does not overwrite configured task working branch after agent run', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    client.getRun = async (_agentId, runId) => ({
      id: runId,
      agentId: 'agent-task',
      status: 'FINISHED',
      result: 'Done on develop',
      git: { branches: [{ branch: 'develop' }, { branch: 'cursor/task-work' }] },
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-branch-lock');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      repo_url: 'https://github.com/coin-catcher/custom',
      release_source_ref: 'develop',
      github_pat: 'ghp_test',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', {
      title: 'Work',
      output_type: 'code',
      initial_prompt: 'Go',
    });
    const brief = {
      ...(task.brief ?? {}),
      git: { working_branch: 'cursor/mindmap-task-interactions-3ef6' },
    };
    task.cursor_agent_id = 'agent-task';
    task.status = 'DOING';
    task.latest_run_id = 'run-finish';
    task.brief = brief as typeof task.brief;
    await repo.saveTask(task);
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'user',
      content: 'go',
      run_id: 'run-finish',
      created_at: '2026-10-02T00:00:00.000Z',
    });
    await repo.saveMessage({
      message_id: 'm-asst',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'assistant',
      content: 'Implemented.',
      run_id: 'run-finish',
      created_at: '2026-10-02T00:00:01.000Z',
    });
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/compare/') && url.includes('cursor')) {
        return new Response(JSON.stringify({ ahead_by: 1, behind_by: 0, commits: [{}] }), { status: 200 });
      }
      return new Response(JSON.stringify({ ahead_by: 0, behind_by: 0, commits: [] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    await engine.listTaskMessages(task.task_id);
    const saved = await repo.getTask(task.task_id);
    expect(saved?.brief?.git?.working_branch).toBe('cursor/mindmap-task-interactions-3ef6');
    vi.unstubAllGlobals();
  });

  it('sendTaskMessage uses task Use Plan Mode when set', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    const modes: string[] = [];
    client.createRun = async (_agentId, input) => {
      modes.push(input.mode ?? '');
      return { id: 'run-chat', agentId: 'agent-task', status: 'RUNNING' };
    };
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-plan-mode');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', {
      title: 'Work',
      output_type: 'code',
      initial_prompt: 'Go',
    });
    task.cursor_agent_id = 'agent-task';
    task.cursor_use_plan_mode = true;
    task.status = 'DOING';
    await repo.saveTask(task);
    await engine.sendTaskMessage(task.task_id, 'Continue in plan mode');
    expect(modes).toEqual(['plan']);
  });

  it('during orchestration auto-sends agent build after a finished plan run', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    const runModes: string[] = [];
    client.createRun = async (_agentId, input) => {
      runModes.push(input.mode ?? '');
      return { id: `run-${runModes.length}`, agentId: 'agent-task', status: 'RUNNING' };
    };
    const planBody = '# Plan\n\n## Overview\n\nImplement feature.\n\nReady to build when you approve the plan.';
    client.getRun = async (_agentId, runId) => ({
      id: runId,
      agentId: 'agent-task',
      status: 'FINISHED',
      mode: 'plan',
      result: planBody,
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-plan-build');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      repo_url: 'https://github.com/coin-catcher/custom',
      graph_orchestration: {
        ...newGraphOrchestrationRun(undefined, 'orch-1', '2026-10-02T00:00:00.000Z'),
        status: 'running',
      },
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', {
      title: 'Work',
      output_type: 'code',
      initial_prompt: 'Go',
    });
    task.cursor_agent_id = 'agent-task';
    task.status = 'DOING';
    task.latest_run_id = 'run-plan';
    await repo.saveTask(task);
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'user',
      content: 'Plan this',
      run_id: 'run-plan',
      cursor_run_mode: 'plan',
      intent: 'chat',
      created_at: '2026-10-02T00:00:00.000Z',
    });
    await repo.saveMessage({
      message_id: 'm-asst',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'assistant',
      content: planBody,
      run_id: 'run-plan',
      intent: 'chat',
      created_at: '2026-10-02T00:00:01.000Z',
    });
    const page = await engine.listTaskMessages(task.task_id);
    expect(page.task.status).toBe('DOING');
    expect(runModes).toContain('agent');
    expect(page.messages.some((message) => message.content.includes('implement the plan'))).toBe(true);
  });

  it('executeChildren dispatches one child per orchestration advance', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    let tick = 0;
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => `task-${tick++}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'main',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const parent = await engine.createTask('p1', { title: 'Parent', output_type: 'code' });
    const left = await engine.createTask('p1', {
      title: 'Left',
      output_type: 'code',
      depends_on: parent.task_id,
      initial_prompt: 'Left go',
    });
    const right = await engine.createTask('p1', {
      title: 'Right',
      output_type: 'code',
      depends_on: parent.task_id,
      initial_prompt: 'Right go',
    });
    const started = await engine.executeChildren('p1', parent.task_id);
    expect(started.map((task) => task.task_id)).toEqual([left.task_id]);
    expect(client.prompts.length).toBe(1);
  });

  it('allows chat after Start Discovery without Execute', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
      discovery_session: {
        source_task_id: 'task-disc',
        mode: 'depth_first',
        phase: 'partition',
        active_graph_id: 'graph-1',
        active_graph_goal: 'Discovery',
        layer: 1,
      },
    });
    const task = await engine.createTask('p1', {
      title: 'Brainstorm feature',
      output_type: 'research',
      initial_prompt: 'Rough goal',
      node_kind: 'brainstorm',
    });
    task.task_id = 'task-disc';
    await repo.saveTask(task);
    await engine.generateLayeredTaskTasks('task-disc', 1, 'Start Discovery partition pass');
    const linked = await repo.getTask('task-disc');
    expect(linked?.cursor_agent_id).toBe('agent-1');
    expect(linked?.status).toBe('DOING');
    await expect(engine.sendTaskMessage('task-disc', 'approve 1')).resolves.toBeDefined();
  });

  it('persists DOING before createRun returns', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    client.createRun = async () => {
      const row = await repo.getTask('task-work');
      expect(row?.status).toBe('DOING');
      return { id: 'run-2', agentId: 'agent-task', status: 'RUNNING' };
    };
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', {
      title: 'Work',
      output_type: 'code',
      initial_prompt: 'Go',
    });
    task.task_id = 'task-work';
    task.cursor_agent_id = 'agent-task';
    task.status = 'REVIEW';
    await repo.saveTask(task);
    await engine.sendTaskMessage(task.task_id, 'Keep going');
    expect((await repo.getTask(task.task_id))?.status).toBe('DOING');
  });

  it('keeps task DOING while latest Cursor run is still running', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { title: 'Work', output_type: 'code', initial_prompt: 'Go' });
    task.cursor_agent_id = 'agent-task';
    task.status = 'DOING';
    task.latest_run_id = 'run-live';
    await repo.saveTask(task);
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'user',
      content: 'go',
      run_id: 'run-live',
      intent: 'feedback',
      created_at: '2026-10-02T00:00:00.000Z',
    });
    const page = await engine.listTaskMessages(task.task_id);
    expect(page.task.status).toBe('DOING');
  });

  it('does not pull REVIEW back to DOING while latest run is still running', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_agent_id: 'agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { title: 'Work', output_type: 'code', initial_prompt: 'Go' });
    task.cursor_agent_id = 'agent-task';
    task.status = 'REVIEW';
    task.latest_run_id = 'run-live';
    await repo.saveTask(task);
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'user',
      content: 'go',
      run_id: 'run-live',
      intent: 'feedback',
      created_at: '2026-10-02T00:00:00.000Z',
    });
    const page = await engine.listTaskMessages(task.task_id);
    expect(page.task.status).toBe('REVIEW');
  });

  it('moves task to REVIEW when latest run is FINISHED with assistant reply', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    client.getRun = async () => ({
      id: 'run-done',
      agentId: 'agent-task',
      status: 'FINISHED',
      result: 'Implemented the requested change.',
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { title: 'Work', output_type: 'code', initial_prompt: 'Go' });
    task.cursor_agent_id = 'agent-task';
    task.status = 'DOING';
    task.latest_run_id = 'run-done';
    await repo.saveTask(task);
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'user',
      content: 'go',
      run_id: 'run-done',
      intent: 'feedback',
      created_at: '2026-10-02T00:00:00.000Z',
    });
    await repo.saveMessage({
      message_id: 'm-asst',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'assistant',
      content: 'Implemented the requested change.',
      run_id: 'run-done',
      intent: 'feedback',
      created_at: '2026-10-02T00:00:01.000Z',
    });
    const page = await engine.listTaskMessages(task.task_id);
    expect(page.task.status).toBe('REVIEW');
    expect(page.latestAgentRun?.status).toBe('FINISHED');
  });

  it('moves DOING to REVIEW when FINISHED run has result but assistant row was missing', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    client.getRun = async () => ({
      id: 'run-done',
      agentId: 'agent-task',
      status: 'FINISHED',
      result: 'All changes are committed.',
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { title: 'Work', output_type: 'code', initial_prompt: 'Go' });
    task.cursor_agent_id = 'agent-task';
    task.status = 'DOING';
    task.latest_run_id = 'run-done';
    await repo.saveTask(task);
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'user',
      content: 'go',
      run_id: 'run-done',
      intent: 'feedback',
      created_at: '2026-10-02T00:00:00.000Z',
    });
    const page = await engine.listTaskMessages(task.task_id);
    expect(page.task.status).toBe('REVIEW');
    expect(page.messages.some((message) => message.role === 'assistant' && message.run_id === 'run-done')).toBe(true);
  });

  it('does not repeat approve-merge chat when agent sync runs again on REVIEW', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    const approveText = 'Approved. Merging pull request into the base branch.';
    client.listRuns = async () => [{
      id: 'run-done',
      agentId: 'agent-task',
      status: 'FINISHED',
      result: `Done.\n${NO_HUMAN_REVIEW_NEEDED_SENTINEL}`,
    }];
    client.getRun = async () => ({
      id: 'run-done',
      agentId: 'agent-task',
      status: 'FINISHED',
      result: `Done.\n${NO_HUMAN_REVIEW_NEEDED_SENTINEL}`,
      git: { branches: [{ branch: 'cursor/task-1' }] },
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      github_pat: 'ghp_test',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'develop',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { title: 'Work', output_type: 'code', initial_prompt: 'Go' });
    task.cursor_agent_id = 'agent-task';
    task.status = 'DOING';
    task.latest_run_id = 'run-done';
    await repo.saveTask(task);
    await repo.saveCodeOutput({
      task_id: task.task_id,
      repo: 'https://github.com/coin-catcher/custom',
      branch: 'cursor/task-1',
      pr_message: 'Work',
      pr_link: '',
    });
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'user',
      content: 'go',
      run_id: 'run-done',
      intent: 'feedback',
      created_at: '2026-10-02T00:00:00.000Z',
    });
    await repo.saveMessage({
      message_id: 'm-asst',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'assistant',
      content: `Done.\n${NO_HUMAN_REVIEW_NEEDED_SENTINEL}`,
      run_id: 'run-done',
      intent: 'feedback',
      created_at: '2026-10-02T00:00:01.000Z',
    });
    const first = await engine.listTaskMessages(task.task_id);
    const afterFirst = first.messages.filter((message) => message.content === approveText).length;
    expect(afterFirst).toBe(1);
    const second = await engine.listTaskMessages(task.task_id);
    const afterSecond = second.messages.filter((message) => message.content === approveText).length;
    expect(afterSecond).toBe(afterFirst);
  });

  it('auto-completes to DONE when NO_HUMAN_REVIEW_NEEDED and task branch matches Source', async () => {
    vi.stubGlobal('fetch', vi.fn(async (target: string) => {
      if (target.includes('/compare/')) {
        return new Response(JSON.stringify({
          ahead_by: 0,
          behind_by: 0,
          status: 'identical',
          commits: [],
        }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    }));
    const repo = new MemoryRepository();
    const client = cursor();
    client.getRun = async () => ({
      id: 'run-done',
      agentId: 'agent-task',
      status: 'FINISHED',
      result: `Acknowledged.\n${NO_HUMAN_REVIEW_NEEDED_SENTINEL}`,
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      github_pat: 'ghp_test',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'develop',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { title: 'Work', output_type: 'code', initial_prompt: 'Go' });
    task.cursor_agent_id = 'agent-task';
    task.status = 'DOING';
    task.latest_run_id = 'run-done';
    await repo.saveTask(task);
    await repo.saveCodeOutput({
      task_id: task.task_id,
      repo: 'https://github.com/coin-catcher/custom',
      branch: 'cursor/task-1',
      pr_message: 'Work',
      pr_link: '',
    });
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'user',
      content: 'confirm no review needed',
      run_id: 'run-done',
      intent: 'feedback',
      created_at: '2026-10-02T00:00:00.000Z',
    });
    await repo.saveMessage({
      message_id: 'm-asst',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'assistant',
      content: `Done.\n${NO_HUMAN_REVIEW_NEEDED_SENTINEL}`,
      run_id: 'run-done',
      intent: 'feedback',
      created_at: '2026-10-02T00:00:01.000Z',
    });
    const page = await engine.listTaskMessages(task.task_id);
    expect(page.task.status).toBe('DONE');
    vi.unstubAllGlobals();
  });

  it('marks a task DOING when chat feedback is sent', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', {
      title: 'Work',
      output_type: 'code',
      initial_prompt: 'Go',
    });
    task.cursor_agent_id = 'agent-task';
    task.status = 'TODO';
    await repo.saveTask(task);
    await engine.sendTaskMessage(task.task_id, 'Keep going');
    expect((await repo.getTask(task.task_id))?.status).toBe('DOING');
  });

  it('marks a DONE task DOING when chat feedback is sent', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', {
      title: 'Work',
      output_type: 'code',
      initial_prompt: 'Go',
    });
    task.cursor_agent_id = 'agent-task';
    task.status = 'DONE';
    await repo.saveTask(task);
    await engine.sendTaskMessage(task.task_id, 'Continue the design discussion');
    expect((await repo.getTask(task.task_id))?.status).toBe('DOING');
  });

  it('imports Cursor replies for DONE tasks with unanswered runs', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    client.listRuns = async () => [{
      id: 'run-done-chat',
      agentId: 'agent-task',
      status: 'FINISHED',
      result: 'Follow-up answer from the Cursor agent.',
    }];
    client.getRun = async (_agentId, runId) => ({
      id: runId,
      agentId: 'agent-task',
      status: 'FINISHED',
      result: 'Follow-up answer from the Cursor agent.',
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', {
      title: 'Work',
      output_type: 'code',
      initial_prompt: 'Go',
    });
    task.cursor_agent_id = 'agent-task';
    task.status = 'DONE';
    task.latest_run_id = 'run-done-chat';
    await repo.saveTask(task);
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'user',
      content: 'One more question',
      run_id: 'run-done-chat',
      intent: 'feedback',
      created_at: '2026-10-02T00:00:00.000Z',
    });
    const page = await engine.listTaskMessages(task.task_id);
    expect(page.messages.some((message) => (
      message.role === 'assistant'
      && message.content.includes('Follow-up answer')
    ))).toBe(true);
  });

  it('imports assistant text from stream when getRun has no result', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    const streamed = 'Streamed final reply from SSE with enough body for import.';
    client.listRuns = async () => [{
      id: 'run-stream',
      agentId: 'agent-task',
      status: 'FINISHED',
    }];
    client.getRun = async (_agentId, runId) => ({
      id: runId,
      agentId: 'agent-task',
      status: 'FINISHED',
    });
    client.streamRunText = async () => streamed;
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', {
      title: 'Work',
      output_type: 'code',
      initial_prompt: 'Go',
    });
    task.cursor_agent_id = 'agent-task';
    task.status = 'DOING';
    task.latest_run_id = 'run-stream';
    await repo.saveTask(task);
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'task',
      project_id: 'p1',
      task_id: task.task_id,
      role: 'user',
      content: 'Continue',
      run_id: 'run-stream',
      intent: 'feedback',
      created_at: '2026-10-02T00:00:00.000Z',
    });
    const page = await engine.listTaskMessages(task.task_id);
    expect(page.messages.some((message) => message.role === 'assistant' && message.content === streamed)).toBe(true);
  });

  it('does not set project working branch to Source after a version bump run', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    client.listRuns = async () => [{
      id: 'run-version',
      agentId: 'agent-1',
      status: 'FINISHED',
      result: 'Pushed to develop',
    }];
    client.getRun = async () => ({
      id: 'run-version',
      agentId: 'agent-1',
      status: 'FINISHED',
      result: 'branch name: develop',
      git: { branches: [{ branch: 'develop' }, { branch: 'cursor/mindmap-task-interactions-3ef6' }] },
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-09T12:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      status: 'DOING',
      latest_run_id: 'run-version',
      release_version_branch: 'cursor/mindmap-task-interactions-3ef6',
      github_pat: 'ghp_test',
      repo_url: 'https://github.com/coin-catcher/custom',
      release_source_ref: 'develop',
      created_at: '2026-10-09T00:00:00.000Z',
      updated_at: '2026-10-09T00:00:00.000Z',
    });
    await repo.saveMessage({
      message_id: 'm-user-bump',
      scope: 'project',
      project_id: 'p1',
      role: 'user',
      content: 'bump version',
      created_at: '2026-10-09T00:00:00.000Z',
      run_id: 'run-version',
      intent: 'release_version_bump',
    });
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/compare/') && url.includes('cursor/mindmap')) {
        return new Response(JSON.stringify({ ahead_by: 1, behind_by: 0, commits: [] }), { status: 200 });
      }
      if (url.includes('/compare/') && url.includes('develop')) {
        return new Response(JSON.stringify({ ahead_by: 0, behind_by: 0, commits: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const page = await engine.listProjectMessages('p1');
    expect(page.project?.release_version_branch).toBe('cursor/mindmap-task-interactions-3ef6');
    expect(page.project?.release_version_branch).not.toBe('develop');
    vi.unstubAllGlobals();
  });

  it('moves a DOING project to REVIEW after a version bump agent run', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    client.listRuns = async () => [{
      id: 'run-version',
      agentId: 'agent-1',
      status: 'FINISHED',
      result: 'Branch name: cursor/release-1.0.13',
    }];
    client.getRun = async () => ({
      id: 'run-version',
      agentId: 'agent-1',
      status: 'FINISHED',
      result: 'Branch name: cursor/release-1.0.13',
      git: { branches: [{ branch: 'cursor/release-1.0.13' }] },
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-09T12:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      status: 'DOING',
      latest_run_id: 'run-version',
      github_pat: 'ghp_test',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'develop',
      created_at: '2026-10-09T00:00:00.000Z',
      updated_at: '2026-10-09T00:00:00.000Z',
    });
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'project',
      project_id: 'p1',
      role: 'user',
      content: 'bump version',
      created_at: '2026-10-09T00:00:00.000Z',
      run_id: 'run-version',
      intent: 'release_version_bump',
    });
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/compare/')) {
        return new Response(JSON.stringify({ ahead_by: 1, commits: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const page = await engine.listProjectMessages('p1');
    expect(page.project?.status).toBe('REVIEW');
    expect(page.project?.release_version_branch).toBe('cursor/release-1.0.13');
    vi.unstubAllGlobals();
  });

  it('approves project release using cursor branch when stored working branch equals Source', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    client.listRuns = async () => [];
    client.getRun = async () => ({
      id: 'run-version',
      agentId: 'agent-1',
      status: 'FINISHED',
      git: { branches: [{ branch: 'cursor/mindmap-task-interactions-3ef6' }] },
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-09T12:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      status: 'REVIEW',
      release_version_branch: 'develop',
      latest_run_id: 'run-version',
      release_source_ref: 'develop',
      github_pat: 'ghp_test',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'develop',
      created_at: '2026-10-09T00:00:00.000Z',
      updated_at: '2026-10-09T00:00:00.000Z',
    });
    const fetchMock = vi.fn(async (target: string, init?: RequestInit) => {
      if (target.includes('/compare/') && target.includes('cursor/mindmap-task-interactions-3ef6')) {
        return new Response(JSON.stringify({
          ahead_by: 1,
          behind_by: 0,
          status: 'ahead',
          commits: [{ sha: 'abc', commit: { message: 'bump' } }],
        }), { status: 200 });
      }
      if (target.includes('/compare/') && target.includes('develop')) {
        return new Response(JSON.stringify({ ahead_by: 0, behind_by: 0, status: 'identical', commits: [] }), { status: 200 });
      }
      if (target.includes('/branches/')) {
        return new Response(JSON.stringify({ commit: { sha: 'sha' } }), { status: 200 });
      }
      if (target.includes('/pulls/99') && !target.includes('merge') && !target.includes('update')) {
        return new Response(JSON.stringify({ mergeable: true, mergeable_state: 'clean' }), { status: 200 });
      }
      if (target.includes('/pulls') && init?.method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { head?: string };
        expect(body.head).toBe('cursor/mindmap-task-interactions-3ef6');
        return new Response(JSON.stringify({ number: 99, html_url: 'https://github.com/pr/99' }), { status: 201 });
      }
      if (target.includes('/merge')) {
        return new Response(JSON.stringify({ merged: true }), { status: 200 });
      }
      if (target.includes('/pulls?')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const updated = await engine.approveProjectRelease('p1');
    expect(updated.status).toBe('DONE');
    vi.unstubAllGlobals();
  });

  it('approves project release using configured project working branch', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    client.listRuns = async () => [{
      id: 'run-version',
      agentId: 'agent-1',
      status: 'FINISHED',
    }];
    client.getRun = async () => ({
      id: 'run-version',
      agentId: 'agent-1',
      status: 'FINISHED',
      git: { branches: [{ branch: 'cursor/mindmap-task-interactions-3ef6' }] },
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-09T12:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      status: 'REVIEW',
      release_version_branch: 'cursor/mindmap-task-interactions-3ef6',
      release_source_ref: 'develop',
      github_pat: 'ghp_test',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'develop',
      created_at: '2026-10-09T00:00:00.000Z',
      updated_at: '2026-10-09T00:00:00.000Z',
    });
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const target = String(url);
      if (target.includes('/compare/') && target.includes('cursor/mindmap-task-interactions-3ef6')) {
        return new Response(JSON.stringify({
          ahead_by: 1,
          behind_by: 0,
          status: 'ahead',
          commits: [{ sha: 'abc', commit: { message: 'bump' } }],
        }), { status: 200 });
      }
      if (target.includes('/branches/')) {
        return new Response(JSON.stringify({ commit: { sha: 'sha' } }), { status: 200 });
      }
      if (target.includes('/pulls/99') && !target.includes('merge') && !target.includes('update')) {
        return new Response(JSON.stringify({ mergeable: true, mergeable_state: 'clean' }), { status: 200 });
      }
      if (target.includes('/pulls') && init?.method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { head?: string };
        expect(body.head).toBe('cursor/mindmap-task-interactions-3ef6');
        return new Response(JSON.stringify({ number: 99, html_url: 'https://github.com/pr/99' }), { status: 201 });
      }
      if (target.includes('/merge')) {
        return new Response(JSON.stringify({ merged: true }), { status: 200 });
      }
      if (target.includes('/pulls?')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const updated = await engine.approveProjectRelease('p1');
    expect(updated.status).toBe('DONE');
    expect(updated.release_version_branch).toBe('cursor/mindmap-task-interactions-3ef6');
    vi.unstubAllGlobals();
  });

  it('approves project release after GitHub pre-sync when working was behind source', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    client.listRuns = async () => [];
    client.getRun = async () => ({
      id: 'run-version',
      agentId: 'agent-1',
      status: 'FINISHED',
      git: { branches: [{ branch: 'cursor/mindmap-task-interactions-3ef6' }] },
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-09T12:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      status: 'REVIEW',
      release_version_branch: 'cursor/mindmap-task-interactions-3ef6',
      release_source_ref: 'develop',
      github_pat: 'ghp_test',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-09T00:00:00.000Z',
      updated_at: '2026-10-09T00:00:00.000Z',
    });
    let compareCalls = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const target = String(url);
      if (target.includes('/compare/') && target.includes('cursor/mindmap')) {
        compareCalls += 1;
        if (compareCalls <= 2) {
          return new Response(JSON.stringify({
            ahead_by: 1,
            behind_by: 4,
            status: 'diverged',
            commits: [{ sha: 'abc', commit: { message: 'bump' } }],
          }), { status: 200 });
        }
        return new Response(JSON.stringify({
          ahead_by: 2,
          behind_by: 0,
          status: 'ahead',
          commits: [{ sha: 'abc', commit: { message: 'bump' } }, { sha: 'def', commit: { message: 'merge develop' } }],
        }), { status: 200 });
      }
      if (target.endsWith('/merges') && init?.method === 'POST') {
        return new Response(JSON.stringify({ merged: true }), { status: 201 });
      }
      if (target.includes('/branches/')) {
        return new Response(JSON.stringify({ commit: { sha: 'sha' } }), { status: 200 });
      }
      if (target.includes('/pulls/99') && !target.includes('merge') && !target.includes('update')) {
        return new Response(JSON.stringify({ mergeable: true, mergeable_state: 'clean' }), { status: 200 });
      }
      if (target.includes('/pulls') && init?.method === 'POST') {
        return new Response(JSON.stringify({ number: 99, html_url: 'https://github.com/pr/99' }), { status: 201 });
      }
      if (target.includes('/merge')) {
        return new Response(JSON.stringify({ merged: true }), { status: 200 });
      }
      if (target.includes('/pulls?')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const updated = await engine.approveProjectRelease('p1');
    expect(updated.status).toBe('DONE');
    expect(compareCalls).toBeGreaterThanOrEqual(2);
    vi.unstubAllGlobals();
  });

  it('dispatches project agent when ahead 0 and behind source on approve (row C)', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    const prompts: string[] = [];
    client.createRun = async (_agentId, input) => {
      prompts.push(input.text);
      return { id: 'run-sync', agentId: 'agent-1', status: 'RUNNING' };
    };
    const engine = new LocalEngine(repo, client, () => '2026-10-09T12:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      status: 'REVIEW',
      release_version_branch: 'cursor/mindmap-task-interactions-3ef6',
      release_source_ref: 'develop',
      github_pat: 'ghp_test',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-09T00:00:00.000Z',
      updated_at: '2026-10-09T00:00:00.000Z',
    });
    let compareCalls = 0;
    const fetchMock = vi.fn(async (target: string, init?: RequestInit) => {
      if (target.includes('/compare/') && target.includes('cursor/mindmap')) {
        compareCalls += 1;
        return new Response(JSON.stringify({
          ahead_by: 0,
          behind_by: 8,
          status: 'behind',
          commits: [],
        }), { status: 200 });
      }
      if (target.endsWith('/merges') && init?.method === 'POST') {
        return new Response(JSON.stringify({ message: 'merge conflict' }), { status: 409 });
      }
      if (target.includes('/branches/')) {
        return new Response(JSON.stringify({ commit: { sha: 'sha' } }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const { BRANCH_SYNC_AGENT_SENTINEL } = await import('../core/github-client');
    await expect(engine.approveProjectRelease('p1')).rejects.toThrow(new RegExp(BRANCH_SYNC_AGENT_SENTINEL));
    expect(prompts.length).toBeGreaterThan(0);
    expect(compareCalls).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it('dispatches project agent sync when working branch is behind source on approve', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    const prompts: string[] = [];
    client.createRun = async (_agentId, input) => {
      prompts.push(input.text);
      return { id: 'run-sync', agentId: 'agent-1', status: 'RUNNING' };
    };
    const engine = new LocalEngine(repo, client, () => '2026-10-09T12:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      status: 'REVIEW',
      release_version_branch: 'cursor/mindmap-task-interactions-3ef6',
      release_source_ref: 'develop',
      github_pat: 'ghp_test',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-09T00:00:00.000Z',
      updated_at: '2026-10-09T00:00:00.000Z',
    });
    const fetchMock = vi.fn(async (target: string, init?: RequestInit) => {
      if (target.includes('/compare/') && target.includes('cursor/mindmap')) {
        return new Response(JSON.stringify({
          ahead_by: 1,
          behind_by: 2,
          status: 'diverged',
          commits: [{ sha: 'abc', commit: { message: 'bump' } }],
        }), { status: 200 });
      }
      if (target.endsWith('/merges') && init?.method === 'POST') {
        return new Response(JSON.stringify({ merged: true }), { status: 201 });
      }
      if (target.includes('/branches/')) {
        return new Response(JSON.stringify({ commit: { sha: 'sha' } }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const { BRANCH_SYNC_AGENT_SENTINEL } = await import('../core/github-client');
    await expect(engine.approveProjectRelease('p1')).rejects.toThrow(new RegExp(BRANCH_SYNC_AGENT_SENTINEL));
    expect(prompts.some((text) => text.includes('merge conflicts') || text.includes('Merge the latest'))).toBe(true);
    expect(await repo.getProject('p1')).toMatchObject({ status: 'REVIEW' });
    vi.unstubAllGlobals();
  });

  it('moves a DOING root project to REVIEW after a normal agent run', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    client.listRuns = async () => [{
      id: 'run-chat',
      agentId: 'agent-1',
      status: 'FINISHED',
      result: 'Here is the updated plan.',
    }];
    client.getRun = async () => ({
      id: 'run-chat',
      agentId: 'agent-1',
      status: 'FINISHED',
      result: 'Here is the updated plan.',
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-09T12:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      status: 'DOING',
      latest_run_id: 'run-chat',
      created_at: '2026-10-09T00:00:00.000Z',
      updated_at: '2026-10-09T00:00:00.000Z',
    });
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'project',
      project_id: 'p1',
      role: 'user',
      content: 'Continue planning',
      created_at: '2026-10-09T00:00:00.000Z',
      run_id: 'run-chat',
      intent: 'chat',
    });
    const page = await engine.listProjectMessages('p1');
    expect(page.project?.status).toBe('REVIEW');
  });

  it('marks the root project DOING when project chat is sent', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      cursor_agent_id: 'agent-1',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    await engine.sendProjectMessage('p1', 'Continue planning');
    expect((await repo.getProject('p1'))?.status).toBe('DOING');
  });

  it('moves a DOING task to REVIEW when the agent run finishes', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    client.listRuns = async () => [{
      id: 'run-1',
      agentId: 'agent-1',
      status: 'FINISHED',
      result: 'Done.',
    }];
    client.getRun = async () => ({
      id: 'run-1',
      agentId: 'agent-1',
      status: 'FINISHED',
      result: 'Done.',
    });
    const engine = new LocalEngine(repo, client, () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    await repo.saveTask({
      task_id: 't1',
      project_id: 'p1',
      title: 'Work',
      prompt: '',
      dependencies: [],
      status: 'DOING',
      output_type: 'code',
      order: 0,
      cursor_agent_id: 'agent-1',
      latest_run_id: 'run-1',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    await repo.saveMessage({
      message_id: 'm-user',
      scope: 'task',
      project_id: 'p1',
      task_id: 't1',
      role: 'user',
      content: 'Go',
      created_at: '2026-10-02T00:00:00.000Z',
      run_id: 'run-1',
      intent: 'chat',
    });
    const page = await engine.listTaskMessages('t1');
    expect(page.task.status).toBe('REVIEW');
    expect(page.messages.some((message) => message.role === 'assistant')).toBe(true);
  });

  it('routes bound research tasks to a non-Cursor library agent', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    const engine = new LocalEngine(repo, client, () => '2026-10-09T12:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      created_at: '2026-10-09T00:00:00.000Z',
      updated_at: '2026-10-09T00:00:00.000Z',
    });
    const openAiAgent: import('../core/models').ProjectAgent = {
      agent_id: 'research-openai',
      kind: 'research',
      type: 'OpenAI',
      name: 'OpenAI Research',
      url: 'https://api.openai.com/v1',
      api_key: 'sk-test',
      options: { model: 'gpt-4.1-mini' },
      created_at: '2026-10-09T00:00:00.000Z',
      updated_at: '2026-10-09T00:00:00.000Z',
    };
    await repo.saveProjectAgents('p1', [openAiAgent]);
    const task = await engine.createTask('p1', {
      title: 'Research',
      output_type: 'research',
      initial_prompt: 'Summarize options',
    });
    task.research_agent_id = openAiAgent.agent_id;
    await repo.saveTask(task);

    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: 'Here are the findings.' } }],
      usage: { total_tokens: 42 },
    }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    await engine.executeTask(task.task_id);
    expect(client.prompts.length).toBe(0);
    expect(fetchMock).toHaveBeenCalled();
    expect((await repo.getTask(task.task_id))?.status).toBe('REVIEW');
    const messages = await repo.listTaskMessages(task.task_id);
    expect(messages.some((message) => message.role === 'assistant' && message.content.includes('findings'))).toBe(true);
    const ledger = await repo.getAgentUsageLedger('p1');
    expect(ledger[openAiAgent.agent_id]?.requests_period).toBe(1);
    vi.unstubAllGlobals();
  });

  it('forceStartGraphRecovery from git loads task_graphs.json before interactive recovery', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    const project: Project = {
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      repo_url: 'https://github.com/coin-catcher/custom',
      release_source_ref: 'develop',
      task_graphs_format_version: 2,
      task_graph_edges: [],
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    };
    await repo.saveProject(project);
    const parent: ProjectTask = {
      project_id: 'p1',
      task_id: 'parent-1',
      title: 'Parent',
      output_type: 'code',
      status: 'TODO',
      order: 0,
      node_kind: 'task',
      lifecycle_phase: 'build',
      dependencies: [],
      initial_prompt: 'p',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    };
    const child: ProjectTask = {
      project_id: 'p1',
      task_id: 'child-1',
      title: 'Child',
      output_type: 'code',
      status: 'TODO',
      order: 1,
      node_kind: 'task',
      lifecycle_phase: 'build',
      dependencies: [],
      initial_prompt: 'c',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    };
    await repo.saveTask(parent);
    await repo.saveTask(child);
    const edge = {
      edge_id: 'tree:parent-1->child-1',
      from_task_id: 'parent-1',
      to_task_id: 'child-1',
      kind: 'tree' as const,
    };
    const doc = buildTaskGraphsDocument(project, [parent, child]);
    doc.task_graph_edges = [edge];
    const gitPath = battleplanTaskGraphsGitRelativePath('p1');
    await repo.writeGitMirrorFile('p1', gitPath, JSON.stringify(doc));
    const next = await engine.forceStartGraphRecovery('p1', { source: 'git' });
    expect(next.graph_recovery_session?.active).toBe(true);
    expect(
      next.graph_recovery_session?.source_edge_pool?.some((row) => row.edge_id === edge.edge_id),
    ).toBe(true);
    const savedChild = await repo.getTask('child-1');
    expect(savedChild?.dependencies).toEqual([]);
    const savedParent = await repo.getTask('parent-1');
    expect(savedParent?.dependencies).toContain('child-1');
  });

  it('blocks execution for abandoned tasks', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursor(), () => '2026-10-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
    });
    const task = await engine.createTask('p1', { title: 'Work', output_type: 'code', initial_prompt: 'Go' });
    await engine.transition('p1', task.task_id, 'ABANDONED', true);
    await expect(engine.executeTask(task.task_id)).rejects.toThrow(/abandoned/i);
  });

  it('updateProjectTaskGraph reparents via tree edges and legacy fields', async () => {
    const repo = new MemoryRepository();
    let tick = 0;
    const engine = new LocalEngine(
      repo,
      cursor(),
      () => '2026-10-02T00:00:00.000Z',
      () => `task-${tick++}`,
    );
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      created_at: '2026-10-02T00:00:00.000Z',
      updated_at: '2026-10-02T00:00:00.000Z',
      task_graph_edges: [],
    });
    const parentA = await engine.createTask('p1', { title: 'A', output_type: 'code' });
    const parentB = await engine.createTask('p1', { title: 'B', output_type: 'code' });
    const child = await engine.createTask('p1', { title: 'T', output_type: 'code' });
    const baseline = [
      {
        edge_id: `tree:${parentA.task_id}->${child.task_id}`,
        from_task_id: parentA.task_id,
        to_task_id: child.task_id,
        kind: 'tree' as const,
      },
    ];
    await engine.updateProjectTaskGraph('p1', baseline);
    let savedChild = await repo.getTask(child.task_id);
    let savedA = await repo.getTask(parentA.task_id);
    expect(savedA?.dependencies).toContain(child.task_id);

    const reparented = [
      {
        edge_id: `tree:${parentB.task_id}->${child.task_id}`,
        from_task_id: parentB.task_id,
        to_task_id: child.task_id,
        kind: 'tree' as const,
      },
    ];
    await engine.updateProjectTaskGraph('p1', reparented);
    savedA = await repo.getTask(parentA.task_id);
    savedChild = await repo.getTask(child.task_id);
    const savedB = await repo.getTask(parentB.task_id);
    expect(savedB?.dependencies).toContain(child.task_id);
    expect(savedA?.dependencies).not.toContain(child.task_id);
    expect(savedChild?.dependencies).not.toContain(parentA.task_id);
  });
});
