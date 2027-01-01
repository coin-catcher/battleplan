import type { ProjectTask } from './models';
import type { TaskBriefField } from './task-brief';
import type { TaskGraphEdge } from './task-graph';
import {
  deterministicBlastRadiusScore,
  scoreBriefFieldChange,
  tierFromDeterministicScore,
  type BlastRadiusTier,
} from './brief-blast-radius';
import { scoreDecisionBlastRadius } from './decision-blast-radius';
import {
  defaultScoringConfig,
  SCORER_VERSION,
  type ScoringConfigDocument,
  type ScoringSignalRow,
} from './scoring-config';

export interface PlanningScoreChangeInput {
  change_id: string;
  kind: 'brief_field' | 'decision';
  field?: TaskBriefField;
  before: string;
  after: string;
  patched?: ProjectTask;
  tasks?: ProjectTask[];
  edges?: TaskGraphEdge[];
  decision?: { question: string; chosen_option: string; rationale?: string };
  mandatory_review?: boolean;
}

export interface PlanningScoreResult {
  change_id: string;
  score: number;
  tier: BlastRadiusTier;
  ratio: number;
  fired_signals: string[];
  needs_impact_analysis: boolean;
  scorer_version: string;
}

function signalMap(signals: ScoringSignalRow[]): Map<string, ScoringSignalRow> {
  return new Map(signals.map((s) => [s.id, s]));
}

function bandGate(
  ratio: number,
  tier: BlastRadiusTier,
  band: ScoringConfigDocument['brief_blast_radius'],
  fired: string[],
  signalWeights: ScoringSignalRow[],
): boolean {
  const mandatory = signalWeights.some((s) => s.mandatory_review && fired.includes(s.id));
  if (mandatory) return true;
  if (ratio > band.trigger_ratio) return true;
  if (tier === 'high' && ratio >= band.upper_cutoff) return true;
  return false;
}

export function scorePlanningChange(
  input: PlanningScoreChangeInput,
  config: ScoringConfigDocument = defaultScoringConfig(),
): PlanningScoreResult {
  const fired: string[] = [];
  if (input.kind === 'brief_field' && input.patched && input.field && input.tasks && input.edges) {
    const core = scoreBriefFieldChange(
      input.patched,
      input.field,
      input.before,
      input.after,
      input.tasks,
      input.edges,
    );
    const deterministicScore = core.deterministic_score;
    const tier = core.tier;
    const ratio = Math.min(1, deterministicScore / 100);
    const bySignal = signalMap(config.brief_blast_radius.signals);
    if (deterministicScore >= 60 && bySignal.has('dependent_count_tier')) fired.push('dependent_count_tier');
    if (deterministicScore >= 40 && bySignal.has('depth_tier')) fired.push('depth_tier');
    if (input.mandatory_review && bySignal.has('status_done')) fired.push('status_done');
    const needs = bandGate(ratio, tier, config.brief_blast_radius, fired, config.brief_blast_radius.signals);
    return {
      change_id: input.change_id,
      score: deterministicScore,
      tier,
      ratio,
      fired_signals: fired,
      needs_impact_analysis: needs,
      scorer_version: SCORER_VERSION,
    };
  }

  if (input.kind === 'brief_field') {
    const delta = Math.abs(input.after.length - input.before.length);
    let score = Math.min(80, Math.floor(delta / 8));
    const text = `${input.before}\n${input.after}`.toLowerCase();
    if (/\b(sso|auth|schema|migration|release)\b/.test(text)) score += 25;
    const tier = tierFromDeterministicScore(score);
    const ratio = Math.min(1, score / 100);
    if (input.mandatory_review) fired.push('status_done');
    const needs = bandGate(ratio, tier, config.brief_blast_radius, fired, config.brief_blast_radius.signals);
    return {
      change_id: input.change_id,
      score,
      tier,
      ratio,
      fired_signals: fired,
      needs_impact_analysis: needs,
      scorer_version: SCORER_VERSION,
    };
  }

  const decisionText = input.decision ?? {
    question: input.before,
    chosen_option: input.after,
    rationale: '',
  };
  const decisionScore = scoreDecisionBlastRadius(decisionText, {
    impact_trigger_ratio: config.decision_blast_radius.trigger_ratio,
  });
  const tier = decisionScore.tier as BlastRadiusTier;
  const ratio = decisionScore.ratio;
  const text = `${decisionText.question} ${decisionText.chosen_option} ${decisionText.rationale ?? ''}`.toLowerCase();
  const bySignal = signalMap(config.decision_blast_radius.signals);
  if (/\b(auth|security|sso|oauth|password)\b/.test(text) && bySignal.has('auth_security')) fired.push('auth_security');
  if (/\b(database|postgres|migration|schema)\b/.test(text) && bySignal.has('database_schema')) fired.push('database_schema');
  if (/\b(release|launch|production|ship)\b/.test(text) && bySignal.has('release_production')) fired.push('release_production');
  if (/\b(never|always|must not|binding)\b/.test(text) && bySignal.has('binding_language')) fired.push('binding_language');
  if (text.length > 120 && bySignal.has('long_rationale')) fired.push('long_rationale');
  const needs = bandGate(ratio, tier, config.decision_blast_radius, fired, config.decision_blast_radius.signals);
  return {
    change_id: input.change_id,
    score: decisionScore.weighted_sum,
    tier,
    ratio,
    fired_signals: fired,
    needs_impact_analysis: needs,
    scorer_version: SCORER_VERSION,
  };
}

export function scorePlanningChangeSet(
  changes: PlanningScoreChangeInput[],
  config?: ScoringConfigDocument,
): PlanningScoreResult[] {
  const resolved = config ?? defaultScoringConfig();
  return changes.map((change) => scorePlanningChange(change, resolved));
}

/** CLI-aligned brief score for golden parity when full graph context is present. */
export function scoreBriefFieldForCli(
  patched: ProjectTask,
  field: TaskBriefField,
  before: string,
  after: string,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  config?: ScoringConfigDocument,
): PlanningScoreResult {
  return scorePlanningChange(
    {
      change_id: `${patched.task_id}:${field}`,
      kind: 'brief_field',
      field,
      before,
      after,
      patched,
      tasks,
      edges,
    },
    config,
  );
}

export { deterministicBlastRadiusScore };