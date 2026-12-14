import { describe, expect, it } from 'vitest';
import type { ChatArtifact, ChatMessage } from './models';
import {
  buildAlreadyAcknowledged,
  CURSOR_EXECUTE_PLAN_USER_MESSAGE,
  formatGrillingReplyAcceptRecommendations,
  parseGrillingQuestions,
  resolveAgentInteractionPrompt,
  resolvePlanBuildEligibility,
  orchestrationShouldAutoExecutePlanBuild,
  extractBuildSpecMarkdown,
  extractCursorPlanMarkdown,
} from './agent-interaction-prompt';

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

  it('prefers stream dialog questions over transcript grilling', () => {
    const messages: ChatMessage[] = [{
      message_id: 'm1',
      scope: 'task',
      project_id: 'p1',
      task_id: 't1',
      role: 'assistant',
      content: 'Working on it.',
      created_at: '',
    }];
    const prompt = resolveAgentInteractionPrompt({
      messages,
      taskId: 't1',
      taskStatus: 'REVIEW',
      pendingCursorQuestions: [{ id: 'q1', title: 'Pick DB', body: '1. Postgres\n2. SQLite' }],
    });
    expect(prompt?.kind).toBe('grilling');
    expect(prompt?.questions[0].title).toBe('Pick DB');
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

  it('does not treat generic plan-mode prose as build-eligible', () => {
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
    expect(resolvePlanBuildEligibility({
      messages,
      taskId: 't1',
      taskStatus: 'DOING',
      latestAgentRun: {
        status: 'FINISHED',
        result: 'Here is the approach for the feature.',
        mode: 'plan',
      },
    })).toBeNull();
  });

  it('detects plan finished with plan artifact path', () => {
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
        content: 'I created a plan — see artifacts/plans/feature.plan.md',
        run_id: 'run-1',
        created_at: '2026-01-01T00:00:01.000Z',
      },
    ];
    const artifacts: ChatArtifact[] = [{
      scope: 'task',
      project_id: 'p1',
      task_id: 't1',
      path: 'plans/feature.plan.md',
      name: 'feature.plan.md',
      content_type: 'text',
      text: '# Plan\n\n## Steps\n\nDo the work.',
      updated_at: '2026-01-01T00:00:02.000Z',
    }];
    const eligible = resolvePlanBuildEligibility({
      messages,
      artifacts,
      taskId: 't1',
      taskStatus: 'DOING',
      latestAgentRun: { status: 'FINISHED', mode: 'plan', result: messages[1].content },
    });
    expect(eligible?.planMarkdown).toContain('# Plan');
  });

  it('orchestrationShouldAutoExecutePlanBuild is true only while graph orchestration runs', () => {
    const messages: ChatMessage[] = [
      {
        message_id: 'u1',
        scope: 'task',
        project_id: 'p1',
        task_id: 't1',
        role: 'user',
        content: 'Design it',
        run_id: 'run-1',
        created_at: '',
        cursor_run_mode: 'plan',
      },
      {
        message_id: 'a1',
        scope: 'task',
        project_id: 'p1',
        task_id: 't1',
        role: 'assistant',
        content: '# Plan\n\n## Overview\n\nWork.\n\nReady to build when you approve the plan.',
        run_id: 'run-1',
        created_at: '',
      },
    ];
    const input = {
      messages,
      taskId: 't1',
      taskStatus: 'DOING',
      latestAgentRun: { status: 'FINISHED', mode: 'plan' as const },
    };
    expect(orchestrationShouldAutoExecutePlanBuild({ ...input, orchestrationRunning: false })).toBe(false);
    expect(orchestrationShouldAutoExecutePlanBuild({ ...input, orchestrationRunning: true })).toBe(true);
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

describe('buildAlreadyAcknowledged', () => {
  it('recognizes execute-plan user message after assistant turn', () => {
    const messages: ChatMessage[] = [
      {
        message_id: 'm1',
        scope: 'task',
        project_id: 'p1',
        task_id: 't1',
        role: 'assistant',
        content: '# Plan\n\nWork',
        created_at: '1',
      },
      {
        message_id: 'u1',
        scope: 'task',
        project_id: 'p1',
        task_id: 't1',
        role: 'user',
        content: CURSOR_EXECUTE_PLAN_USER_MESSAGE,
        created_at: '2',
      },
    ];
    expect(buildAlreadyAcknowledged(messages, messages[0], { taskId: 't1' })).toBe(true);
    expect(resolvePlanBuildEligibility({
      messages,
      taskId: 't1',
      taskStatus: 'REVIEW',
    })).toBeNull();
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