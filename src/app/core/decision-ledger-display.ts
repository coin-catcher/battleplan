import {
  extractApplicableRules,
  isEffectiveWindow,
  ruleTypeOf,
  type ApplicableRulesResult,
} from './applicable-rules';
import type { DecisionLedgerEntry } from './decision-ledger';
import type { VersionLineDocument } from './version-line';
import { resolveBindingMajorMinor } from './version-line';

export type DecisionDisplayBadge =
  | 'Binding'
  | 'Upcoming'
  | 'Expired'
  | 'Superseded'
  | 'Revoked'
  | 'Pending confirm'
  | 'Graph rule'
  | 'Project rule'
  | 'Epoch rule'
  | 'Inferred';

export function ruleTypeBadge(entry: DecisionLedgerEntry): DecisionDisplayBadge {
  const type = ruleTypeOf(entry);
  if (type === 'epoch') return 'Epoch rule';
  if (type === 'project') return 'Project rule';
  return 'Graph rule';
}

export function ledgerEntryBadges(
  entry: DecisionLedgerEntry,
  bindingMajorMinor: string,
): DecisionDisplayBadge[] {
  const badges: DecisionDisplayBadge[] = [ruleTypeBadge(entry)];
  if (entry.status === 'superseded') badges.push('Superseded');
  if (entry.status === 'revoked') badges.push('Revoked');
  if (entry.tags?.includes('pending_confirm')) badges.push('Pending confirm');
  if (entry.tags?.some((t) => t.startsWith('blast_radius:'))) badges.push('Inferred');
  if (entry.status === 'active') {
    const window = isEffectiveWindow(entry, bindingMajorMinor);
    if (window === 'binding') badges.push('Binding');
    if (window === 'upcoming') badges.push('Upcoming');
    if (window === 'expired') badges.push('Expired');
  }
  return badges;
}

export function bindingMajorMinorForProject(versionLine: VersionLineDocument | null | undefined): string {
  return resolveBindingMajorMinor({ versionLine: versionLine ?? null });
}

export function upcomingRulesForLedger(
  entries: DecisionLedgerEntry[],
  bindingMajorMinor: string,
): DecisionLedgerEntry[] {
  return entries
    .filter((entry) => entry.status === 'active' && isEffectiveWindow(entry, bindingMajorMinor) === 'upcoming')
    .sort((a, b) => a.decision_id.localeCompare(b.decision_id));
}