import type { TaskCodeOutput, TaskResearchOutput } from './models';

/** Whether task_config stores meaningful code/research output metadata (not an empty stub). */
export function taskStoredOutputActive(
  output: TaskCodeOutput | TaskResearchOutput | null | undefined,
): boolean {
  if (!output) return false;
  if (output.repo?.trim() || output.branch?.trim() || output.pr_link?.trim() || output.pr_message?.trim()) {
    return true;
  }
  if ('path' in output && (output.path ?? '').trim()) return true;
  return false;
}