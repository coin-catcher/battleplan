import type { GraphDeltaProposal } from './graph-delta';
import { parseTaskGraphsDocument, type TaskGraphsDocument } from './task-graphs-document';

export function extractFencedJsonBlocks(content: string): string[] {
  const blocks: string[] = [];
  const pattern = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match = pattern.exec(content);
  while (match) {
    const body = match[1]?.trim();
    if (body) blocks.push(body);
    match = pattern.exec(content);
  }
  return blocks;
}

function isGraphDeltaRecord(value: unknown): value is GraphDeltaProposal {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return Array.isArray(record['ops']);
}

function isTaskGraphsRecord(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return typeof record['project_id'] === 'string' && Array.isArray(record['nodes']);
}

export function tryParseGraphDeltaFromAssistant(content: string): GraphDeltaProposal | null {
  for (const block of extractFencedJsonBlocks(content)) {
    try {
      const parsed = JSON.parse(block) as unknown;
      if (isGraphDeltaRecord(parsed)) return parsed;
      if (parsed && typeof parsed === 'object') {
        const wrapped = (parsed as Record<string, unknown>)['graph_delta']
          ?? (parsed as Record<string, unknown>)['graph-delta']
          ?? (parsed as Record<string, unknown>)['proposal'];
        if (isGraphDeltaRecord(wrapped)) return wrapped as GraphDeltaProposal;
      }
    } catch {
      continue;
    }
  }
  return null;
}

export function tryParseTaskGraphsFromAssistant(content: string): TaskGraphsDocument | null {
  for (const block of extractFencedJsonBlocks(content)) {
    try {
      const parsed = JSON.parse(block) as unknown;
      if (isTaskGraphsRecord(parsed)) return parseTaskGraphsDocument(parsed);
    } catch {
      continue;
    }
  }
  return null;
}