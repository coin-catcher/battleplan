import type { ChatArtifact, ChatMessage } from './models';
import {
  isSubstantiveAgentResponse,
  isTerminalAgentRunStatus,
  looksLikeGrillingAwaitingHuman,
  type AgentRunTextSource,
} from './agent-run-response';
import { normalizeAgentRunStatus } from './agent-run-completion';

export interface GrillingQuestion {
  id: string;
  title: string;
  body: string;
  recommendedAnswer?: string;
}

export type AgentInteractionKind = 'grilling' | 'build_spec';

export interface AgentInteractionPrompt {
  kind: AgentInteractionKind;
  messageId: string;
  runId?: string;
  title: string;
  /** Full assistant markdown for the panel body when not split into questions. */
  summaryMarkdown: string;
  questions: GrillingQuestion[];
  buildSpecMarkdown?: string;
  artifactName?: string;
}

const Q_BLOCK_RE = /❓\s*\*\*Q(\d+)\**\s*-\s*\*\*([^*\n]+)\*\*:([\s\S]*?)(?=❓\s*\*\*Q\d+|---\s*$|$)/g;
const RECOMMENDED_RE = /➡️\s*(.+?)(?=\n\n|$)/s;

const BUILD_SPEC_HEADER_RE = /(^|\n)#+\s*build\s*spec\b/im;
const BUILD_SPEC_PHRASE_RE = /\bbuild\s+spec\b/i;
const PLAN_HEADER_RE = /(^|\n)#+\s*(plan|implementation\s+plan|proposed\s+plan)(\b|:)/im;
const PLAN_OVERVIEW_RE = /(^|\n)#+\s*plan\s+overview\b/im;
const PLAN_READY_RE = /\b(ready to build|approve the plan|proceed with (the )?implementation|start (building|implementing)|switch to agent)\b/i;
const PLAN_APPROVE_RE = /\b(click|press|select)\s+[`"']?build[`"']?\b|\bapprove\s+(the\s+)?(build|plan)\b/i;

export function parseGrillingQuestions(content: string): GrillingQuestion[] {
  const questions: GrillingQuestion[] = [];
  let match: RegExpExecArray | null;
  Q_BLOCK_RE.lastIndex = 0;
  while ((match = Q_BLOCK_RE.exec(content)) !== null) {
    const id = `q${match[1]}`;
    const title = match[2].trim();
    let block = match[3].trim();
    let recommendedAnswer: string | undefined;
    const rec = block.match(RECOMMENDED_RE);
    if (rec) {
      recommendedAnswer = rec[1].trim();
      block = block.replace(RECOMMENDED_RE, '').trim();
    }
    block = block.replace(/^---\s*$/gm, '').trim();
    questions.push({ id, title, body: block, recommendedAnswer });
  }
  return questions;
}

export function extractBuildSpecMarkdown(content: string): string | undefined {
  const trimmed = content.trim();
  if (!trimmed) return undefined;
  if (BUILD_SPEC_HEADER_RE.test(trimmed)) {
    const idx = trimmed.search(BUILD_SPEC_HEADER_RE);
    return idx >= 0 ? trimmed.slice(idx).trim() : trimmed;
  }
  if (BUILD_SPEC_PHRASE_RE.test(trimmed) && PLAN_APPROVE_RE.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

/** Cursor plan mode: # Plan, implementation plan, or phrasing that invites Build/approve. */
export function extractCursorPlanMarkdown(content: string): string | undefined {
  const trimmed = content.trim();
  if (!trimmed) return undefined;
  if (PLAN_HEADER_RE.test(trimmed) || PLAN_OVERVIEW_RE.test(trimmed)) {
    const idx = trimmed.search(PLAN_HEADER_RE.test(trimmed) ? PLAN_HEADER_RE : PLAN_OVERVIEW_RE);
    return idx >= 0 ? trimmed.slice(idx).trim() : trimmed;
  }
  if (PLAN_READY_RE.test(trimmed) && trimmed.length >= 80) return trimmed;
  if (PLAN_APPROVE_RE.test(trimmed) && trimmed.length >= 80) return trimmed;
  return undefined;
}

export function extractPlanOrBuildMarkdown(content: string): string | undefined {
  return extractBuildSpecMarkdown(content) ?? extractCursorPlanMarkdown(content);
}

function planArtifactFromList(artifacts: ChatArtifact[]): { markdown: string; name: string } | undefined {
  const candidate = artifacts.find((item) => {
    const path = item.path ?? item.name ?? '';
    return /(?:^|\/)plan\.md$|implementation[-_]?plan|\.cursor\/plan|build[-_]?spec|BUILD_SPEC/i.test(path)
      && (item.content_type === 'text' || Boolean(item.text));
  });
  if (!candidate?.text?.trim()) return undefined;
  const name = candidate.name ?? candidate.path ?? 'Plan';
  const title = /build[-_]?spec|BUILD_SPEC/i.test(candidate.path ?? '') ? 'Build spec' : 'Plan';
  return { markdown: candidate.text, name: title };
}

function latestAssistantForScope(
  messages: ChatMessage[],
  scope: { projectId?: string; taskId?: string },
): ChatMessage | undefined {
  const scoped = messages.filter((message) => {
    if (message.role !== 'assistant') return false;
    if (scope.taskId) return message.scope === 'task' && message.task_id === scope.taskId;
    if (scope.projectId) return message.scope === 'project' && message.project_id === scope.projectId;
    return false;
  });
  return scoped[scoped.length - 1];
}

function scopedMessages(
  messages: ChatMessage[],
  scope: { projectId?: string; taskId?: string },
): ChatMessage[] {
  return messages.filter((message) => {
    if (scope.taskId) return message.scope === 'task' && message.task_id === scope.taskId;
    if (scope.projectId) return message.scope === 'project' && message.project_id === scope.projectId;
    return false;
  });
}

function userRunModeForAssistant(
  messages: ChatMessage[],
  assistant: ChatMessage,
  scope: { projectId?: string; taskId?: string },
): 'agent' | 'plan' | undefined {
  if (!assistant.run_id) return undefined;
  const user = scopedMessages(messages, scope).find((message) => (
    message.role === 'user'
    && message.run_id === assistant.run_id
  ));
  return user?.cursor_run_mode;
}

function buildAlreadyAcknowledged(
  messages: ChatMessage[],
  assistant: ChatMessage,
  scope: { projectId?: string; taskId?: string },
): boolean {
  const scoped = scopedMessages(messages, scope);
  const index = scoped.findIndex((message) => message.message_id === assistant.message_id);
  if (index < 0) return false;
  const tail = scoped.slice(index + 1);
  return tail.some((message) => message.role === 'user' && (
    message.content.includes(AGENT_BUILD_APPROVE_MESSAGE)
    || /\bproceed with the build\b/i.test(message.content)
    || /\bimplement the plan\b/i.test(message.content)
  ));
}

function planFinishedWithoutGitPush(
  latestRun: AgentRunTextSource | undefined,
  content: string,
): boolean {
  if (!latestRun) return false;
  const status = normalizeAgentRunStatus(latestRun.status);
  if (!isTerminalAgentRunStatus(status) || status !== 'FINISHED') return false;
  const branches = latestRun.git?.branches;
  if (Array.isArray(branches) && branches.length > 0) return false;
  const body = (latestRun.result?.trim() || content.trim());
  return isSubstantiveAgentResponse(body, latestRun);
}

function statusAllowsInteraction(
  status: string,
  planOrBuildPrompt: boolean,
): boolean {
  if (status === 'REVIEW' || status === 'DOING') return true;
  return planOrBuildPrompt;
}

/**
 * Detect grilling or Cursor plan/build-spec prompts from the latest assistant turn.
 * Shown in Battleplan when the task is awaiting human input (typically REVIEW).
 */
export function resolveAgentInteractionPrompt(input: {
  messages: ChatMessage[];
  artifacts?: ChatArtifact[];
  projectId?: string;
  taskId?: string;
  taskStatus?: string;
  latestAgentRun?: AgentRunTextSource;
}): AgentInteractionPrompt | null {
  const status = input.taskStatus ?? 'REVIEW';
  const scope = { projectId: input.projectId, taskId: input.taskId };

  const assistant = latestAssistantForScope(input.messages, scope);
  if (!assistant?.content?.trim()) return null;
  if (buildAlreadyAcknowledged(input.messages, assistant, scope)) return null;

  const content = assistant.content;
  const artifactSpec = input.artifacts ? planArtifactFromList(input.artifacts) : undefined;
  const inlineSpec = extractPlanOrBuildMarkdown(content);
  const runMode = userRunModeForAssistant(input.messages, assistant, scope)
    ?? input.latestAgentRun?.mode;
  const runPlanReady = planFinishedWithoutGitPush(input.latestAgentRun, content)
    && (runMode === 'plan'
      || PLAN_HEADER_RE.test(content)
      || PLAN_OVERVIEW_RE.test(content)
      || PLAN_READY_RE.test(content));
  const planOrBuild = Boolean(artifactSpec || inlineSpec || runPlanReady);

  if (!statusAllowsInteraction(status, planOrBuild)) return null;

  if (planOrBuild) {
    const title = artifactSpec?.name
      ?? (inlineSpec && extractCursorPlanMarkdown(content) ? 'Plan' : 'Build spec');
    return {
      kind: 'build_spec',
      messageId: assistant.message_id,
      runId: assistant.run_id,
      title,
      summaryMarkdown: content,
      questions: [],
      buildSpecMarkdown: artifactSpec?.markdown ?? inlineSpec ?? content,
      artifactName: artifactSpec?.name,
    };
  }

  const questions = parseGrillingQuestions(content);
  const isGrilling = questions.length > 0 || looksLikeGrillingAwaitingHuman(content);
  if (!isGrilling) return null;

  return {
    kind: 'grilling',
    messageId: assistant.message_id,
    runId: assistant.run_id,
    title: questions.length > 0 ? 'Agent questions' : 'Your input needed',
    summaryMarkdown: content,
    questions,
  };
}

export function formatGrillingReplyAcceptRecommendations(questions: GrillingQuestion[]): string {
  if (questions.length === 0) {
    return 'Approved — use your recommended options for each decision.';
  }
  const lines = questions.map((question, index) => {
    const answer = question.recommendedAnswer?.trim() || 'Yes (recommended)';
    return `Q${index + 1} (${question.title}): ${answer}`;
  });
  return ['My answers:', ...lines].join('\n');
}

export const AGENT_BUILD_APPROVE_MESSAGE =
  'Approved — proceed with the build as specified in the build spec. Implement the plan.';