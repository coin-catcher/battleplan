import { describe, expect, it } from 'vitest';
import {
  CLICK_PATH_FORBIDDEN_CHANNELS,
  IPC_PAYLOAD_FAIL_BYTES,
  MAX_IPC_CALLS_PER_USER_ACTION,
  serializedPayloadBytes,
} from './ipc-perf-budgets';
import { MemoryRepository } from '../data/local-engine.test';
import type { ProjectTask } from './models';

function task(id: string, projectId: string): ProjectTask {
  return {
    task_id: id,
    project_id: projectId,
    title: id,
    prompt: 'work',
    dependencies: [],
    status: 'TODO',
    output_type: 'code',
    order: 0,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };
}

describe('ipc perf contract (H6–H9)', () => {
  it('keeps listTasks payload under fail budget for a 40-task fixture', async () => {
    const repo = new MemoryRepository();
    const project = {
      project_id: 'p1',
      title: 'p1',
      initial_prompt: 'x',
      cursor_chat_link: '',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };
    await repo.saveProject(project);
    const tasks = Array.from({ length: 40 }, (_, i) => task(`t${i}`, 'p1'));
    await repo.saveTasks(tasks);
    const listed = await repo.listTasks('p1');
    expect(listed).toHaveLength(40);
    expect(serializedPayloadBytes(listed)).toBeLessThan(IPC_PAYLOAD_FAIL_BYTES);
  });

  it('documents click-path forbidden channels (H7)', () => {
    expect(CLICK_PATH_FORBIDDEN_CHANNELS.has('repo:saveProject')).toBe(true);
    expect(CLICK_PATH_FORBIDDEN_CHANNELS.has('repo:listTasks')).toBe(false);
  });

  it('enforces bounded IPC catalog for project open (H9)', () => {
    const projectOpenChannels = [
      'repo:listProjects',
      'repo:getProject',
      'repo:listTasks',
      'repo:getProjectUiState',
      'repo:readTaskGraphsDocument',
      'repo:readDecisionLedgerDocument',
    ];
    expect(projectOpenChannels.length).toBeLessThanOrEqual(MAX_IPC_CALLS_PER_USER_ACTION);
  });
});