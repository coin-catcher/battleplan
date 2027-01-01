import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe, JsonPipe } from '@angular/common';
import { BattleplanStore } from '../../state/battleplan-store.service';
import { CollapsibleSectionComponent } from '../collapsible-section/collapsible-section.component';
import { VirtualListComponent } from '../virtual-list/virtual-list.component';
import {
  amendmentLogEntryForAudit,
  analysisGraphFilterOptions,
  analysisGraphPartitionRows,
  buildProjectAnalysisHistoryRows,
  gapAuditOutcomeLabel,
  partitionLabel,
  pendingStructuralForAudit,
  type ProjectAnalysisHistoryRow,
} from '../../core/project-analysis-view';
import { resolveGapAuditHostTask } from '../../core/gap-audit-host';
import type { ProjectTask } from '../../core/models';

@Component({
  selector: 'app-project-analysis-tab',
  standalone: true,
  imports: [FormsModule, DatePipe, JsonPipe, CollapsibleSectionComponent, VirtualListComponent],
  templateUrl: './project-analysis-tab.component.html',
  styleUrl: './project-analysis-tab.component.scss',
})
export class ProjectAnalysisTabComponent {
  readonly store = inject(BattleplanStore);

  readonly graphFilter = signal<string | 'all'>('all');
  readonly expandedAuditId = signal<string | null>(null);

  constructor() {
    effect(() => {
      const rows = this.historyRows();
      if (rows.length === 1) {
        const sole = rows[0]!.audit_id;
        if (this.expandedAuditId() !== sole) this.expandedAuditId.set(sole);
      }
    });
  }

  readonly graphFilterOptions = computed(() => {
    const options = analysisGraphFilterOptions(this.store.project());
    return options.length ? options : [];
  });

  readonly historyRows = computed(() =>
    buildProjectAnalysisHistoryRows(this.store.project(), this.store.tasks(), this.graphFilter()),
  );

  readonly expandedHistoryRow = computed(() => {
    const auditId = this.expandedAuditId();
    if (!auditId) return null;
    return this.historyRows().find((row) => row.audit_id === auditId) ?? null;
  });

  readonly historySummary = computed(() => {
    const count = this.historyRows().length;
    return count === 0 ? 'No audits yet' : `${count} audit${count === 1 ? '' : 's'}`;
  });

  readonly graphRunRows = computed(() => {
    const project = this.store.project();
    const run = this.store.graphOrchestrationRun();
    if (!project || !run) return [];
    const host = resolveGapAuditHostTask(project, this.store.tasks(), run);
    if (!host) return [];
    return analysisGraphPartitionRows(project, this.store.tasks(), host.task_id);
  });

  readonly tasksInAnalyze = computed(() =>
    this.store.tasks().filter((task) => task.status === 'ANALYZE'),
  );

  readonly tasksInAnalyzeSummary = computed(() => {
    const count = this.tasksInAnalyze().length;
    return count === 0 ? 'None' : `${count} task${count === 1 ? '' : 's'}`;
  });

  readonly gapAuditInFlight = computed(() => this.store.orchestrationGapAuditInFlight());
  readonly pendingStructural = computed(() => this.store.orchestrationPendingStructural());
  readonly amendmentLog = computed(() => this.store.orchestrationGapAuditAmendmentLog());

  outcomeLabel(outcome: ProjectAnalysisHistoryRow['outcome']): string {
    return gapAuditOutcomeLabel(outcome);
  }

  graphPartitionLabel = partitionLabel;

  analyzePhaseLabel(task: ProjectTask): string {
    return task.analyze_state?.phase ?? 'analyze';
  }

  trackHistoryRow(row: ProjectAnalysisHistoryRow): string {
    return row.audit_id;
  }

  toggleAuditDetail(auditId: string): void {
    this.expandedAuditId.update((current) => (current === auditId ? null : auditId));
  }

  amendmentFor(auditId: string) {
    return amendmentLogEntryForAudit(this.amendmentLog(), auditId);
  }

  pendingStructuralFor(auditId: string) {
    return pendingStructuralForAudit(this.pendingStructural(), auditId);
  }

  canRevertAmendment(auditId: string): boolean {
    const entry = this.amendmentFor(auditId);
    return Boolean(entry && !entry.reverted_at && entry.patches.length > 0);
  }

  async runAnalysis(graphId: string): Promise<void> {
    await this.store.runGraphAnalysisNow(graphId);
  }

  async revertAmendment(auditId: string): Promise<void> {
    await this.store.revertGapAuditAmendment(auditId);
  }

  async approveStructural(auditId: string): Promise<void> {
    if (this.pendingStructuralFor(auditId)) {
      await this.store.approveOrchestrationStructuralProposal();
    }
  }

  async rejectStructural(auditId: string): Promise<void> {
    if (this.pendingStructuralFor(auditId)) {
      await this.store.rejectOrchestrationStructuralProposal();
    }
  }

  openApprovals(): void {
    this.store.openNeedsAttentionApprovals();
  }

  analysisRunDisabled(): boolean {
    return this.store.busy()
      || !this.store.graphOrchestrationActive()
      || Boolean(this.gapAuditInFlight())
      || this.pendingStructural()?.status === 'pending';
  }
}