import {
  BranchNotSyncedError,
  formatBranchAheadError,
  formatBranchNotSyncedError,
  isGithubMergeConflictError,
  measureBranchAhead,
  mergeRemoteBranchIntoBase,
} from './github-client';

export type ApprovePreflightResult = 'ready';

/** Merge Source into the project/task working branch on GitHub when working is behind. */
export async function ensureSourceMergedIntoWorkingForApprove(input: {
  owner: string;
  repo: string;
  working: string;
  source: string;
  token: string;
}): Promise<'synced' | 'noop' | 'conflict'> {
  const working = input.working.trim();
  const source = input.source.trim();
  if (!working || !source || working === source) return 'noop';
  const measured = await measureBranchAhead(
    input.owner,
    input.repo,
    input.source,
    input.working,
    input.token,
  );
  if (measured.behindBy <= 0) return 'noop';
  try {
    await mergeRemoteBranchIntoBase({
      owner: input.owner,
      repo: input.repo,
      base: working,
      head: source,
      token: input.token,
      commit_message: `Battleplan: merge ${source} into ${working} before Approve and merge`,
    });
    return 'synced';
  } catch (error) {
    if (isGithubMergeConflictError(error)) return 'conflict';
    if (error instanceof Error) {
      const normalized = error.message.toLowerCase();
      if (normalized.includes('merge conflict') || normalized.includes('conflict')) return 'conflict';
    }
    throw error;
  }
}

export async function preflightWorkingBranchForApprove(input: {
  owner: string;
  repo: string;
  base: string;
  head: string;
  headLabel: string;
  token: string;
  onBehind: () => Promise<void>;
}): Promise<ApprovePreflightResult> {
  const measure = async () => measureBranchAhead(
    input.owner,
    input.repo,
    input.base,
    input.head,
    input.token,
  );

  let measured = await measure();
  if (measured.behindBy > 0) {
    const preSync = await ensureSourceMergedIntoWorkingForApprove({
      owner: input.owner,
      repo: input.repo,
      working: input.head,
      source: input.base,
      token: input.token,
    });
    if (preSync !== 'conflict') {
      measured = await measure();
    }
    if (preSync === 'conflict' || measured.behindBy > 0) {
      await input.onBehind();
      throw new BranchNotSyncedError(formatBranchNotSyncedError({
        headLabel: input.headLabel,
        base: input.base,
        owner: input.owner,
        repo: input.repo,
        behindBy: measured.behindBy,
        agentDispatched: true,
        context: 'approve',
      }));
    }
  }

  if (measured.aheadBy <= 0) {
    const lines = [
      formatBranchAheadError({
        headLabel: input.headLabel,
        base: input.base,
        owner: input.owner,
        repo: input.repo,
        aheadBy: measured.aheadBy,
        behindBy: measured.behindBy,
        status: measured.status,
      }),
    ];
    if (measured.behindBy === 0 && measured.aheadBy === 0) {
      lines.push(
        'The working branch is up to date with Source but has no commits to merge. '
        + 'Run the post–Release Changes version bump on the project working branch (or confirm semver is already on Source), then try Approve again.',
      );
    }
    throw new Error(lines.join(' '));
  }

  return 'ready';
}