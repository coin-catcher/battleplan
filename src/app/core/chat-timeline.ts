import { PLAN_ARTIFACT_PATH_RE } from './agent-interaction-prompt';
import { isMarkdownPath } from './markdown';
import type { ChatArtifact, ChatMessage } from './models';

export type ChatTimelineItem =
  | { id: string; kind: 'message'; at: string; message: ChatMessage }
  | { id: string; kind: 'artifact'; at: string; artifact: ChatArtifact };

function isPlanArtifact(artifact: ChatArtifact): boolean {
  const path = artifact.path ?? artifact.name ?? '';
  return PLAN_ARTIFACT_PATH_RE.test(path) && Boolean(artifact.text?.trim());
}

/** Interleave plan markdown artifacts after the assistant turn that produced them. */
export function buildChatTimeline(messages: ChatMessage[], artifacts: ChatArtifact[]): ChatTimelineItem[] {
  const sortedMessages = [...messages].sort((left, right) => left.created_at.localeCompare(right.created_at));
  const planArtifacts = artifacts.filter((artifact) => isPlanArtifact(artifact) && isMarkdownPath(artifact.path));
  const usedPlans = new Set<string>();
  const items: ChatTimelineItem[] = [];

  for (const message of sortedMessages) {
    items.push({ id: message.message_id, at: message.created_at, kind: 'message', message });
    if (message.role !== 'assistant') continue;
    const related = planArtifacts
      .filter((artifact) => !usedPlans.has(artifact.path))
      .filter((artifact) => artifact.updated_at >= message.created_at);
    const plan = related.sort((left, right) => left.updated_at.localeCompare(right.updated_at))[0];
    if (plan) {
      usedPlans.add(plan.path);
      items.push({ id: `plan:${plan.path}:${message.message_id}`, at: plan.updated_at, kind: 'artifact', artifact: plan });
    }
  }

  for (const artifact of artifacts) {
    if (usedPlans.has(artifact.path)) continue;
    items.push({ id: artifact.path, at: artifact.updated_at, kind: 'artifact', artifact });
  }

  return items.sort((left, right) => left.at.localeCompare(right.at));
}