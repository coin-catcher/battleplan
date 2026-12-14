import { describe, expect, it } from 'vitest';
import type { ChatArtifact, ChatMessage } from './models';
import { buildChatTimeline } from './chat-timeline';

describe('buildChatTimeline', () => {
  const assistant: ChatMessage = {
    message_id: 'a1',
    scope: 'task',
    project_id: 'p1',
    task_id: 't1',
    role: 'assistant',
    content: 'Created a plan.',
    created_at: '2026-01-01T10:00:00.000Z',
  };
  const plan: ChatArtifact = {
    project_id: 'p1',
    task_id: 't1',
    scope: 'task',
    path: 'artifacts/plans/task-10.plan.md',
    name: 'task-10.plan.md',
    size_bytes: 42,
    content_type: 'text',
    text: '# Plan\n\nDo the thing.',
    updated_at: '2026-01-01T10:00:05.000Z',
  };

  it('interleaves plan artifacts after the assistant message that produced them', () => {
    const items = buildChatTimeline([assistant], [plan]);
    expect(items.map((item) => item.kind)).toEqual(['message', 'artifact']);
    expect(items[0].kind === 'message' && items[0].message.message_id).toBe('a1');
    expect(items[1].kind === 'artifact' && items[1].artifact.path).toBe(plan.path);
  });
});