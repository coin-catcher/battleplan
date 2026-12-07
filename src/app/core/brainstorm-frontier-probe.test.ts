import { describe, expect, it } from 'vitest';
import {
  BRAINSTORM_FRONTIER_PROBE_MARKDOWN,
  BRAINSTORM_TASK_GRAPH_RETRO_GAP_SCAN_MARKDOWN,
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
});