export const SCORING_CONFIG_SCHEMA_VERSION = 1;
export const SCORER_VERSION = 'battleplan-scorer-3.0';

export interface ScoringSignalRow {
  id: string;
  label: string;
  weight: number;
  mandatory_review: boolean;
}

export interface ScoringBandConfig {
  trigger_ratio: number;
  lower_cutoff: number;
  upper_cutoff: number;
  signals: ScoringSignalRow[];
}

export const DEFAULT_MAX_PARALLEL_ORCHESTRATION_TASKS = 5;
export const MIN_MAX_PARALLEL_ORCHESTRATION_TASKS = 1;
export const MAX_MAX_PARALLEL_ORCHESTRATION_TASKS = 20;

export interface ScoringConfigDocument {
  schema_version: typeof SCORING_CONFIG_SCHEMA_VERSION;
  brief_blast_radius: ScoringBandConfig;
  decision_blast_radius: ScoringBandConfig;
  gap_audit: {
    gap_audit_max_new_tasks_per_audit: number;
  };
  orchestration: {
    max_parallel_tasks: number;
  };
}

export function scoringConfigGitPath(projectId: string): string {
  return `battleplan/projects/${projectId}/scoring_config.json`;
}

const DEFAULT_BRIEF_SIGNALS: ScoringSignalRow[] = [
  { id: 'dependent_count_tier', label: 'Dependent tasks', weight: 40, mandatory_review: false },
  { id: 'depth_tier', label: 'Dependency depth', weight: 30, mandatory_review: false },
  { id: 'cross_graph', label: 'Cross-graph dependents', weight: 20, mandatory_review: false },
  { id: 'status_done', label: 'DONE task edit', weight: 25, mandatory_review: true },
  { id: 'status_in_flight', label: 'DOING/REVIEW edit', weight: 20, mandatory_review: false },
  { id: 'deliverable_delta', label: 'Deliverable bullet delta', weight: 35, mandatory_review: false },
  { id: 'interface_tokens', label: 'New interface paths', weight: 30, mandatory_review: false },
  { id: 'textual_delta', label: 'Large text rewrite', weight: 40, mandatory_review: false },
];

const DEFAULT_DECISION_SIGNALS: ScoringSignalRow[] = [
  { id: 'auth_security', label: 'Auth / security keywords', weight: 35, mandatory_review: true },
  { id: 'database_schema', label: 'Database / schema', weight: 30, mandatory_review: false },
  { id: 'release_production', label: 'Release / production', weight: 25, mandatory_review: false },
  { id: 'binding_language', label: 'Binding language', weight: 15, mandatory_review: true },
  { id: 'long_rationale', label: 'Long rationale', weight: 10, mandatory_review: false },
];

export function defaultScoringConfig(): ScoringConfigDocument {
  return {
    schema_version: SCORING_CONFIG_SCHEMA_VERSION,
    brief_blast_radius: {
      trigger_ratio: 0.5,
      lower_cutoff: 0.3,
      upper_cutoff: 0.6,
      signals: DEFAULT_BRIEF_SIGNALS.map((s) => ({ ...s })),
    },
    decision_blast_radius: {
      trigger_ratio: 0.5,
      lower_cutoff: 0.3,
      upper_cutoff: 0.6,
      signals: DEFAULT_DECISION_SIGNALS.map((s) => ({ ...s })),
    },
    gap_audit: {
      gap_audit_max_new_tasks_per_audit: 10,
    },
    orchestration: {
      max_parallel_tasks: DEFAULT_MAX_PARALLEL_ORCHESTRATION_TASKS,
    },
  };
}

export function clampMaxParallelOrchestrationTasks(value: number): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_MAX_PARALLEL_ORCHESTRATION_TASKS;
  return Math.min(MAX_MAX_PARALLEL_ORCHESTRATION_TASKS, Math.max(MIN_MAX_PARALLEL_ORCHESTRATION_TASKS, n));
}

export function maxParallelTasksFromScoringConfig(
  config: ScoringConfigDocument | null | undefined,
): number {
  return clampMaxParallelOrchestrationTasks(config?.orchestration?.max_parallel_tasks ?? DEFAULT_MAX_PARALLEL_ORCHESTRATION_TASKS);
}

export function parseScoringConfigJson(raw: string): ScoringConfigDocument {
  const parsed = JSON.parse(raw) as Partial<ScoringConfigDocument>;
  return mergeScoringConfig(defaultScoringConfig(), parsed);
}

export function mergeScoringConfig(
  base: ScoringConfigDocument,
  patch: Partial<ScoringConfigDocument> | null | undefined,
): ScoringConfigDocument {
  if (!patch) return structuredClone(base);
  return {
    schema_version: SCORING_CONFIG_SCHEMA_VERSION,
    brief_blast_radius: {
      ...base.brief_blast_radius,
      ...patch.brief_blast_radius,
      signals: patch.brief_blast_radius?.signals ?? base.brief_blast_radius.signals,
    },
    decision_blast_radius: {
      ...base.decision_blast_radius,
      ...patch.decision_blast_radius,
      signals: patch.decision_blast_radius?.signals ?? base.decision_blast_radius.signals,
    },
    gap_audit: {
      ...base.gap_audit,
      ...patch.gap_audit,
    },
    orchestration: {
      ...base.orchestration,
      ...patch.orchestration,
    },
  };
}

export interface ScoringConfigValidationError {
  field: string;
  message: string;
}

export function validateScoringConfig(config: ScoringConfigDocument): ScoringConfigValidationError[] {
  const errors: ScoringConfigValidationError[] = [];
  const checkBand = (prefix: string, band: ScoringBandConfig): void => {
    if (band.trigger_ratio < 0 || band.trigger_ratio > 1) {
      errors.push({ field: `${prefix}.trigger_ratio`, message: 'Must be between 0 and 1' });
    }
    if (band.lower_cutoff < 0 || band.lower_cutoff > 1 || band.upper_cutoff < 0 || band.upper_cutoff > 1) {
      errors.push({ field: `${prefix}.cutoffs`, message: 'Cutoffs must be between 0 and 1' });
    }
    if (band.lower_cutoff >= band.upper_cutoff) {
      errors.push({ field: `${prefix}.cutoffs`, message: 'Lower cutoff must be less than upper cutoff' });
    }
    for (const row of band.signals) {
      if (row.weight < 0) {
        errors.push({ field: `${prefix}.signals.${row.id}.weight`, message: 'Weight must be ≥ 0' });
      }
    }
  };
  checkBand('brief_blast_radius', config.brief_blast_radius);
  checkBand('decision_blast_radius', config.decision_blast_radius);
  if (config.gap_audit.gap_audit_max_new_tasks_per_audit < 1) {
    errors.push({
      field: 'gap_audit.gap_audit_max_new_tasks_per_audit',
      message: 'Must be at least 1',
    });
  }
  const parallel = config.orchestration?.max_parallel_tasks;
  if (parallel == null || parallel < MIN_MAX_PARALLEL_ORCHESTRATION_TASKS || parallel > MAX_MAX_PARALLEL_ORCHESTRATION_TASKS) {
    errors.push({
      field: 'orchestration.max_parallel_tasks',
      message: `Must be between ${MIN_MAX_PARALLEL_ORCHESTRATION_TASKS} and ${MAX_MAX_PARALLEL_ORCHESTRATION_TASKS}`,
    });
  }
  return errors;
}

export function serializeScoringConfig(config: ScoringConfigDocument): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}