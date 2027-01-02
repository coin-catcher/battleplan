import { applyGraphDeltaToProject } from '../core/graph-delta-apply';
import type { GraphDeltaProposal } from '../core/graph-delta';
import {
  appendOrchestrationTransition,
  type GraphOrchestrationRunState,
} from '../core/graph-orchestration';
import { patchGapAuditHistoryOutcome } from '../core/orchestration-gap-audit';
import { buildTaskGraphsDocument } from '../core/task-graphs-document';
import type { BattleplanRepository } from './repository';

export type StructuralGapAuditPersistDeps = {
  newTaskId: () => string;
  now: () => string;
};

export type StructuralGapAuditPersistResult = {
  projectId: string;
  auditId: string;
  proposalId: string;
  alreadyApplied: boolean;
};

function structuralProposalApplied(run: GraphOrchestrationRunState, proposalId: string): boolean {
  return run.transitions.some(
    (transition) => transition.kind === 'gap_audit_apply_structural' && transition.detail === proposalId,
  );
}

function resolveAuditIdForAppliedProposal(
  project: Awaited<ReturnType<BattleplanRepository['getProject']>>,
  proposalId: string,
): string {
  const pending = project?.graph_orchestration?.gap_audit?.pending_structural;
  if (pending?.proposal_id === proposalId && pending.audit_id) return pending.audit_id;
  const fromLog = project?.graph_orchestration?.gap_audit?.amendment_log.find(
    (row) => row.proposal_id === proposalId,
  );
  return fromLog?.audit_id ?? '';
}

export async function persistGraphDeltaProposalToRepository(
  repo: BattleplanRepository,
  projectId: string,
  proposal: GraphDeltaProposal,
  deps: StructuralGapAuditPersistDeps,
): Promise<void> {
  const project = await repo.getProject(projectId);
  if (!project) throw new Error(`Project not found: ${projectId}`);
  const tasks = await repo.listTasks(projectId);
  const result = applyGraphDeltaToProject(project, tasks, proposal, deps);
  if (result.issues.length > 0) {
    throw new Error(result.issues.join('\n'));
  }
  result.project.updated_at = deps.now();
  await repo.saveProject(result.project);
  for (const task of result.tasks) {
    task.updated_at = deps.now();
    await repo.saveTask(task);
  }
  const existingGraph = await repo.readTaskGraphsDocument(projectId);
  await repo.writeTaskGraphsDocument(
    projectId,
    buildTaskGraphsDocument(result.project, result.tasks, { existingGit: existingGraph?.git }),
  );
}

export async function approveStructuralGapAuditProposalPure(
  repo: BattleplanRepository,
  projectId: string,
  selectedOpIndexes: number[] | undefined,
  deps: StructuralGapAuditPersistDeps,
): Promise<StructuralGapAuditPersistResult> {
  const project = await repo.getProject(projectId);
  if (!project) throw new Error(`Project not found: ${projectId}`);
  const run = project.graph_orchestration;
  if (!run) throw new Error('Graph orchestration is not active.');

  const pending = run.gap_audit?.pending_structural;
  if (!pending || pending.status !== 'pending') {
    const lastStructural = [...run.transitions]
      .reverse()
      .find((transition) => transition.kind === 'gap_audit_apply_structural' && transition.detail);
    if (lastStructural?.detail) {
      return {
        projectId,
        auditId: resolveAuditIdForAppliedProposal(project, lastStructural.detail),
        proposalId: lastStructural.detail,
        alreadyApplied: true,
      };
    }
    throw new Error('No pending structural gap-audit proposal.');
  }

  const proposalId = pending.proposal_id;
  if (structuralProposalApplied(run, proposalId)) {
    return {
      projectId,
      auditId: pending.audit_id,
      proposalId,
      alreadyApplied: true,
    };
  }

  const indexes = selectedOpIndexes ?? pending.proposal.ops.map((_, index) => index);
  const ops = pending.proposal.ops.filter((_, index) => indexes.includes(index));

  if (!ops.length) {
    const gap = { ...run.gap_audit! };
    gap.pending_structural = { ...pending, status: 'rejected' };
    patchGapAuditHistoryOutcome(project, pending.audit_id, 'rejected');
    project.graph_orchestration = {
      ...run,
      gap_audit: gap,
      updated_at: deps.now(),
    };
    project.updated_at = deps.now();
    await repo.saveProject(project);
    return { projectId, auditId: pending.audit_id, proposalId, alreadyApplied: false };
  }

  const filtered: GraphDeltaProposal = { ...pending.proposal, ops };
  await persistGraphDeltaProposalToRepository(repo, projectId, filtered, deps);

  const refreshed = await repo.getProject(projectId);
  if (!refreshed?.graph_orchestration) throw new Error('Graph orchestration missing after structural apply.');
  const gap = { ...refreshed.graph_orchestration.gap_audit! };
  gap.pending_structural = undefined;
  refreshed.graph_orchestration = appendOrchestrationTransition(
    { ...refreshed.graph_orchestration, gap_audit: gap },
    'gap_audit_apply_structural',
    { detail: proposalId, at: deps.now() },
  );
  patchGapAuditHistoryOutcome(refreshed, pending.audit_id, 'auto_done');
  refreshed.updated_at = deps.now();
  await repo.saveProject(refreshed);

  return { projectId, auditId: pending.audit_id, proposalId, alreadyApplied: false };
}

export async function rejectStructuralGapAuditProposalPure(
  repo: BattleplanRepository,
  projectId: string,
  deps: StructuralGapAuditPersistDeps,
): Promise<StructuralGapAuditPersistResult> {
  const project = await repo.getProject(projectId);
  if (!project) throw new Error(`Project not found: ${projectId}`);
  const run = project.graph_orchestration;
  if (!run) throw new Error('Graph orchestration is not active.');

  const pending = run.gap_audit?.pending_structural;
  if (!pending) {
    return {
      projectId,
      auditId: '',
      proposalId: '',
      alreadyApplied: true,
    };
  }
  if (pending.status === 'rejected') {
    return {
      projectId,
      auditId: pending.audit_id,
      proposalId: pending.proposal_id,
      alreadyApplied: true,
    };
  }
  if (pending.status !== 'pending') {
    throw new Error('No pending structural gap-audit proposal.');
  }

  const gap = { ...run.gap_audit! };
  gap.pending_structural = { ...pending, status: 'rejected' };
  patchGapAuditHistoryOutcome(project, pending.audit_id, 'rejected');
  project.graph_orchestration = { ...run, gap_audit: gap, updated_at: deps.now() };
  project.updated_at = deps.now();
  await repo.saveProject(project);

  return {
    projectId,
    auditId: pending.audit_id,
    proposalId: pending.proposal_id,
    alreadyApplied: false,
  };
}