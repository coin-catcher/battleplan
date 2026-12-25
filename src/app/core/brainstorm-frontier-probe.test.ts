import { describe, expect, it } from 'vitest';
import {
  BRAINSTORM_FRONTIER_PROBE_MARKDOWN,
  BRAINSTORM_TASK_GRAPH_RETRO_GAP_SCAN_MARKDOWN,
  buildScopedTaskGraphGapAuditMarkdown,
} from './brainstorm-frontier-probe';

describe('brainstorm-frontier-probe', () => {
  it('embeds frontier probe inside retro gap scan prompt', () => {
    expect(BRAINSTORM_TASK_GRAPH_RETRO_GAP_SCAN_MARKDOWN).toContain(BRAINSTORM_FRONTIER_PROBE_MARKDOWN);
    expect(BRAINSTORM_TASK_GRAPH_RETRO_GAP_SCAN_MARKDOWN).toMatch(/TASK_BRIEF_PATCH/i);
    expect(BRAINSTORM_TASK_GRAPH_RETRO_GAP_SCAN_MARKDOWN).toMatch(/GAP register/i);
    const htmlTag = /<\/?(p|div|span|br|ul|ol|li|h[1-6]|a|img|table|tr|td)\b/i;
    expect(BRAINSTORM_TASK_GRAPH_RETRO_GAP_SCAN_MARKDOWN).not.toMatch(htmlTag);
    expect(BRAINSTORM_FRONTIER_PROBE_MARKDOWN).not.toMatch(htmlTag);
  });

  it('builds scoped gap audit with git task graphs path', () => {
    const text = buildScopedTaskGraphGapAuditMarkdown({
      gitTaskGraphsPath: 'battleplan/projects/p1/task_graphs.json',
      sourceBranch: 'develop',
      searchGraphIds: ['graph-a', 'graph-b', 'graph-done-1'],
      amendGraphIds: ['graph-a', 'graph-b'],
    });
    expect(text).toContain('battleplan/projects/p1/task_graphs.json');
    expect(text).toContain('graph-a, graph-b, graph-done-1');
    expect(text).toMatch(/Amend.*graph-a, graph-b/i);
  });

  it('documents legacy full-graph scope in scoped audit', () => {
    const text = buildScopedTaskGraphGapAuditMarkdown({
      gitTaskGraphsPath: 'battleplan/projects/p1/task_graphs.json',
      sourceBranch: 'main',
      searchGraphIds: ['__full_graph__'],
      amendGraphIds: ['__full_graph__'],
    });
    expect(text).toContain('__full_graph__');
    expect(text).toMatch(/without a graph_id partition/i);
  });
});