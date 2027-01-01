import type { GraphDeltaProposal } from './graph-delta';

function isGraphDeltaRecord(value: unknown): value is GraphDeltaProposal {
  if (!value || typeof value !== 'object') return false;
  return Array.isArray((value as Record<string, unknown>)['ops']);
}

function extractLabeledFencedJson(content: string, label: string): string | null {
  const pattern = new RegExp('```\\s*' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*([\\s\\S]*?)```', 'i');
  const match = pattern.exec(content);
  const body = match?.[1]?.trim();
  return body || null;
}

export function tryParseOrchestrationGapAuditBlocks(content: string): {
  autoAmendments: GraphDeltaProposal | null;
  structuralProposal: GraphDeltaProposal | null;
} {
  let autoAmendments: GraphDeltaProposal | null = null;
  let structuralProposal: GraphDeltaProposal | null = null;
  const autoBody = extractLabeledFencedJson(content, 'auto-amendments');
  if (autoBody) {
    try {
      const parsed = JSON.parse(autoBody) as unknown;
      if (isGraphDeltaRecord(parsed)) autoAmendments = parsed;
    } catch {
      // ignore
    }
  }
  const structuralBody = extractLabeledFencedJson(content, 'structural-proposal');
  if (structuralBody) {
    try {
      const parsed = JSON.parse(structuralBody) as unknown;
      if (isGraphDeltaRecord(parsed)) structuralProposal = parsed;
    } catch {
      // ignore
    }
  }
  return { autoAmendments, structuralProposal };
}