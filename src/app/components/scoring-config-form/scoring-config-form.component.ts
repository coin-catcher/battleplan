import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  defaultScoringConfig,
  validateScoringConfig,
  type ScoringConfigDocument,
  type ScoringConfigValidationError,
  type ScoringSignalRow,
} from '../../core/scoring-config';
import { CollapsibleSectionComponent } from '../collapsible-section/collapsible-section.component';

@Component({
  selector: 'app-scoring-config-form',
  standalone: true,
  imports: [FormsModule, CollapsibleSectionComponent],
  templateUrl: './scoring-config-form.component.html',
  styleUrl: './scoring-config-form.component.scss',
})
export class ScoringConfigFormComponent {
  readonly config = input.required<ScoringConfigDocument>();
  readonly busy = input(false);

  readonly saveConfig = output<ScoringConfigDocument>();
  readonly resetDefaults = output<void>();

  readonly draft = signal<ScoringConfigDocument>(defaultScoringConfig());
  readonly validationErrors = signal<ScoringConfigValidationError[]>([]);

  readonly canSave = computed(() => this.validationErrors().length === 0 && !this.busy());

  constructor() {
    effect(() => {
      const incoming = this.config();
      this.draft.set(structuredClone(incoming));
      this.validationErrors.set(validateScoringConfig(incoming));
    });
  }

  onDraftChange(): void {
    this.validationErrors.set(validateScoringConfig(this.draft()));
  }

  signalRows(band: 'brief' | 'decision'): ScoringSignalRow[] {
    const key = band === 'brief' ? 'brief_blast_radius' : 'decision_blast_radius';
    return this.draft()[key].signals;
  }

  updateSignalWeight(band: 'brief' | 'decision', index: number, weight: number): void {
    const key = band === 'brief' ? 'brief_blast_radius' : 'decision_blast_radius';
    const next = structuredClone(this.draft());
    next[key].signals[index] = { ...next[key].signals[index], weight };
    this.draft.set(next);
    this.onDraftChange();
  }

  updateSignalMandatory(band: 'brief' | 'decision', index: number, checked: boolean): void {
    const key = band === 'brief' ? 'brief_blast_radius' : 'decision_blast_radius';
    const next = structuredClone(this.draft());
    next[key].signals[index] = { ...next[key].signals[index], mandatory_review: checked };
    this.draft.set(next);
    this.onDraftChange();
  }

  updateBandRatio(band: 'brief' | 'decision', field: 'trigger_ratio' | 'lower_cutoff' | 'upper_cutoff', value: number): void {
    const key = band === 'brief' ? 'brief_blast_radius' : 'decision_blast_radius';
    const next = structuredClone(this.draft());
    next[key][field] = value;
    this.draft.set(next);
    this.onDraftChange();
  }

  updateGapAuditMax(value: number): void {
    const next = structuredClone(this.draft());
    next.gap_audit.gap_audit_max_new_tasks_per_audit = value;
    this.draft.set(next);
    this.onDraftChange();
  }

  updateMaxParallelTasks(value: number): void {
    const next = structuredClone(this.draft());
    next.orchestration.max_parallel_tasks = value;
    this.draft.set(next);
    this.onDraftChange();
  }

  save(): void {
    const errors = validateScoringConfig(this.draft());
    this.validationErrors.set(errors);
    if (errors.length) return;
    this.saveConfig.emit(structuredClone(this.draft()));
  }

  reset(): void {
    if (!confirm('Reset the form to package defaults? Nothing is committed until you Save.')) return;
    this.resetDefaults.emit();
  }
}