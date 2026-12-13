import { describe, expect, it } from 'vitest';
import {
  formatGrillingReplyAcceptRecommendations,
  parseGrillingQuestions,
  resolveAgentInteractionPrompt,
  extractBuildSpecMarkdown,
} from './agent-interaction-prompt';
import type { ChatMessage } from './models';

describe('parseGrillingQuestions', () => {
  it('parses frontier Q blocks with recommendations', () => {
    const text = `❓ **Q1** - **Auth model**: Password or SSO?

➡️ Start with SSO

---

❓ **Q2** - **Datastore**: Postgres or SQLite?

➡️ Postgres`;
    const questions = parseGrillingQuestions(text);
    expect(questions).toHaveLength(2);
    expect(questions[0].title).toBe('Auth model');
    expect(questions[0].recommendedAnswer).toBe('Start with SSO');
  });
});

describe('resolveAgentInteractionPrompt', () => {
  it('detects build spec in assistant markdown', () => {
    const messages: ChatMessage[] = [{
      message_id: 'm1',
      scope: 'task',
      project_id: 'p1',
      task_id: 't1',
      role: 'assistant',
      content: '## Build spec\n\nDo X.\n\nClick Build when ready.',
      created_at: '',
    }];
    const prompt = resolveAgentInteractionPrompt({
      messages,
      taskId: 't1',
      taskStatus: 'REVIEW',
    });
    expect(prompt?.kind).toBe('build_spec');
  });

  it('detects grilling without structured blocks', () => {
    const messages: ChatMessage[] = [{
      message_id: 'm1',
      scope: 'project',
      project_id: 'p1',
      role: 'assistant',
      content: 'There are multiple decisions we need to make first: use A or B?',
      created_at: '',
    }];
    const prompt = resolveAgentInteractionPrompt({
      messages,
      projectId: 'p1',
      taskStatus: 'REVIEW',
    });
    expect(prompt?.kind).toBe('grilling');
  });
});

describe('extractBuildSpecMarkdown', () => {
  it('finds build spec header', () => {
    expect(extractBuildSpecMarkdown('# Build spec\n\nDetails'))?.toContain('Build spec');
  });
});

describe('formatGrillingReplyAcceptRecommendations', () => {
  it('formats structured answers', () => {
    const text = formatGrillingReplyAcceptRecommendations([
      { id: 'q1', title: 'A', body: '', recommendedAnswer: 'Yes' },
    ]);
    expect(text).toContain('Q1 (A): Yes');
  });
});