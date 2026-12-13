import type { Project } from './models';

/** Default message sent to the project Cursor agent after Release Changes. */
export const VERSION_BUMP_AGENT_MESSAGE = [
  '- merge the latest Source branch into this project working branch if you are behind',
  '- increment the semver version in the package.json (and package-lock.json)',
  '- commit and push this change to the same agent working branch only',
  '- respond with the agent working branch name',
].join('\n');

/** Value shown in the project editor when the field is unset (legacy projects). */
export function displayReleasePostMergePrompt(project: Pick<Project, 'release_post_merge_prompt'>): string {
  if (project.release_post_merge_prompt === '') return '';
  return project.release_post_merge_prompt?.trim() || VERSION_BUMP_AGENT_MESSAGE;
}

/** Persisted form value: empty string disables the post-release agent message. */
export function normalizeReleasePostMergePromptForSave(value: string): string | undefined {
  const trimmed = value.trim();
  if (trimmed === '') return '';
  if (trimmed === VERSION_BUMP_AGENT_MESSAGE) return undefined;
  return trimmed;
}

export function resolveReleasePostMergeAgentPrompt(
  project: Pick<Project, 'release_post_merge_prompt'>,
): { dispatch: boolean; transcript: string } {
  if (project.release_post_merge_prompt === '') {
    return { dispatch: false, transcript: '' };
  }
  const body = project.release_post_merge_prompt?.trim() || VERSION_BUMP_AGENT_MESSAGE;
  return { dispatch: true, transcript: body };
}

const BRANCH_LINE = /(?:branch\s*name|working branch|branch)\s*[:=]\s*[`"']?([^\s`"']+)/i;
const CURSOR_BRANCH = /\b(cursor\/[\w./-]+)/i;
const RELEASE_BRANCH = /\b(release\/[\w./-]+)/i;
const BACKTICK_BRANCH = /`([^\s`]+)`/;

export function parseReleaseVersionBranch(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  for (const pattern of [BRANCH_LINE, CURSOR_BRANCH, RELEASE_BRANCH, BACKTICK_BRANCH]) {
    const match = trimmed.match(pattern);
    if (match?.[1]) return match[1].replace(/[.,;]+$/, '');
  }
  return null;
}
