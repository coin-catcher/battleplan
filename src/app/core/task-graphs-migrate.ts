import type { Project } from './models';

export const TASK_GRAPHS_FORMAT_VERSION = 1;

/** task_graphs.json carries canonical git policy (`git` block + brief.git). */
export const TASK_GRAPHS_GIT_POLICY_FORMAT_VERSION = 2;

/** Legacy projects stored graph edges and mindmap pins inside project_config.json. */
export function projectNeedsTaskGraphsFormatUpgrade(
  project: Project,
  options: { taskGraphsFileExists: boolean },
): boolean {
  if ((project.task_graphs_format_version ?? 0) >= TASK_GRAPHS_FORMAT_VERSION) return false;
  if (options.taskGraphsFileExists) return false;
  return Boolean(
    project.task_graph_edges?.length
    || project.graph_discovery_index?.length
    || project.task_graph_excluded_task_ids?.length
    || project.map_x !== undefined
    || project.map_y !== undefined
    || project.mindmap_placement_version !== undefined,
  );
}

export const TASK_GRAPHS_FORMAT_UPGRADE_TITLE = 'Upgrading to the new project format…';

export const TASK_GRAPHS_FORMAT_UPGRADE_BODY = [
  'Battleplan will move task graph edges, mindmap coordinates, and per-task brief snapshots',
  'into task_graphs.json (safe to commit to git). Secrets and chat stay in local project_config.json.',
  'The task graphs file will be committed and pushed to your project Source Branch on GitHub.',
].join(' ');