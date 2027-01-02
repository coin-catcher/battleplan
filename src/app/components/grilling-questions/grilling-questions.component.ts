import { Component, input, output } from '@angular/core';
import type { GrillingQuestion } from '../../core/agent-interaction-prompt';
import { grillingQuestionHasFullFormat } from '../../core/grilling-format-contract';
import type { DecisionLedgerEntry } from '../../core/decision-ledger';
import { ANSWERED_FROM_LEDGER_NOTE } from '../../core/decision-ledger-ui';

@Component({
  selector: 'app-grilling-questions',
  standalone: true,
  templateUrl: './grilling-questions.component.html',
  styleUrl: './grilling-questions.component.scss',
})
export class GrillingQuestionsComponent {
  readonly questions = input.required<GrillingQuestion[]>();
  /** When set, map question id → ledger row that already answers it. */
  readonly ledgerByQuestionId = input<Record<string, DecisionLedgerEntry>>({});
  readonly answeredFromLedgerNote = ANSWERED_FROM_LEDGER_NOTE;
  readonly askFullDetails = output<GrillingQuestion>();

  hasFullFormat(question: GrillingQuestion): boolean {
    return grillingQuestionHasFullFormat(question);
  }

  trackQuestion(question: GrillingQuestion): string {
    return question.id;
  }

  /** Legacy grilling headers often embed markdown emphasis; render as plain text in cards. */
  plainGrillingText(value: string | undefined): string {
    return (value ?? '').replace(/\*\*/g, '').trim();
  }
}