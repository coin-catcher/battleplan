import { describe, expect, it } from 'vitest';
import { tryParseGraphDeltaFromAssistant } from './graph-json-extract';

describe('graph-json-extract', () => {
  it('parses graph-delta fenced in assistant markdown', () => {
    const content = `Here is the proposal:

\`\`\`json
{
  "proposal_id": "gap-1",
  "source": "grill_session",
  "created_at": "2026-01-01T00:00:00.000Z",
  "ops": [{ "op": "patch_node", "task_id": "t1", "patch": { "title": "Revised" } }]
}
\`\`\``;
    const delta = tryParseGraphDeltaFromAssistant(content);
    expect(delta?.ops.length).toBe(1);
  });
});