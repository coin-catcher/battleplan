import { mergeProjectGitPolicy, type ProjectGitPolicyView } from './git-branch-policy';
import type { Project } from './models';
import type { TaskGraphsDocument, TaskGraphsProjectGit } from './task-graphs-document';

export interface ProjectContextBundle {
  project: Project;
  docGit: TaskGraphsProjectGit | null;
  policy: ProjectGitPolicyView;
}

export function buildProjectContextBundle(
  project: Project,
  doc: TaskGraphsDocument | null | undefined,
): ProjectContextBundle {
  const docGit = doc?.git ?? null;
  return {
    project,
    docGit,
    policy: mergeProjectGitPolicy(project, docGit),
  };
}