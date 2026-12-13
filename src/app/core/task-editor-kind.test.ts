import { describe, expect, it } from 'vitest';
import { fieldsFromTaskEditorKind, taskEditorKindFromTask } from './task-editor-kind';

describe('taskEditorKindFromTask', () => {
  it('prefers brainstorm node_kind over code output_type', () => {
    expect(taskEditorKindFromTask({ output_type: 'code', node_kind: 'brainstorm' })).toBe('brainstorming');
  });

  it('maps brainstorming editor kind to research + brainstorm fields', () => {
    expect(fieldsFromTaskEditorKind('brainstorming')).toEqual({
      output_type: 'research',
      node_kind: 'brainstorm',
      lifecycle_phase: 'discover',
    });
  });
});