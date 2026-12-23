export type UpdateInstallPhase =
  | 'preparing'
  | 'downloading'
  | 'saving'
  | 'launching'
  | 'quitting';

export type UpdateInstallStepId = 'download' | 'launch' | 'quit';

export type UpdateInstallStepStatus = 'pending' | 'active' | 'done';

function phaseRank(phase: UpdateInstallPhase): number {
  if (phase === 'preparing' || phase === 'downloading') return 0;
  if (phase === 'saving' || phase === 'launching') return 1;
  return 2;
}

/** Maps install progress from main process to step list highlighting in the update modal. */
export function updateInstallStepStatus(
  step: UpdateInstallStepId,
  phase: UpdateInstallPhase | null,
): UpdateInstallStepStatus {
  const effective = phase ?? 'preparing';
  const stepRank = step === 'download' ? 0 : step === 'launch' ? 1 : 2;
  const currentRank = phaseRank(effective);
  if (currentRank > stepRank) return 'done';
  if (currentRank === stepRank) return 'active';
  return 'pending';
}