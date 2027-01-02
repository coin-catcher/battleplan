import { AsyncMutexMap } from '../src/app/data/async-mutex';
import {
  approveStructuralGapAuditProposalPure,
  rejectStructuralGapAuditProposalPure,
  type StructuralGapAuditPersistResult,
} from '../src/app/data/structural-gap-audit-persist';
import type { BattleplanRepository } from '../src/app/data/repository';

const structuralMutexByProject = new AsyncMutexMap();
let structuralOpSeq = 0;

function persistDeps() {
  return {
    newTaskId: () => `struct-${++structuralOpSeq}-${Date.now()}`,
    now: () => new Date().toISOString(),
  };
}

export async function runStructuralApproveInMain(
  repo: BattleplanRepository,
  projectId: string,
  selectedOpIndexes?: number[],
): Promise<StructuralGapAuditPersistResult> {
  return structuralMutexByProject.run(projectId, () =>
    approveStructuralGapAuditProposalPure(repo, projectId, selectedOpIndexes, persistDeps()),
  );
}

export async function runStructuralRejectInMain(
  repo: BattleplanRepository,
  projectId: string,
): Promise<StructuralGapAuditPersistResult> {
  return structuralMutexByProject.run(projectId, () =>
    rejectStructuralGapAuditProposalPure(repo, projectId, persistDeps()),
  );
}