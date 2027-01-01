import type { GraphDeltaProposal } from './graph-delta';
import type { ProjectTask } from './models';
import type { TaskGraphEdge } from './task-graph';
import { outgoingEdges } from './task-graph';

function downstreamInScope(
  seedTaskId: string,
  edges: TaskGraphEdge[],
  scope: Set<string>,
): Set<string> {
  const blocked = new Set<string>();
  const queue = [seedTaskId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const edge of outgoingEdges(id, edges)) {
      const to = edge.to_task_id;
      if (!scope.has(to) || blocked.has(to)) continue;
      blocked.add(to);
      queue.push(to);
    }
  }
  return blocked;
}

/** Tasks that must not dispatch while a structural proposal is pending approval. */
export function structuralProposalBlockedTaskIds(
  proposal: GraphDeltaProposal | undefined,
  proposalStatus: 'pending' | 'partially_applied' | 'rejected' | 'expired' | undefined,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  scope: Set<string>,
): Set<string> {
  if (!proposal || proposalStatus !== 'pending') return new Set();
  const taskIds = new Set(tasks.map((t) => t.task_id));
  const seeds = new Set<string>();
  for (const op of proposal.ops) {
    switch (op.op) {
      case 'patch_node':
      case 'resolve_decision':
        if (scope.has(op.task_id)) seeds.add(op.task_id);
        break;
      case 'add_edge':
        if (taskIds.has(op.from) && scope.has(op.from)) seeds.add(op.from);
        if (taskIds.has(op.to) && scope.has(op.to)) seeds.add(op.to);
        break;
      default:
        break;
    }
  }
  const blocked = new Set<string>();
  for (const seed of seeds) {
    blocked.add(seed);
    for (const id of downstreamInScope(seed, edges, scope)) blocked.add(id);
  }
  return blocked;
}