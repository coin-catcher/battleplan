import { describe, expect, it } from 'vitest';
import type { ProjectTask } from './models';
import {
  coalesceCachedTaskStatus,
  cloneProjectTask,
  shouldCoalesceInboundTaskStatus,
  taskChatAwaitingWorkflowReply,
} from './task-status-coalesce';
import type { ChatMessage } from './models';

function task(overrides: Partial<ProjectTask> = {}): ProjectTask {
  return {
    task_id: 't1',
    project_id: 'p1',
    title: 'Task',
    prompt: '',
    dependencies: [],
    status: 'TODO',
    output_type: 'code',
    order: 0,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('task-status-coalesce', () => {
  it('preserves DOING when cache says DONE but background poll is active', () => {
    const live = task({ status: 'DOING', cursor_agent_id: 'a1', latest_run_id: 'r1' });
    const cached = task({ status: 'DONE' });
    const merged = coalesceCachedTaskStatus(live, cached, true);
    expect(merged.status).toBe('DOING');
    expect(merged.latest_run_id).toBe('r1');
  });

  it('prefers farther-along workflow status when poll is inactive', () => {
    const live = task({ status: 'DOING', cursor_agent_id: 'a1' });
    const cached = task({ status: 'DONE' });
    expect(coalesceCachedTaskStatus(live, cached, false).status).toBe('DONE');
  });

  it('does not let stale cache TODO replace live DONE on task open', () => {
    const live = task({ status: 'DONE', latest_run_id: 'r-done' });
    const cached = task({ status: 'TODO' });
    const merged = coalesceCachedTaskStatus(live, cached, false);
    expect(merged.status).toBe('DONE');
    expect(merged.latest_run_id).toBe('r-done');
  });

  it('detects unanswered workflow reply on latest run', () => {
    const messages: ChatMessage[] = [
      {
        message_id: 'u1',
        scope: 'task',
        project_id: 'p1',
        task_id: 't1',
        role: 'user',
        content: 'go',
        run_id: 'r1',
        intent: 'feedback',
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ];
    expect(taskChatAwaitingWorkflowReply(messages, 't1', 'r1')).toBe(true);
  });

  it('accepts engine REVIEW when latest run is FINISHED even if live is optimistic DOING', () => {
    const live = task({ status: 'DOING', cursor_agent_id: 'a1', latest_run_id: 'r1' });
    const inbound = task({ status: 'REVIEW' });
    const messages: ChatMessage[] = [
      {
        message_id: 'u1',
        scope: 'task',
        project_id: 'p1',
        task_id: 't1',
        role: 'user',
        content: 'go',
        run_id: 'r1',
        intent: 'feedback',
        created_at: '2026-01-01T00:00:00.000Z',
      },
      {
        message_id: 'a1',
        scope: 'task',
        project_id: 'p1',
        task_id: 't1',
        role: 'assistant',
        content: 'Summary of work.',
        run_id: 'r1',
        intent: 'feedback',
        created_at: '2026-01-01T00:00:01.000Z',
      },
    ];
    expect(shouldCoalesceInboundTaskStatus(
      live,
      inbound,
      messages,
      true,
      { status: 'FINISHED', result: 'Summary of work.' },
    )).toBe(false);
  });

  it('accepts engine REVIEW when assistant reply is substantive', () => {
    const live = task({ status: 'DOING', cursor_agent_id: 'a1', latest_run_id: 'r1' });
    const inbound = task({ status: 'REVIEW' });
    const messages: ChatMessage[] = [
      {
        message_id: 'u1',
        scope: 'task',
        project_id: 'p1',
        task_id: 't1',
        role: 'user',
        content: 'go',
        run_id: 'r1',
        intent: 'feedback',
        created_at: '2026-01-01T00:00:00.000Z',
      },
      {
        message_id: 'a1',
        scope: 'task',
        project_id: 'p1',
        task_id: 't1',
        role: 'assistant',
        content: 'Done. Updated the module and added tests.',
        run_id: 'r1',
        intent: 'feedback',
        created_at: '2026-01-01T00:00:01.000Z',
      },
    ];
    expect(shouldCoalesceInboundTaskStatus(live, inbound, messages, true)).toBe(false);
    expect(coalesceCachedTaskStatus(live, inbound, false).status).toBe('REVIEW');
  });

  it('coalesces when awaiting workflow reply even before background poll registers', () => {
    const live = task({ status: 'DOING', cursor_agent_id: 'a1', latest_run_id: 'r1' });
    const inbound = task({ status: 'REVIEW' });
    const messages: ChatMessage[] = [
      {
        message_id: 'u1',
        scope: 'task',
        project_id: 'p1',
        task_id: 't1',
        role: 'user',
        content: 'go',
        run_id: 'r1',
        intent: 'feedback',
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ];
    expect(shouldCoalesceInboundTaskStatus(live, inbound, messages, false)).toBe(true);
  });

  it('cloneProjectTask copies dependency arrays', () => {
    const original = task({ dependencies: ['x'] });
    const copy = cloneProjectTask(original);
    copy.dependencies.push('y');
    expect(original.dependencies).toEqual(['x']);
  });
});
