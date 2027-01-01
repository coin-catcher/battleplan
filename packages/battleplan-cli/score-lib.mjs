export const SCORER_VERSION = 'battleplan-scorer-3.0';

const DEFAULT_CONFIG = {
  schema_version: 1,
  brief_blast_radius: {
    trigger_ratio: 0.5,
    lower_cutoff: 0.3,
    upper_cutoff: 0.6,
    signals: [
      { id: 'status_done', mandatory_review: true },
    ],
  },
  decision_blast_radius: {
    trigger_ratio: 0.5,
    lower_cutoff: 0.3,
    upper_cutoff: 0.6,
    signals: [
      { id: 'auth_security', mandatory_review: true },
      { id: 'binding_language', mandatory_review: true },
    ],
  },
  gap_audit: { gap_audit_max_new_tasks_per_audit: 10 },
};

function tierFromScore(score) {
  if (score >= 60) return 'high';
  if (score >= 25) return 'medium';
  return 'low';
}

function bandNeedsImpact(ratio, tier, band, fired, signals) {
  const mandatory = signals.some((s) => s.mandatory_review && fired.includes(s.id));
  if (mandatory) return true;
  if (ratio > band.trigger_ratio) return true;
  if (tier === 'high' && ratio >= band.upper_cutoff) return true;
  return false;
}

function heuristicBriefDelta(before, after) {
  const delta = Math.abs((after ?? '').length - (before ?? '').length);
  let score = Math.min(80, Math.floor(delta / 8));
  const text = `${before ?? ''}\n${after ?? ''}`.toLowerCase();
  if (/\b(sso|auth|schema|migration|release)\b/.test(text)) score += 25;
  return score;
}

function scoreDecisionHeuristic(entry, band) {
  const text = `${entry.question ?? ''} ${entry.chosen_option ?? ''} ${entry.rationale ?? ''}`.toLowerCase();
  let weighted = 0;
  const max = 100;
  if (/\b(auth|security|sso|oauth|password)\b/.test(text)) weighted += 35;
  if (/\b(database|postgres|migration|schema)\b/.test(text)) weighted += 30;
  if (/\b(release|launch|production|ship)\b/.test(text)) weighted += 25;
  if (/\b(never|always|must not|binding)\b/.test(text)) weighted += 15;
  if (text.length > 120) weighted += 10;
  const ratio = Math.min(1, weighted / max);
  const tier = ratio >= 0.75 ? 'high' : ratio >= 0.45 ? 'medium' : 'low';
  const fired = [];
  if (/\b(auth|security|sso|oauth|password)\b/.test(text)) fired.push('auth_security');
  if (/\b(never|always|must not|binding)\b/.test(text)) fired.push('binding_language');
  const needs = bandNeedsImpact(ratio, tier, band, fired, band.signals ?? []);
  return { score: weighted, tier, ratio, fired_signals: fired, needs_impact_analysis: needs };
}

/**
 * @param {Array<Record<string, unknown>>} changes
 * @param {Record<string, unknown>} [config]
 */
export function scoreChangeSet(changes, config = DEFAULT_CONFIG) {
  const briefBand = config.brief_blast_radius ?? DEFAULT_CONFIG.brief_blast_radius;
  const decisionBand = config.decision_blast_radius ?? DEFAULT_CONFIG.decision_blast_radius;
  return changes.map((change) => {
    const changeId = String(change.change_id ?? 'change');
    if (change.kind === 'decision') {
      const result = scoreDecisionHeuristic(
        {
          question: change.before,
          chosen_option: change.after,
          rationale: change.rationale,
        },
        decisionBand,
      );
      return { change_id: changeId, ...result, scorer_version: SCORER_VERSION };
    }
    const score = heuristicBriefDelta(String(change.before ?? ''), String(change.after ?? ''));
    const tier = tierFromScore(score);
    const ratio = Math.min(1, score / 100);
    const fired = [];
    if (change.mandatory_review) fired.push('status_done');
    const needs = bandNeedsImpact(ratio, tier, briefBand, fired, briefBand.signals ?? []);
    return {
      change_id: changeId,
      score,
      tier,
      ratio,
      fired_signals: fired,
      needs_impact_analysis: needs,
      scorer_version: SCORER_VERSION,
    };
  });
}

export function loadScoringConfigFromObject(raw) {
  if (!raw || typeof raw !== 'object') return structuredClone(DEFAULT_CONFIG);
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    brief_blast_radius: { ...DEFAULT_CONFIG.brief_blast_radius, ...raw.brief_blast_radius },
    decision_blast_radius: { ...DEFAULT_CONFIG.decision_blast_radius, ...raw.decision_blast_radius },
    gap_audit: { ...DEFAULT_CONFIG.gap_audit, ...raw.gap_audit },
  };
}