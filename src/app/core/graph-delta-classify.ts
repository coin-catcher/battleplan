import type { GraphDeltaOp, GraphDeltaProposal } from './graph-delta';
import type { ProjectTask } from './models';
import type { TaskBrief } from './task-brief';
import { TASK_BRIEF_FIELDS, type TaskBriefField } from './task-brief';
import { scoreBriefFieldChange, type BlastRadiusTier } from './brief-blast-radius';
import type { TaskGraphEdge } from './task-graph';
import { briefFieldDiffs, mergeTaskBriefFields, taskBriefFieldsPresent } from './task-brief-diff';
import { maxBlastRadiusTier } from './orchestration-gap-audit';
import { taskStatusAllowsGapAmend } from './gap-audit-analyze-phase';

export type GraphDeltaOpClassification = 'auto_amendment' | 'structural';

export interface ClassifiedBriefPatch {
  op: Extract<GraphDeltaOp, { op: 'patch_node' }>;
  fields: TaskBriefField[];
  tier: BlastRadiusTier;
  deterministic_score: number;
  before: TaskBrief;
  after: TaskBrief;
}

export interface ClassifyGraphDeltaResult {
  autoAmendments: ClassifiedBriefPatch[];
  structuralOps: GraphDeltaOp[];
  highTierBriefPatches: ClassifiedBriefPatch[];
}

function patchTouchesStructuralKeys(patch: Record<string, unknown>): boolean {
  return ['title', 'prompt', 'node_kind', 'loop_mode'].some((key) => patch[key] !== undefined);
}

export function classifyPatchNodeOp(
  op: Extract<GraphDeltaOp, { op: 'patch_node' }>,
  tasksById: Map<string, ProjectTask>,
  edges: TaskGraphEdge[],
  scope?: Set<string>,
): { kind: GraphDeltaOpClassification; classified?: ClassifiedBriefPatch } {
  const task = tasksById.get(op.task_id);
  if (!task) return { kind: 'structural' };
  if (task.status === 'BLOCKED' || task.status === 'ABANDONED' || task.status === 'DONE') {
    return { kind: 'structural' };
  }
  const patch = op.patch;
  if (patchTouchesStructuralKeys(patch as Record<string, unknown>)) return { kind: 'structural' };
  if (patch.brief?.git) return { kind: 'structural' };
  if (!patch.brief) return { kind: 'structural' };
  const fields = taskBriefFieldsPresent(patch.brief);
  if (!fields.length) return { kind: 'structural' };
  const before = task.brief ?? mergeTaskBriefFields(undefined, {});
  const after = mergeTaskBriefFields(before, patch.brief);
  let tier: BlastRadiusTier = 'low';
  let maxScore = 0;
  for (const field of briefFieldDiffs(before, after)) {
    const scored = scoreBriefFieldChange(
      task,
      field,
      before[field] ?? '',
      after[field] ?? '',
      [...tasksById.values()],
      edges,
      scope,
    );
    tier = maxBlastRadiusTier(tier, scored.tier);
    maxScore = Math.max(maxScore, scored.deterministic_score);
  }
  const classified: ClassifiedBriefPatch = {
    op,
    fields,
    tier,
    deterministic_score: maxScore,
    before,
    after,
  };
  if (tier === 'high') return { kind: 'structural', classified };
  return { kind: 'auto_amendment', classified };
}

export function classifyGraphDeltaOps(
  proposal: GraphDeltaProposal,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  scope?: Set<string>,
): ClassifyGraphDeltaResult {
  const tasksById = new Map(tasks.map((t) => [t.task_id, t]));
  const autoAmendments: ClassifiedBriefPatch[] = [];
  const structuralOps: GraphDeltaOp[] = [];
  const highTierBriefPatches: ClassifiedBriefPatch[] = [];
  for (const op of proposal.ops) {
    if (op.op === 'patch_node') {
      const result = classifyPatchNodeOp(op, tasksById, edges, scope);
      if (result.kind === 'auto_amendment' && result.classified) autoAmendments.push(result.classified);
      else {
        structuralOps.push(op);
        if (result.classified) highTierBriefPatches.push(result.classified);
      }
      continue;
    }
    structuralOps.push(op);
  }
  return { autoAmendments, structuralOps, highTierBriefPatches };
}

/** ANALYZE-phase: only amend non-terminal tasks in the precomputed amend set; DONE patches → structural. */
export function enforceAnalyzePhaseAmendRules(
  result: ClassifyGraphDeltaResult,
  tasks: ProjectTask[],
  amendTaskIds: Set<string>,
): ClassifyGraphDeltaResult {
  const tasksById = new Map(tasks.map((t) => [t.task_id, t]));
  const autoAmendments: ClassifiedBriefPatch[] = [];
  const structuralOps: GraphDeltaOp[] = [...result.structuralOps];
  for (const item of result.autoAmendments) {
    const task = tasksById.get(item.op.task_id);
    if (!task || !taskStatusAllowsGapAmend(task.status) || !amendTaskIds.has(task.task_id)) {
      structuralOps.push(item.op);
      continue;
    }
    autoAmendments.push(item);
  }
  return { ...result, autoAmendments, structuralOps };
}

export function buildAutoAmendmentProposal(
  classified: ClassifiedBriefPatch[],
  sourceProposal: GraphDeltaProposal,
): GraphDeltaProposal {
  return {
    proposal_id: `${sourceProposal.proposal_id}-auto`,
    source: 'orchestration_auto_gap_audit',
    created_at: sourceProposal.created_at,
    ops: classified.map((item) => ({
      op: 'patch_node' as const,
      task_id: item.op.task_id,
      patch: { brief: item.after },
    })),
  };
}

export function buildStructuralProposal(
  ops: GraphDeltaOp[],
  sourceProposal: GraphDeltaProposal,
): GraphDeltaProposal {
  return {
    proposal_id: `${sourceProposal.proposal_id}-structural`,
    source: 'runtime_proposal',
    created_at: sourceProposal.created_at,
    ops,
  };
}