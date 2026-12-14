import type { GrillingQuestion } from './agent-interaction-prompt';

export interface CursorRunStreamSnapshot {
  text: string;
  pendingQuestions: GrillingQuestion[];
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function pushQuestion(
  out: GrillingQuestion[],
  seen: Set<string>,
  input: { id?: string; title: string; body: string; options?: string[]; recommended?: string },
): void {
  const key = `${input.title}:${input.body.slice(0, 120)}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({
    id: input.id ?? `q${out.length + 1}`,
    title: input.title,
    body: input.body,
    recommendedAnswer: input.recommended,
  });
}

/** Parse Cursor SSE `data:` payloads for assistant text and question dialogs. */
export function extractStreamInteractionText(data: Record<string, unknown>, append: (text: string) => void): void {
  if (typeof data['text'] === 'string') append(data['text']);
  if (typeof data['delta'] === 'string') append(data['delta']);
  const content = asRecord(data['content']);
  if (typeof content['text'] === 'string') append(content['text']);
  const type = String(data['type'] ?? data['subtype'] ?? '');
  if (type.includes('text') && typeof data['textDelta'] === 'string') append(data['textDelta']);
}

export function extractStreamQuestions(data: Record<string, unknown>, out: GrillingQuestion[], seen: Set<string>): void {
  const type = String(data['type'] ?? data['kind'] ?? data['subtype'] ?? '').toLowerCase();
  const interaction = asRecord(data['interaction']);
  const questionRecord = asRecord(data['question'] ?? interaction['question'] ?? data['userQuestion']);
  const prompt = String(
    data['prompt']
    ?? data['questionText']
    ?? questionRecord['text']
    ?? questionRecord['prompt']
    ?? interaction['prompt']
    ?? '',
  ).trim();
  const rawOptions = data['options']
    ?? data['choices']
    ?? questionRecord['options']
    ?? questionRecord['choices']
    ?? interaction['options'];
  const options = Array.isArray(rawOptions)
    ? rawOptions.map((item) => String(item).trim()).filter(Boolean)
    : [];
  const isQuestion = type.includes('question')
    || type.includes('user_input')
    || type.includes('interaction')
    || Boolean(prompt && options.length > 0);
  if (!isQuestion || !prompt) return;
  const body = options.length > 0
    ? options.map((option, index) => `${index + 1}. ${option}`).join('\n')
    : 'Reply in the chat with your answer.';
  pushQuestion(out, seen, {
    title: prompt,
    body,
    options,
    recommended: options[0],
  });
}

export function parseCursorRunStreamBody(body: string): CursorRunStreamSnapshot {
  let assistant = '';
  let resultText = '';
  const pendingQuestions: GrillingQuestion[] = [];
  const seenQuestions = new Set<string>();

  for (const chunk of body.split('\n\n')) {
    const lines = chunk.split('\n');
    let event = '';
    for (const line of lines) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      if (!line.startsWith('data:')) continue;
      try {
        const data = JSON.parse(line.slice(5).trim()) as Record<string, unknown>;
        if (event === 'assistant') extractStreamInteractionText(data, (text) => { assistant += text; });
        if (event === 'interaction_update') {
          extractStreamInteractionText(data, (text) => { assistant += text; });
          extractStreamQuestions(data, pendingQuestions, seenQuestions);
        }
        if (event === 'result') {
          if (typeof data['text'] === 'string') resultText = data['text'];
          else {
            const nested = asRecord(data['output']);
            if (typeof nested['text'] === 'string') resultText = nested['text'];
          }
        }
        extractStreamQuestions(data, pendingQuestions, seenQuestions);
      } catch {
        continue;
      }
    }
  }

  return {
    text: (resultText.trim() || assistant.trim()),
    pendingQuestions,
  };
}