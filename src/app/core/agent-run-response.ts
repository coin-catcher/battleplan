/** Shown when a run is terminal but Cursor did not return inline result text yet. */
export const AGENT_RESPONSE_PLACEHOLDER =
  'The agent finished. Attached files are shown with this conversation.';

/** Agent includes this exact token when grilling is unnecessary (Battleplan may auto-approve). */
export const NO_HUMAN_REVIEW_NEEDED_SENTINEL = 'NO_HUMAN_REVIEW_NEEDED';

/** Common agent typo; treated the same as {@link NO_HUMAN_REVIEW_NEEDED_SENTINEL}. */
export const NO_HUMAN_REVIEW_REQUIRED_ALIAS = 'NO_HUMAN_REVIEW_REQUIRED';

/** Appended to new task agent instructions (Cursor launch). */
export const NO_HUMAN_REVIEW_GRILLING_INSTRUCTION = [
  'For any grilling questions that are part of the response, explain the decision that is being requested',
  'along with the likely options that should be selected for those decisions.',
  'If you have high confidence that the likely options for each decision are the correct choices,',
  `then respond with ${NO_HUMAN_REVIEW_NEEDED_SENTINEL} (exact token) on its own line at the end of your message.`,
].join(' ');

export function mergeAgentTurnText(content: string, run?: AgentRunTextSource): string {
  const parts = [run?.result?.trim(), content.trim()].filter(Boolean);
  return parts.join('\n');
}

export function agentDeclaresNoHumanReviewNeeded(content: string): boolean {
  const text = content.trim();
  if (!text) return false;
  return text.includes(NO_HUMAN_REVIEW_NEEDED_SENTINEL)
    || text.includes(NO_HUMAN_REVIEW_REQUIRED_ALIAS);
}

/** User message for orchestration re-execute (continues existing agent chat). */
export function buildOrchestrationReExecuteMessage(parts: {
  inputDocuments?: string;
  upstreamHandoff?: string;
  crossGraphRationale?: string;
  objectivesReminder?: string;
  decisionsBlock?: string;
}): string {
  const blocks = [
    'Task graph orchestration has re-queued this task.',
    'Continue in this existing conversation — keep prior chat history and decisions; do not restart as a new agent.',
    'Re-evaluate your objectives and implementation plan using the updated upstream inputs and cross-task context below.',
    NO_HUMAN_REVIEW_GRILLING_INSTRUCTION,
  ];
  if (parts.decisionsBlock?.trim()) blocks.push(parts.decisionsBlock.trim());
  if (parts.inputDocuments?.trim()) blocks.push(parts.inputDocuments.trim());
  if (parts.upstreamHandoff?.trim()) blocks.push(parts.upstreamHandoff.trim());
  if (parts.crossGraphRationale?.trim()) {
    blocks.push(`Cross-task graph context:\n${parts.crossGraphRationale.trim()}`);
  }
  if (parts.objectivesReminder?.trim()) {
    blocks.push(`Original objectives (for reference):\n${parts.objectivesReminder.trim()}`);
  }
  return blocks.join('\n\n');
}

export interface AgentRunTextSource {
  result?: string;
  status?: string;
  git?: { branches?: unknown[] };
  mode?: 'agent' | 'plan';
}

const TERMINAL_AGENT_RUN_STATUSES = new Set([
  'FINISHED',
  'ERROR',
  'CANCELLED',
  'CANCELED',
  'FAILED',
  'EXPIRED',
]);

/** Cursor (or adapter) reports the agent run has ended. */
export function isTerminalAgentRunStatus(status?: string): boolean {
  const normalized = (status ?? '').trim().toUpperCase();
  return Boolean(normalized && TERMINAL_AGENT_RUN_STATUSES.has(normalized));
}

