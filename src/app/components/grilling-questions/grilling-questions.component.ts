import { Component, input, output } from '@angular/core';
import type { GrillingQuestion } from '../../core/agent-interaction-prompt';
import { grillingQuestionHasFullFormat } from '../../core/grilling-format-contract';

@Component({
  selector: 'app-grilling-questions',
  standalone: true,
  templateUrl: './grilling-questions.component.html',
  styleUrl: './grilling-questions.component.scss',
})
export class GrillingQuestionsComponent {
  readonly questions = input.required<GrillingQuestion[]>();
  readonly askFullDetails = output<GrillingQuestion>();

  hasFullFormat(question: GrillingQuestion): boolean {
    return grillingQuestionHasFullFormat(question);
  }

  trackQuestion(question: GrillingQuestion): string {
    return question.id;
  }
}