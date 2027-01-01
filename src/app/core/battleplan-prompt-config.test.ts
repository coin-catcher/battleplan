import { describe, expect, it } from 'vitest';
import {
  battleplanPromptFormFromProject,
  defaultBattleplanPromptValues,
  normalizePromptOverridesForSave,
  sessionPolicyLinesFromProject,
  wrapAgentRunPromptForProject,
} from './battleplan-prompt-config';
import { GRILLING_FORMAT_CONTRACT_MARKER } from './grilling-format-contract';
import type { Project } from './models';

function stubProject(overrides: Partial<Project> = {}): Project {
  return {
    project_id: 'p1',
    title: 'Test',
    initial_prompt: 'go',
    cursor_chat_link: 'https://example.com',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('battleplan-prompt-config', () => {
  it('round-trips project standing context via dar', () => {
    const project = stubProject({ dar: 'Project rules here' });
    const form = battleplanPromptFormFromProject(project);
    expect(form.project_standing_context).toBe('Project rules here');
    const saved = normalizePromptOverridesForSave(form);
    expect(saved.project_standing_context).toBe('Project rules here');
  });

  it('omits defaults from task_graphs prompts block', () => {
    const form = defaultBattleplanPromptValues();
    const saved = normalizePromptOverridesForSave(form);
    expect(saved.repository_change_verification).toBeUndefined();
  });

  it('wraps agent runs with configurable session policy', () => {
    const project = stubProject({
      prompts: {
        repository_change_verification: 'Custom verify policy.',
      },
    });
    const wrapped = wrapAgentRunPromptForProject('Do work.', { baseBranch: 'develop', agentBranch: 'cursor/x' }, project);
    expect(wrapped).toContain('Custom verify policy.');
    expect(wrapped).toContain('cursor/x');
    expect(wrapped).toContain('Do work.');
    expect(wrapped).toContain(GRILLING_FORMAT_CONTRACT_MARKER);
  });

  it('builds session policy lines from effective values', () => {
    const lines = sessionPolicyLinesFromProject(stubProject());
    expect(lines.some((line) => line.includes('Repository verification'))).toBe(true);
    expect(lines.some((line) => line.includes('Artifacts and images'))).toBe(true);
  });
});