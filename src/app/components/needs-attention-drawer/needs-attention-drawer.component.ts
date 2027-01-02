import { Component, computed, inject, input, output, signal } from '@angular/core';
import { BattleplanStore } from '../../state/battleplan-store.service';
import { ExternalLinksClickDirective } from '../../core/external-link-click.directive';
import { mergeRecoveryNeedsAttentionReason } from '../../core/task-merge-recovery';

export type NeedsAttentionTab = 'approvals' | 'conflicts' | 'pending';

@Component({
  selector: 'app-needs-attention-drawer',
  standalone: true,
  imports: [ExternalLinksClickDirective],
  templateUrl: './needs-attention-drawer.component.html',
  styleUrl: './needs-attention-drawer.component.scss',
})
export class NeedsAttentionDrawerComponent {
  readonly store = inject(BattleplanStore);

  readonly open = input(false);
  readonly activeTab = input<NeedsAttentionTab>('approvals');

  readonly tabChange = output<NeedsAttentionTab>();
  readonly closeDrawer = output<void>();

  readonly mergeRecoveryTasks = computed(() => this.store.mergeRecoveryAttentionTasks());
  readonly mergeRecoveryReason = mergeRecoveryNeedsAttentionReason;
  readonly structural = computed(() => this.store.orchestrationPendingStructural());
  readonly conflicts = computed(() => this.store.decisionConflictsPending() ?? []);
  readonly reviews = computed(() => this.store.planningReviewsPending() ?? []);
  readonly confirms = computed(() => this.store.decisionConfirmsPending() ?? []);
  readonly developCi = computed(() => this.store.developCiAttention());
  readonly impactAttention = computed(() => this.store.impactAnalysisAttention());
  readonly amendmentLog = computed(() => this.store.orchestrationGapAuditAmendmentLog());

  readonly expandedReview = signal<string | null>(null);
  readonly diffPreview = signal<string>('');

  readonly approvalsCount = computed(() => {
    let n = this.structural()?.status === 'pending' ? 1 : 0;
    n += this.mergeRecoveryTasks().length;
    if (this.store.impactAnalysisNeedsAttention()) n += 1;
    if (this.store.developCiNeedsAttention()) n += 1;
    n += this.reviews().filter((r) => r.status === 'pending').length;
    return n;
  });
  readonly conflictsCount = computed(() =>
    this.conflicts().filter((row) => row.status === 'pending').length,
  );
  readonly pendingCount = computed(() =>
    this.confirms().filter((row) => row.status === 'pending').length,
  );

  selectTab(tab: NeedsAttentionTab): void {
    this.tabChange.emit(tab);
  }

  dismiss(): void {
    this.closeDrawer.emit();
  }

  async approveStructural(): Promise<void> {
    await this.store.approveOrchestrationStructuralProposal();
    this.closeDrawer.emit();
  }

  async rejectStructural(): Promise<void> {
    await this.store.rejectOrchestrationStructuralProposal();
    this.closeDrawer.emit();
  }

  async mergeReview(reviewId: string): Promise<void> {
    await this.store.mergePlanningReview(reviewId);
  }

  async rejectReview(reviewId: string): Promise<void> {
    await this.store.rejectPlanningReview(reviewId);
  }

  async mergeConflict(conflictId: string): Promise<void> {
    await this.store.mergeDecisionConflictReview(conflictId);
  }

  async rejectConflict(conflictId: string): Promise<void> {
    await this.store.rejectDecisionConflictReview(conflictId);
  }

  async confirmDecision(confirmId: string): Promise<void> {
    await this.store.confirmPendingDecision(confirmId);
  }

  async rejectDecisionConfirm(confirmId: string): Promise<void> {
    await this.store.rejectPendingDecision(confirmId);
  }

  async dismissImpactAttention(): Promise<void> {
    await this.store.clearImpactAnalysisAttention();
  }

  async refreshDevelopCi(): Promise<void> {
    await this.store.refreshDevelopCiAttention(true);
  }

  async mergeDevelopCiFix(): Promise<void> {
    await this.store.dispatchDevelopCiMergeFix();
  }

  async retryMergeRecovery(taskId: string): Promise<void> {
    await this.store.retryTaskMergeRecovery(taskId);
  }

  async revertAmendment(auditId: string): Promise<void> {
    await this.store.revertGapAuditAmendment(auditId);
  }

  async loadDiff(reviewBranch: string): Promise<void> {
    const summary = await this.store.comparePlanningReviewDiff(reviewBranch);
    const lines = summary.commits.map((c) => `${c.sha.slice(0, 7)} ${c.message.split('\n')[0]}`);
    this.diffPreview.set(
      `ahead ${summary.ahead_by}, behind ${summary.behind_by}\n${lines.join('\n') || '(no commits)'}`,
    );
  }

  toggleReviewDiff(reviewId: string, branch: string): void {
    if (this.expandedReview() === reviewId) {
      this.expandedReview.set(null);
      return;
    }
    this.expandedReview.set(reviewId);
    void this.loadDiff(branch);
  }
}