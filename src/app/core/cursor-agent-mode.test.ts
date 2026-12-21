import { describe, expect, it } from 'vitest';
import {
  parseCursorAgentPayloadMode,
  resolveProjectCursorRunMode,
  resolveTaskCursorRunMode,
  resolveCursorUsePlanModeForUi,
} from './cursor-agent-mode';
import type { Project, ProjectTask } from './models';

const baseProject = { project_id: 'p1' } as Project;
const baseTask = { project_id: 'p1', task_id: 't1' } as ProjectTask;

describe('cursor-agent-mode', () => {
  it('parses mode from agent payload', () => {
    expect(parseCursorAgentPayloadMode({ mode: 'plan' })).toBe('plan');
    expect(parseCursorAgentPayloadMode({ defaultMode: 'agent' })).toBe('agent');
    expect(parseCursorAgentPayloadMode({ settings: { mode: 'plan' } })).toBe('plan');
  });

  it('resolves project run mode from stored flag with plan default', () => {
    expect(resolveProjectCursorRunMode({ ...baseProject, cursor_use_plan_mode: false })).toBe('agent');
    expect(resolveProjectCursorRunMode({ ...baseProject, cursor_use_plan_mode: true })).toBe('plan');
    expect(resolveProjectCursorRunMode(baseProject)).toBe('plan');
  });

  it('resolves task run mode with task override before project fallback', () => {
    const project = { ...baseProject, cursor_use_plan_mode: true };
    const task = { ...baseTask, cursor_use_plan_mode: false };
    expect(resolveTaskCursorRunMode(task, project, 'plan')).toBe('agent');
    const borrowed = { ...baseTask, cursor_use_plan_mode: undefined };
    expect(resolveTaskCursorRunMode(borrowed, project, 'agent')).toBe('plan');
  });

  it('merges stored and inferred UI flags', () => {
    expect(resolveCursorUsePlanModeForUi(true, false)).toBe(true);
    expect(resolveCursorUsePlanModeForUi(undefined, true)).toBe(true);
    expect(resolveCursorUsePlanModeForUi(undefined, undefined)).toBe(false);
  });
});