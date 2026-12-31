import { describe, expect, it } from 'vitest';
import { tryParseOrchestrationGapAuditBlocks } from './graph-delta-orchestration-parse';

describe('graph-delta-orchestration-parse', () => {
  it('parses dual fenced JSON blocks', () => {
    const content = `
Here is the audit.

\`\`\`auto-amendments
{"proposal_id":"p1","source":"runtime_proposal","created_at":"2026-01-01T00:00:00.000Z","ops":[{"op":"patch_node","task_id":"t1","patch":{"brief":{"goal":"g"}}}]}
\`\`\`

\`\`\`structural-proposal
{"proposal_id":"p2","source":"runtime_proposal","created_at":"2026-01-01T00:00:00.000Z","ops":[{"op":"add_node","temp_id":"n1","draft":{"title":"New","prompt":"p","output_type":"code"}}]}
\`\`\`
`;
    const parsed = tryParseOrchestrationGapAuditBlocks(content);
    expect(parsed.autoAmendments?.ops).toHaveLength(1);
    expect(parsed.structuralProposal?.ops).toHaveLength(1);
  });
});