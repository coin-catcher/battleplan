import { describe, expect, it } from 'vitest';
import {
  formatGrillingReplyAcceptRecommendations,
  parseGrillingQuestions,
  resolveAgentInteractionPrompt,
  extractBuildSpecMarkdown,
  extractCursorPlanMarkdown,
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

  it('detects Cursor plan markdown without build spec header', () => {
    const messages: ChatMessage[] = [{
      message_id: 'm1',
      scope: 'task',
      project_id: 'p1',
      task_id: 't1',
      role: 'assistant',
      content: '# Plan\n\n## Overview\n\nImplement feature X.\n\nReady to build when you approve the plan.',
      created_at: '',
    }];
    const prompt = resolveAgentInteractionPrompt({
      messages,
      taskId: 't1',
      taskStatus: 'DONE',
    });
    expect(prompt?.kind).toBe('build_spec');
    expect(prompt?.title).toBe('Plan');
    expect(prompt?.buildSpecMarkdown).toContain('# Plan');
  });

  it('detects plan finished run with plan mode metadata', () => {
    const messages: ChatMessage[] = [
      {
        message_id: 'u1',
        scope: 'task',
        project_id: 'p1',
        task_id: 't1',
        role: 'user',
        content: 'Design the feature',
        run_id: 'run-1',
        created_at: '2026-01-01T00:00:00.000Z',
        cursor_run_mode: 'plan',
      },
      {
        message_id: 'm1',
        scope: 'task',
        project_id: 'p1',
        task_id: 't1',
        role: 'assistant',
        content: 'Here is the approach for the feature.',
        run_id: 'run-1',
        created_at: '2026-01-01T00:00:01.000Z',
      },
    ];
    const prompt = resolveAgentInteractionPrompt({
      messages,
      taskId: 't1',
      taskStatus: 'DOING',
      latestAgentRun: {
        status: 'FINISHED',
        result: 'Here is the approach for the feature.',
        mode: 'plan',
      },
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

  it('prefers plan panel over grilling when plan header is present', () => {
    const messages: ChatMessage[] = [{
      message_id: 'm1',
      scope: 'task',
      project_id: 'p1',
      task_id: 't1',
      role: 'assistant',
      content: '# Plan\n\nWhich option? A or B? Ready to build when approved.',
      created_at: '',
    }];
    const prompt = resolveAgentInteractionPrompt({
      messages,
      taskId: 't1',
      taskStatus: 'REVIEW',
    });
    expect(prompt?.kind).toBe('build_spec');
  });
});

describe('extractBuildSpecMarkdown', () => {
  it('finds build spec header', () => {
    expect(extractBuildSpecMarkdown('# Build spec\n\nDetails'))?.toContain('Build spec');
  });
});

describe('extractCursorPlanMarkdown', () => {
  it('finds plan header', () => {
    expect(extractCursorPlanMarkdown('# Implementation plan\n\nSteps'))?.toContain('Implementation plan');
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