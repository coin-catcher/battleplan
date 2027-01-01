import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BattleplanStore } from '../../state/battleplan-store.service';
import type { DecisionLedgerEntry } from '../../core/decision-ledger';
import {
  bindingMajorMinorForProject,
  ledgerEntryBadges,
  upcomingRulesForLedger,
} from '../../core/decision-ledger-display';
import { ledgerEntryProvenanceLabel } from '../../core/decision-ledger-ui';
import { VirtualListComponent } from '../virtual-list/virtual-list.component';
import { CollapsibleSectionComponent } from '../collapsible-section/collapsible-section.component';

type StatusFilter = 'all' | 'active' | 'superseded' | 'revoked';

@Component({
  selector: 'app-project-decisions-tab',
  standalone: true,
  imports: [FormsModule, VirtualListComponent, CollapsibleSectionComponent],
  templateUrl: './project-decisions-tab.component.html',
  styleUrl: './project-decisions-tab.component.scss',
})
export class ProjectDecisionsTabComponent {
  readonly store = inject(BattleplanStore);

  readonly statusFilter = signal<StatusFilter>('all');
  readonly tagFilter = signal('');
  readonly scopeFilter = signal('');
  readonly editingId = signal<string | null>(null);
  readonly editChosen = signal('');
  readonly editRationale = signal('');
  readonly createOpen = signal(false);
  readonly createId = signal('');
  readonly createQuestion = signal('');
  readonly createChosen = signal('');
  readonly createRationale = signal('');
  readonly createScope = signal<'project' | 'graph'>('project');
  readonly createGraphId = signal('');

  readonly bindingMm = computed(() => bindingMajorMinorForProject(null));
  readonly upcomingRules = computed(() =>
    upcomingRulesForLedger(this.store.decisionLedgerEntries(), this.bindingMm()),
  );

  readonly filteredEntries = computed(() => {
    let rows = [...this.store.decisionLedgerEntries()];
    const status = this.statusFilter();
    if (status !== 'all') rows = rows.filter((row) => row.status === status);
    const tag = this.tagFilter().trim().toLowerCase();
    if (tag) rows = rows.filter((row) => (row.tags ?? []).some((t) => t.toLowerCase().includes(tag)));
    const scope = this.scopeFilter().trim().toLowerCase();
    if (scope) {
      rows = rows.filter((row) => {
        if (scope === 'project') return row.scope.kind === 'project' || row.scope.kind === 'cross_graph';
        if (scope === 'graph') return row.scope.kind === 'graph';
        if (scope === 'epoch') return (row.tags ?? []).some((t) => t.includes('rule_type:epoch'));
        return true;
      });
    }
    return rows.sort((a, b) => b.decided_at.localeCompare(a.decided_at) || a.decision_id.localeCompare(b.decision_id));
  });

  badges(entry: DecisionLedgerEntry): string[] {
    return ledgerEntryBadges(entry, this.bindingMm());
  }

  trackEntry(entry: DecisionLedgerEntry): string {
    return entry.decision_id;
  }

  startEdit(entry: DecisionLedgerEntry): void {
    this.editingId.set(entry.decision_id);
    this.editChosen.set(entry.chosen_option);
    this.editRationale.set(entry.rationale ?? '');
  }

  cancelEdit(): void {
    this.editingId.set(null);
  }

  async saveEdit(entry: DecisionLedgerEntry): Promise<void> {
    await this.store.updateDecisionLedgerEntry(entry.decision_id, {
      chosen_option: this.editChosen().trim(),
      rationale: this.editRationale().trim() || undefined,
    });
    this.editingId.set(null);
    await this.store.loadDecisionLedger();
  }

  async revoke(entry: DecisionLedgerEntry): Promise<void> {
    await this.store.revokeDecisionLedgerEntry(entry.decision_id);
    await this.store.loadDecisionLedger();
  }

  async supersede(entry: DecisionLedgerEntry): Promise<void> {
    const chosen = window.prompt('Superseding option text', entry.chosen_option)?.trim();
    if (!chosen) return;
    const replacement: DecisionLedgerEntry = {
      ...entry,
      decision_id: `dec-${crypto.randomUUID()}`,
      chosen_option: chosen,
      decided_by: 'human',
      decided_at: new Date().toISOString(),
      status: 'active',
      supersedes: entry.decision_id,
    };
    await this.store.supersedeDecisionLedgerEntry(entry.decision_id, replacement);
    await this.store.loadDecisionLedger();
  }

  upcomingRulesSummary(): string {
    const n = this.upcomingRules().length;
    return `${n} upcoming`;
  }

  ledgerEntriesSummary(): string {
    const n = this.filteredEntries().length;
    return `${n} shown`;
  }

  provenanceLabel(entry: DecisionLedgerEntry): string {
    return ledgerEntryProvenanceLabel(entry, this.store.taskTitleById());
  }

  async submitCreate(): Promise<void> {
    await this.store.createDecisionLedgerEntry({
      decision_id: this.createId(),
      question: this.createQuestion(),
      chosen_option: this.createChosen(),
      rationale: this.createRationale() || undefined,
      scope: this.createScope(),
      graph_id: this.createGraphId() || undefined,
    });
    if (!this.store.error()) {
      this.createOpen.set(false);
      this.createId.set('');
      this.createQuestion.set('');
      this.createChosen.set('');
      this.createRationale.set('');
    }
  }
}