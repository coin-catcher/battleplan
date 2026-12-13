import { describe, expect, it } from 'vitest';
import {
  displayReleasePostMergePrompt,
  normalizeReleasePostMergePromptForSave,
  parseReleaseVersionBranch,
  resolveReleasePostMergeAgentPrompt,
  VERSION_BUMP_AGENT_MESSAGE,
} from './release-version';

describe('release post-merge prompt', () => {
  it('uses the default when unset', () => {
    expect(displayReleasePostMergePrompt({})).toBe(VERSION_BUMP_AGENT_MESSAGE);
    expect(resolveReleasePostMergeAgentPrompt({}).dispatch).toBe(true);
    expect(VERSION_BUMP_AGENT_MESSAGE).toContain('same agent working branch');
    expect(VERSION_BUMP_AGENT_MESSAGE).not.toContain('create a new branch off the develop branch');
  });

  it('skips the agent when disabled', () => {
    expect(resolveReleasePostMergeAgentPrompt({ release_post_merge_prompt: '' }).dispatch).toBe(false);
    expect(normalizeReleasePostMergePromptForSave('   ')).toBe('');
  });

  it('persists custom prompts', () => {
    expect(resolveReleasePostMergeAgentPrompt({ release_post_merge_prompt: 'Tag a release.' }).transcript).toBe('Tag a release.');
    expect(normalizeReleasePostMergePromptForSave('Tag a release.')).toBe('Tag a release.');
  });
});

describe('parseReleaseVersionBranch', () => {
  it('reads explicit branch name lines', () => {
    expect(parseReleaseVersionBranch('Branch name: cursor/release-1.0.13')).toBe('cursor/release-1.0.13');
  });

  it('reads cursor branch tokens', () => {
    expect(parseReleaseVersionBranch('Pushed to cursor/releases-ec14.')).toBe('cursor/releases-ec14');
  });
});
