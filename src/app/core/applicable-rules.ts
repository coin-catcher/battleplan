import type { DecisionLedgerEntry } from './decision-ledger';
import { decisionScopeMatchesTask } from './decision-ledger';
import type { ProjectTask } from './models';
import { resolveBindingMajorMinor, type VersionLineDocument } from './version-line';

export type DecisionRuleType = 'epoch' | 'graph' | 'project';

export interface ApplicableRulesContext {
  project_id: string;
  graph_id?: string;
  task_id?: string;
  ledger_epoch?: number;
  binding_major_minor: string;
  withheld_decision_ids?: string[];
}

export interface ApplicableRulesResult {
  binding_rules: DecisionLedgerEntry[];
  upcoming_rules: DecisionLedgerEntry[];
  excluded_counts: Record<string, number>;
}

const TYPE_RANK: Record<DecisionRuleType, number> = { epoch: 2, graph: 1, project: 0 };

export function ruleTypeOf(entry: DecisionLedgerEntry): DecisionRuleType {
  const tags = entry.tags ?? [];
  const tag = tags.find((t) => t.startsWith('rule_type:'));
  if (tag) {
    const value = tag.slice('rule_type:'.length) as DecisionRuleType;
    if (value === 'epoch' || value === 'graph' || value === 'project') return value;
  }
  if (entry.scope.kind === 'graph') return 'graph';
  if (entry.scope.kind === 'project' || entry.scope.kind === 'cross_graph') return 'project';
  return 'graph';
}

function semverToTuple(line: string): [number, number] {
  const parts = line.trim().split('.');
  const major = Number(parts[0] ?? 0);
  const minor = Number(parts[1] ?? 0);
  return [Number.isFinite(major) ? major : 0, Number.isFinite(minor) ? minor : 0];
}

export function isEffectiveWindow(entry: DecisionLedgerEntry, bindingMajorMinor: string): 'binding' | 'upcoming' | 'expired' {
  const from = entry.tags?.find((t) => t.startsWith('effective_from:'))?.slice('effective_from:'.length);
  const until = entry.tags?.find((t) => t.startsWith('effective_until:'))?.slice('effective_until:'.length);
  const binding = semverToTuple(bindingMajorMinor);
  if (from?.trim()) {
    const f = semverToTuple(from);
    if (f[0] > binding[0] || (f[0] === binding[0] && f[1] > binding[1])) return 'upcoming';
  }
  if (until?.trim()) {
    const u = semverToTuple(until);
    if (u[0] < binding[0] || (u[0] === binding[0] && u[1] < binding[1])) return 'expired';
  }
  return 'binding';
}

export function isBindingDecision(entry: DecisionLedgerEntry): boolean {
  return entry.status === 'active';
}

function scopeNarrowness(entry: DecisionLedgerEntry): number {
  switch (entry.scope.kind) {
    case 'subtree': return 3;
    case 'graph': return 2;
    case 'project': return 1;
    default: return 0;
  }
}

function conflictKey(entry: DecisionLedgerEntry): string {
  return entry.dedupe_key ?? entry.decision_id;
}

/** PR-2 precedence: supersede heads, then narrower scope, then epoch > graph > project. */
export function extractApplicableRules(
  entries: DecisionLedgerEntry[],
  task: ProjectTask,
  context: ApplicableRulesContext,
): ApplicableRulesResult {
  const withheld = new Set(context.withheld_decision_ids ?? []);
  const excluded_counts: Record<string, number> = {
    inactive: 0,
    scope: 0,
    upcoming: 0,
    expired: 0,
    withheld: 0,
  };
  const candidates: DecisionLedgerEntry[] = [];
  for (const entry of entries) {
    if (!isBindingDecision(entry)) {
      excluded_counts['inactive'] = (excluded_counts['inactive'] ?? 0) + 1;
      continue;
    }
    if (withheld.has(entry.decision_id)) {
      excluded_counts['withheld'] = (excluded_counts['withheld'] ?? 0) + 1;
      continue;
    }
    if (!decisionScopeMatchesTask(entry, task)) {
      excluded_counts['scope'] = (excluded_counts['scope'] ?? 0) + 1;
      continue;
    }
    const window = isEffectiveWindow(entry, context.binding_major_minor);
    if (window === 'upcoming') {
      excluded_counts['upcoming'] = (excluded_counts['upcoming'] ?? 0) + 1;
      candidates.push(entry);
      continue;
    }
    if (window === 'expired') {
      excluded_counts['expired'] = (excluded_counts['expired'] ?? 0) + 1;
      continue;
    }
    candidates.push(entry);
  }

  const byKey = new Map<string, DecisionLedgerEntry>();
  for (const entry of candidates) {
    const key = conflictKey(entry);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, entry);
      continue;
    }
    const existingType = TYPE_RANK[ruleTypeOf(existing)];
    const nextType = TYPE_RANK[ruleTypeOf(entry)];
  const existingNarrow = scopeNarrowness(existing);
    const nextNarrow = scopeNarrowness(entry);
    if (nextNarrow > existingNarrow || (nextNarrow === existingNarrow && nextType > existingType)) {
      byKey.set(key, entry);
    }
  }

  const binding_rules: DecisionLedgerEntry[] = [];
  const upcoming_rules: DecisionLedgerEntry[] = [];
  for (const entry of byKey.values()) {
    const window = isEffectiveWindow(entry, context.binding_major_minor);
    if (window === 'upcoming') upcoming_rules.push(entry);
    else if (window === 'binding') binding_rules.push(entry);
  }
  binding_rules.sort((a, b) => a.decision_id.localeCompare(b.decision_id));
  upcoming_rules.sort((a, b) => a.decision_id.localeCompare(b.decision_id));

  return { binding_rules, upcoming_rules, excluded_counts };
}

export function applicableRulesFromLedger(input: {
  entries: DecisionLedgerEntry[];
  task: ProjectTask;
  context: Omit<ApplicableRulesContext, 'binding_major_minor'> & { version_line?: VersionLineDocument | null };
}): ApplicableRulesResult {
  const binding_major_minor = resolveBindingMajorMinor({ versionLine: input.context.version_line ?? null });
  return extractApplicableRules(input.entries, input.task, {
    ...input.context,
    binding_major_minor,
  });
}