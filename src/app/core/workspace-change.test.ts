import { describe, expect, it, vi } from 'vitest';
import { mergeWorkspaceAreas, WorkspaceChangeBus } from './workspace-change';

describe('WorkspaceChangeBus', () => {
  it('publishes monotonic sequences per project', () => {
    const bus = new WorkspaceChangeBus();
    const seen: number[] = [];
    bus.subscribe((event) => seen.push(event.seq));
    bus.publish('p1', ['tasks'], '2026-01-01T00:00:00.000Z');
    bus.publish('p1', ['project'], '2026-01-01T00:00:01.000Z');
    expect(seen).toEqual([1, 2]);
  });

  it('merges workspace areas', () => {
    expect(mergeWorkspaceAreas(['tasks'], ['project', 'tasks'])).toEqual(['tasks', 'project']);
  });

  it('isolates listener failures', () => {
    const bus = new WorkspaceChangeBus();
    bus.subscribe(() => {
      throw new Error('boom');
    });
    const ok = vi.fn();
    bus.subscribe(ok);
    bus.publish('p1', ['orchestration'], '2026-01-01T00:00:00.000Z');
    expect(ok).toHaveBeenCalledTimes(1);
  });
});