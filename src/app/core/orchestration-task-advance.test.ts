import { describe, expect, it } from 'vitest';
import { NO_HUMAN_REVIEW_NEEDED_SENTINEL } from './agent-run-response';
import { orchestrationAutoApproveAssistant } from './orchestration-task-advance';
import type { ChatMessage } from './models';

function assistant(taskId: string, runId: string, content: string): ChatMessage {
  return {
    message_id: `m-${runId}`,
    scope: 'task',
    project_id: 'p1',
    task_id: taskId,
    role: 'assistant',
    content,
    run_id: runId,
    intent: 'chat',
    created_at: 't',
  };
}

describe('orchestrationAutoApproveAssistant', () => {
  const taskId = 't1';

  it('prefers latest run when it declares no human review', () => {
    const messages = [
      assistant(taskId, 'run-old', `Older summary.\n${NO_HUMAN_REVIEW_NEEDED_SENTINEL}`),
      assistant(taskId, 'run-new', 'Still working…'),
    ];
    expect(orchestrationAutoApproveAssistant(messages, taskId, 'run-new')?.run_id).toBe('run-old');
  });

  it('uses latest run assistant when it has the sentinel', () => {
    const messages = [
      assistant(taskId, 'run-new', `Done.\n${NO_HUMAN_REVIEW_NEEDED_SENTINEL}`),
    ];
    expect(orchestrationAutoApproveAssistant(messages, taskId, 'run-new')?.run_id).toBe('run-new');
  });
});