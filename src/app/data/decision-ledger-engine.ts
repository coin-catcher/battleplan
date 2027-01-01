import type { BattleplanRepository } from './repository';
import {
  buildDecisionLedgerDocument,
  emptyDecisionLedgerDocument,
  type DecisionLedgerDocument,
} from '../core/decision-ledger-document';
import type { DecisionLedgerEntry } from '../core/decision-ledger';
import { upsertDecisionEntry } from '../core/decision-ledger';
import type { Project } from '../core/models';
import { buildTaskGraphsGitFromProject } from '../core/git-branch-policy';

export async function readDecisionLedgerEntries(
  repo: BattleplanRepository,
  projectId: string,
): Promise<DecisionLedgerEntry[]> {
  const doc = await repo.readDecisionLedgerDocument(projectId);
  return doc?.entries ?? [];
}

export async function persistDecisionLedgerEntries(
  repo: BattleplanRepository,
  project: Project,
  mutator: (entries: DecisionLedgerEntry[]) => DecisionLedgerEntry[],
  now: () => string,
): Promise<DecisionLedgerEntry[]> {
  const projectId = project.project_id;
  const existing = await repo.readDecisionLedgerDocument(projectId);
  const base = existing ?? emptyDecisionLedgerDocument(projectId, now());
  const nextEntries = mutator(base.entries);
  const git = existing?.git ?? {
    source_branch: buildTaskGraphsGitFromProject(project).source_branch,
    repository_url: project.repo_url,
  };
  const doc: DecisionLedgerDocument = buildDecisionLedgerDocument(projectId, nextEntries, {
    updatedAt: now(),
    git,
  });
  await repo.writeDecisionLedgerDocument(projectId, doc);
  return nextEntries;
}

export async function appendDecisionEntries(
  repo: BattleplanRepository,
  project: Project,
  incoming: DecisionLedgerEntry[],
  now: () => string,
): Promise<void> {
  if (!incoming.length) return;
  await persistDecisionLedgerEntries(repo, project, (entries) => {
    let next = entries;
    for (const entry of incoming) {
      next = upsertDecisionEntry(next, entry);
    }
    return next;
  }, now);
}