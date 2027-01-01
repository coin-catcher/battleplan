import { Component, computed, inject, input, output } from '@angular/core';
import { BattleplanStore } from '../../state/battleplan-store.service';

export type NeedsAttentionTab = 'approvals' | 'conflicts' | 'pending';

@Component({
  selector: 'app-needs-attention-drawer',
  standalone: true,
  templateUrl: './needs-attention-drawer.component.html',
  styleUrl: './needs-attention-drawer.component.scss',
})
export class NeedsAttentionDrawerComponent {
  readonly store = inject(BattleplanStore);

  readonly open = input(false);
  readonly activeTab = input<NeedsAttentionTab>('approvals');

  readonly tabChange = output<NeedsAttentionTab>();
  readonly closeDrawer = output<void>();

  readonly structural = computed(() => this.store.orchestrationPendingStructural());
  readonly conflicts = computed(() => this.store.decisionConflictsPending() ?? []);
  readonly approvalsCount = computed(() => (this.structural()?.status === 'pending' ? 1 : 0));
  readonly conflictsCount = computed(() =>
    (this.conflicts() ?? []).filter((row) => row.status === 'pending').length,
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

  async resolveConflict(conflictId: string, status: 'resolved' | 'dismissed'): Promise<void> {
    await this.store.resolveDecisionConflict(conflictId, status);
  }
}