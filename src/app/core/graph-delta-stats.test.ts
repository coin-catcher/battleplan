import { describe, expect, it } from 'vitest';
import { graphDeltaOpCountsFromAssistant } from './graph-delta-stats';

describe('graphDeltaOpCountsFromAssistant', () => {
  it('counts patch and add ops in fenced graph-delta', () => {
    const content = [
      'Here is the plan:',
      '```json',
      JSON.stringify({
        ops: [
          { op: 'patch_node', task_id: 'a' },
          { op: 'add_node', temp_id: 'n1', draft: { title: 'New' } },
        ],
      }),
      '```',
    ].join('\n');
    expect(graphDeltaOpCountsFromAssistant(content)).toEqual({
      tasksToAmend: 1,
      newTasksToCreate: 1,
    });
  });
});