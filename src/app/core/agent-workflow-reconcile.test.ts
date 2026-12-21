import { describe, expect, it } from 'vitest';
import { planTaskWorkflowReconcile } from './agent-workflow-reconcile';

describe('planTaskWorkflowReconcile', () => {
  it('promotes only TODO to DOING while run is non-terminal', () => {
    expect(planTaskWorkflowReconcile({
      status: 'TODO',
      runStatus: 'RUNNING',
      terminalReply: false,
    })).toBe('promote_todo_to_doing');
    expect(planTaskWorkflowReconcile({
      status: 'REVIEW',
      runStatus: 'RUNNING',
      terminalReply: false,
    })).toBe('none');
    expect(planTaskWorkflowReconcile({
      status: 'DONE',
      runStatus: 'RUNNING',
      terminalReply: false,
    })).toBe('none');
  });

  it('does not downgrade REVIEW when run is terminal but reply is not ready', () => {
    expect(planTaskWorkflowReconcile({
      status: 'REVIEW',
      runStatus: 'FINISHED',
      terminalReply: false,
    })).toBe('none');
  });

  it('applies finished run only from DOING', () => {
    expect(planTaskWorkflowReconcile({
      status: 'DOING',
      runStatus: 'FINISHED',
      terminalReply: true,
    })).toBe('apply_finished_run');
    expect(planTaskWorkflowReconcile({
      status: 'REVIEW',
      runStatus: 'FINISHED',
      terminalReply: true,
    })).toBe('none');
  });
});