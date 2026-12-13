import { describe, expect, it } from 'vitest';
import { taskStoredOutputActive } from './task-stored-output';

describe('taskStoredOutputActive', () => {
  it('treats empty stubs as inactive', () => {
    expect(taskStoredOutputActive({
      task_id: 't1',
      repo: '',
      branch: '',
      pr_message: '',
      pr_link: '',
    })).toBe(false);
  });

  it('detects branch metadata as active', () => {
    expect(taskStoredOutputActive({
      task_id: 't1',
      repo: '',
      branch: 'cursor/task-1',
      pr_message: '',
      pr_link: '',
    })).toBe(true);
  });
});