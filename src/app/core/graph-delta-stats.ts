import type { GraphDeltaProposal } from './graph-delta';
import { tryParseGraphDeltaFromAssistant } from './graph-json-extract';

export interface GraphDeltaOpCounts {
  tasksToAmend: number;
  newTasksToCreate: number;
}

export function graphDeltaOpCounts(delta: GraphDeltaProposal | null): GraphDeltaOpCounts {
  if (!delta?.ops?.length) return { tasksToAmend: 0, newTasksToCreate: 0 };
  let tasksToAmend = 0;
  let newTasksToCreate = 0;
  for (const op of delta.ops) {
    if (op.op === 'patch_node') tasksToAmend += 1;
    if (op.op === 'add_node' || op.op === 'graduate_fog') newTasksToCreate += 1;
  }
  return { tasksToAmend, newTasksToCreate };
}

export function graphDeltaOpCountsFromAssistant(content: string | undefined): GraphDeltaOpCounts {
  if (!content?.trim()) return { tasksToAmend: 0, newTasksToCreate: 0 };
  return graphDeltaOpCounts(tryParseGraphDeltaFromAssistant(content));
}