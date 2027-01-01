import type { GrillingQuestion, GrillingQuestionOption } from './agent-interaction-prompt';

/** Application-wide, non-configurable grilling format for every Battleplan agent turn. */
export const GRILLING_FORMAT_CONTRACT_MARKER = 'BATTLEPLAN_GRILLING_FORMAT (required)';

export const GRILLING_FORMAT_CONTRACT = [
  `${GRILLING_FORMAT_CONTRACT_MARKER}:`,
  'Whenever you ask the human for clarification or a decision (grilling), each question MUST include:',
  '(1) a plain description of the decision and why it matters,',
  '(2) every option,',
  '(3) pros and cons of each option,',
  '(4) the recommended option with reasoning,',
  '(5) a concrete scenario showing what each option would do in practice.',
  'Use the plain-line token block below per question (no markdown code fences; one token or KEY per line).',
  'You may also keep the legacy ❓ **Qn** - **title** header for Battleplan UI numbering, but REQUIRED fields must appear as KEY lines.',
  '',
  'Per-question template:',
  'GRILLING_Q: Q1',
  'TITLE: Short decision title',
  'DESCRIPTION: Why this decision matters in plain language.',
  'OPTION: Option A label',
  'PROS: Benefits of option A',
  'CONS: Downsides of option A',
  'OPTION: Option B label',
  'PROS: ...',
  'CONS: ...',
  'RECOMMENDED: Option A label',
  'RATIONALE: Why that option is best here.',
  'SCENARIO: Concrete example of what happens if the human picks each option.',
  '',
  'If every decision is already clear and no human input is needed, end with NO_HUMAN_REVIEW_NEEDED on its own line.',
].join('\n');

export function grillingFormatContractBlock(): string {
  return GRILLING_FORMAT_CONTRACT;
}

/** Steer when parsed UI question is missing required grilling fields. */
export function buildGrillingFullDetailsSteerMessage(question: GrillingQuestion): string {
  const label = question.title?.trim() || question.id;
  return [
    `Your last message included grilling question "${label}" without the full ${GRILLING_FORMAT_CONTRACT_MARKER}.`,
    'Re-emit that question using the required plain-line tokens (DESCRIPTION, every OPTION with PROS and CONS, RECOMMENDED, RATIONALE, SCENARIO).',
    'Keep other questions unchanged; only expand the incomplete one(s).',
  ].join(' ');
}

const FIELD_RE = /^(DESCRIPTION|OPTION|PROS|CONS|RECOMMENDED|RATIONALE|SCENARIO|TITLE):\s*(.*)$/i;

export function parseGrillingQuestionFields(block: string): Partial<GrillingQuestion> {
  const lines = block.split('\n');
  const patch: Partial<GrillingQuestion> = {};
  let currentOption: GrillingQuestionOption | null = null;
  const options: GrillingQuestionOption[] = [];

  const flushOption = (): void => {
    if (currentOption?.label.trim()) {
      options.push(currentOption);
    }
    currentOption = null;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line === '---') continue;
    const match = line.match(FIELD_RE);
    if (!match) continue;
    const key = match[1].toUpperCase();
    const value = match[2].trim();
    if (!value && key !== 'OPTION') continue;

    switch (key) {
      case 'TITLE':
        patch.title = value;
        break;
      case 'DESCRIPTION':
        patch.description = value;
        break;
      case 'OPTION':
        flushOption();
        currentOption = { label: value, pros: undefined, cons: undefined };
        break;
      case 'PROS':
        if (currentOption) currentOption.pros = value;
        break;
      case 'CONS':
        if (currentOption) currentOption.cons = value;
        break;
      case 'RECOMMENDED':
        patch.recommendedOption = value;
        patch.recommendedAnswer = value;
        break;
      case 'RATIONALE':
        patch.rationale = value;
        break;
      case 'SCENARIO':
        patch.scenario = value;
        break;
      default:
        break;
    }
  }
  flushOption();
  if (options.length > 0) patch.options = options;
  return patch;
}

export function mergeGrillingQuestionFields(base: GrillingQuestion, block: string): GrillingQuestion {
  const patch = parseGrillingQuestionFields(block);
  return {
    ...base,
    ...patch,
    title: patch.title?.trim() || base.title,
    options: patch.options?.length ? patch.options : base.options,
    recommendedAnswer: patch.recommendedAnswer ?? base.recommendedAnswer,
    recommendedOption: patch.recommendedOption ?? base.recommendedOption,
  };
}

export function grillingQuestionHasFullFormat(question: GrillingQuestion): boolean {
  const description = question.description?.trim() || question.body?.trim();
  if (!description) return false;
  const options = question.options ?? [];
  if (options.length < 2) return false;
  if (!options.every((o) => o.label.trim() && o.pros?.trim() && o.cons?.trim())) return false;
  const rec = question.recommendedOption?.trim() || question.recommendedAnswer?.trim();
  if (!rec) return false;
  if (!question.rationale?.trim()) return false;
  if (!question.scenario?.trim()) return false;
  return true;
}