/** Agent is asking the human to choose (grilling); not a workflow-complete turn. */
export function looksLikeGrillingAwaitingHuman(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (agentDeclaresNoHumanReviewNeeded(trimmed)) return false;
  const lower = trimmed.toLowerCase();
  const grillingHints = [
    'decisions we need',
    'need to make first',
    'which option',
    'which of these',
    'please choose',
    'pick one',
    'your preference',
    'clarif',
    'before i proceed',
    'before we proceed',
    'open questions',
  ];
  const hasHint = grillingHints.some((hint) => lower.includes(hint));
  const hasQuestion = trimmed.includes('?');
  if (hasHint && hasQuestion) return true;
  if (hasHint && lower.length < 400) return true;
  const questionCount = (trimmed.match(/\?/g) ?? []).length;
  if (questionCount >= 2 && trimmed.length < 1200) return true;
  return false;
}

/** Plan run finished but user has not approved Build / agent has not pushed a branch. */
export function cursorPlanRunAwaitingBuild(content: string, run?: AgentRunTextSource): boolean {
  const branches = run?.git?.branches;
  if (Array.isArray(branches) && branches.length > 0) return false;
  const merged = `${run?.result?.trim() ?? ''}\n${content.trim()}`.trim();
  if (!merged) return false;
  const planHeader = /(^|\n)#+\s*(plan|implementation\s+plan|proposed\s+plan)(\b|:)/im.test(merged);
  const planArtifactCue = /artifacts\/plans\/|\.plan\.md(?:\b|$)|\/plans\//i.test(merged);
  if (run?.mode === 'plan' && (planHeader || merged.length >= 120)) return true;
  if (planHeader && merged.length >= 80) return true;
  if (planArtifactCue && merged.length >= 80) return true;
  return false;
}

function looksLikeInterimAcknowledgment(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (trimmed.length > 240) return false;
  const lower = trimmed.toLowerCase();
  const patterns = [
    /^i'?ll\b/,
    /^i will\b/,
    /^working on\b/,
    /^got it\.?$/,
    /^on it\.?$/,
    /^acknowledged\.?$/,
    /^starting\b/,
    /^let me\b/,
    /^sure[,!.]?\s/,
    /^thanks[,!.]?\s/,
  ];
  return patterns.some((pattern) => pattern.test(lower));
}

/** True when the assistant message (or run result) is a real agent reply, not a sync stub. */
export function isSubstantiveAgentResponse(
  content: string,
  run?: AgentRunTextSource,
): boolean {
  if (run?.result?.trim()) return true;
  const text = content.trim();
  if (!text) return false;
  if (text === AGENT_RESPONSE_PLACEHOLDER) return false;
  if (text.startsWith('The agent run ended (')) return false;
  return true;
}

/**
 * True when an agent run should drive workflow transitions (DOING → REVIEW/DONE).
 * When the backend run is terminal, substantive transcript/result means the agent turn is complete.
 * While the run is still in progress, use length/heuristics so early acks do not flip the task to REVIEW.
 */
export function isWorkflowTerminalAgentReply(content: string, run?: AgentRunTextSource): boolean {
  if (!isSubstantiveAgentResponse(content, run)) return false;

  const result = run?.result?.trim() ?? '';
  const body = (result || content).trim();

  if (cursorPlanRunAwaitingBuild(content, run)) return false;
  if (looksLikeInterimAcknowledgment(body)) return false;
  if (looksLikeGrillingAwaitingHuman(body)) return false;

  const branches = run?.git?.branches;
  if (Array.isArray(branches) && branches.length > 0) return true;
  if (agentDeclaresNoHumanReviewNeeded(body)) return true;

  if (isTerminalAgentRunStatus(run?.status)) {
    if (result && !looksLikeInterimAcknowledgment(result) && !looksLikeGrillingAwaitingHuman(result)) {
      return true;
    }
    if (body.length >= 160 && !looksLikeGrillingAwaitingHuman(body)) return true;
    return false;
  }

  if (result && !looksLikeInterimAcknowledgment(result) && !looksLikeGrillingAwaitingHuman(result)) return true;
  if (body.length >= 160) return true;
  return body.length >= 40 && !looksLikeInterimAcknowledgment(body);
}
