import type { BlastRadiusTier } from './brief-blast-radius';
import { tierFromDeterministicScore } from './brief-blast-radius';
import { planningReviewBranchName } from './planning-option-e';

export const DEFAULT_IMPACT_TRIGGER_RATIO = 0.5;

export interface ImpactAnalysisGateResult {
  needs_impact_analysis: boolean;
  deterministic_tier: BlastRadiusTier;
  ratio: number;
  fired_mandatory: boolean;
}

function heuristicBriefDeltaScore(before: string, after: string): number {
  const delta = Math.abs(after.length - before.length);
  let score = Math.min(80, Math.floor(delta / 8));
  const text = `${before}\n${after}`.toLowerCase();
  if (/\b(sso|auth|schema|migration|release)\b/.test(text)) score += 25;
  return score;
}

export function evaluatePlanningImpactGate(input: {
  before: string;
  after: string;
  impact_trigger_ratio?: number;
  mandatory_review?: boolean;
}): ImpactAnalysisGateResult {
  const deterministic_score = heuristicBriefDeltaScore(input.before, input.after);
  const deterministic_tier = tierFromDeterministicScore(deterministic_score);
  const ratio = Math.min(1, deterministic_score / 100);
  const trigger = input.impact_trigger_ratio ?? DEFAULT_IMPACT_TRIGGER_RATIO;
  const fired_mandatory = Boolean(input.mandatory_review);
  const needs_impact_analysis = fired_mandatory || ratio > trigger || deterministic_tier === 'high';
  return {
    needs_impact_analysis,
    deterministic_tier,
    ratio,
    fired_mandatory,
  };
}

/** @deprecated use planningReviewBranchName with kind graph | decisions */
export function impactReviewBranchName(workingBranch: string, sequence: number): string {
  return planningReviewBranchName(workingBranch, 'graph', sequence);
}

export function planningImpactSteerMessage(input: { reviewBranch: string; summary: string }): string {
  return [
    'BATTLEPLAN_REVIEW_REQUIRED',
    `REVIEW_BRANCH: ${input.reviewBranch}`,
    `SUMMARY: ${input.summary}`,
    'Create the impact analysis sub-branch with the full follow-on planning set per 6-T E-review.',
  ].join('\n');
}