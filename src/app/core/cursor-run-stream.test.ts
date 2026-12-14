import { describe, expect, it } from 'vitest';
import { parseCursorRunStreamBody } from './cursor-run-stream';

describe('parseCursorRunStreamBody', () => {
  it('concatenates assistant deltas and prefers result text', () => {
    const body = [
      'event: assistant',
      'data: {"text":"Hello "}',
      '',
      'event: assistant',
      'data: {"delta":"world"}',
      '',
      'event: result',
      'data: {"text":"Hello world — final"}',
      '',
    ].join('\n');
    expect(parseCursorRunStreamBody(body).text).toBe('Hello world — final');
  });

  it('extracts interaction_update questions with options', () => {
    const body = [
      'event: interaction_update',
      'data: {"type":"user_input","prompt":"Pick a library","options":["A","B"]}',
      '',
    ].join('\n');
    const snap = parseCursorRunStreamBody(body);
    expect(snap.pendingQuestions).toHaveLength(1);
    expect(snap.pendingQuestions[0].title).toBe('Pick a library');
    expect(snap.pendingQuestions[0].body).toContain('1. A');
    expect(snap.pendingQuestions[0].recommendedAnswer).toBe('A');
  });
});