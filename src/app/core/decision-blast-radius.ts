import type { DecisionLedgerEntry } from './decision-ledger';

export type DecisionBlastRadiusTier = 'low' | 'medium' | 'high';

export interface DecisionBlastRadiusScore {
  weighted_sum: number;
  max_possible_sum: number;
  ratio: number;
  tier: DecisionBlastRadiusTier;
  outcome: 'active' | 'active_notice' | 'pending_confirm';
}

const DEFAULT_IMPACT_TRIGGER_RATIO = 0.5;

export function scoreDecisionBlastRadius(
  entry: Pick<DecisionLedgerEntry, 'question' | 'chosen_option' | 'rationale'>,
  options?: { impact_trigger_ratio?: number },
): DecisionBlastRadiusScore {
  const text = `${entry.question} ${entry.chosen_option} ${entry.rationale ?? ''}`.toLowerCase();
  let weighted = 0;
  let max = 100;
  if (/\b(auth|security|sso|oauth|password)\b/.test(text)) weighted += 35;
  if (/\b(database|postgres|migration|schema)\b/.test(text)) weighted += 30;
  if (/\b(release|launch|production|ship)\b/.test(text)) weighted += 25;
  if (/\b(never|always|must not|binding)\b/.test(text)) weighted += 15;
  if (text.length > 120) weighted += 10;
  const ratio = Math.min(1, weighted / max);
  const trigger = options?.impact_trigger_ratio ?? DEFAULT_IMPACT_TRIGGER_RATIO;
  let tier: DecisionBlastRadiusTier = 'low';
  if (ratio >= 0.75) tier = 'high';
  else if (ratio >= 0.45) tier = 'medium';
  let outcome: DecisionBlastRadiusScore['outcome'] = 'active';
  if (ratio >= trigger && tier === 'high') outcome = 'pending_confirm';
  else if (ratio >= trigger) outcome = 'active_notice';
  return { weighted_sum: weighted, max_possible_sum: max, ratio, tier, outcome };
}