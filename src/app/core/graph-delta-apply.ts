import type { GraphDeltaNodePatch, GraphDeltaProposal } from './graph-delta';
import { validateGraphDeltaProposal } from './graph-delta';
import type { Project, ProjectTask } from './models';
import { canonicalTaskGraphEdges, edgeKey, type TaskEdgeKind, type TaskGraphEdge } from './task-graph';
import { workflowKindToTaskFields } from './workflow-task-kind';

export interface GraphDeltaApplyResult {
  project: Project;
  tasks: ProjectTask[];
  created_task_ids: string[];
  issues: string[];
}

function mapDeltaEdgeKind(kind: string | undefined): TaskEdgeKind {
  switch (kind) {
    case 'ordering':
    case 'serialization':
    case 'stack':
    case 'data_flow':
      return 'ordering';
    case 'fork':
      return 'fork';
    case 'join':
      return 'join';
    case 'cycle':
      return 'cycle';
    case 'tree':
    default:
      return 'tree';
  }
}

export function applyGraphDeltaToProject(
  project: Project,
  tasks: ProjectTask[],
  proposal: GraphDeltaProposal,
  options?: { newTaskId?: () => string; now?: () => string },
): GraphDeltaApplyResult {
  const issues = validateGraphDeltaProposal(proposal).map((item) => `${item.path}: ${item.message}`);
  if (issues.length) {
    return { project, tasks, created_task_ids: [], issues };
  }
  const newId = options?.newTaskId ?? (() => crypto.randomUUID());
  const now = options?.now ?? (() => new Date().toISOString());
  const timestamp = now();
  let nextProject = { ...project, task_graph_edges: [...canonicalTaskGraphEdges(project, tasks)] };
  let nextTasks = tasks.map((task) => ({ ...task }));
  const created: string[] = [];
  const tempToId = new Map<string, string>();

  for (const op of proposal.ops) {
    if (op.op === 'add_node' || op.op === 'graduate_fog') {
      const taskId = newId();
      tempToId.set(op.temp_id, taskId);
      const draft = op.draft;
      const kindFields = workflowKindToTaskFields('research');
      const task: ProjectTask = {
        task_id: taskId,
        project_id: project.project_id,
        title: draft.title.trim(),
        prompt: draft.prompt.trim(),
        dependencies: [],
        status: 'TODO',
        output_type: (draft.output_type as ProjectTask['output_type']) ?? kindFields.output_type,
        node_kind: draft.node_kind ?? kindFields.node_kind,
        lifecycle_phase: kindFields.lifecycle_phase,
        loop_mode: draft.loop_mode,
        order: nextTasks.length,
        brief: draft.brief,
        created_at: timestamp,
        updated_at: timestamp,
      };
      if (draft.depends_on?.length) {
        task.dependencies = draft.depends_on
          .map((ref) => tempToId.get(ref) ?? ref)
          .filter(Boolean);
      }
      nextTasks.push(task);
      created.push(taskId);
    }
    if (op.op === 'patch_node') {
      const index = nextTasks.findIndex((task) => task.task_id === op.task_id);
      if (index === -1) {
        issues.push(`patch_node: unknown task_id ${op.task_id}`);
        continue;
      }
      const current = nextTasks[index];
      const patch: GraphDeltaNodePatch = op.patch;
      nextTasks[index] = {
        ...current,
        title: patch.title?.trim() ?? current.title,
        prompt: patch.prompt?.trim() ?? current.prompt,
        brief: patch.brief ?? current.brief,
        node_kind: patch.node_kind ?? current.node_kind,
        loop_mode: patch.loop_mode ?? current.loop_mode,
        updated_at: timestamp,
      };
    }
    if (op.op === 'add_edge') {
      const from = tempToId.get(op.from) ?? op.from;
      const to = tempToId.get(op.to) ?? op.to;
      const kind = mapDeltaEdgeKind(op.edge_kind);
      const edge: TaskGraphEdge = {
        edge_id: edgeKey(from, to, kind),
        from_task_id: from,
        to_task_id: to,
        kind,
      };
      nextProject.task_graph_edges = [...(nextProject.task_graph_edges ?? []), edge];
    }
  }

  nextProject.updated_at = timestamp;
  return { project: nextProject, tasks: nextTasks, created_task_ids: created, issues };
}