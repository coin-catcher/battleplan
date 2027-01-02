/** Opaque handle proving the caller already holds the per-source-branch merge mutex. */
export type MergeSourceBranchLockHandle = {
  readonly branchKey: string;
  readonly token: symbol;
};