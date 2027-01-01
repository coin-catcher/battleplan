import type { ChatArtifact, ChatMessage } from './models';
import type { AgentRunTextSource } from './agent-run-response';
import {
  isTerminalAgentRunStatus,
  looksLikeGrillingAwaitingHuman,
} from './agent-run-response';
import { normalizeAgentRunStatus } from './agent-run-completion';
import { mergeGrillingQuestionFields } from './grilling-format-contract';

export interface GrillingQuestionOption {
  label: string;
  pros?: string;
  cons?: string;
}

export interface GrillingQuestion {
  id: string;
  title: string;
  body: string;
  description?: string;
  options?: GrillingQuestionOption[];
  recommendedAnswer?: string;
  recommendedOption?: string;
  rationale?: string;
  scenario?: string;
}

export { GRILLING_FORMAT_CONTRACT, GRILLING_FORMAT_CONTRACT_MARKER, grillingFormatContractBlock } from './grilling-format-contract';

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

export interface PlanBuildEligibility {
  title: string;
  planMarkdown: string;
  assistantMessageId: string;
  runId?: string;
  artifactName?: string;
}

export type AgentInteractionInput = {
  messages: ChatMessage[];
  artifacts?: ChatArtifact[];
  projectId?: string;
  taskId?: string;
  taskStatus?: string;
  latestAgentRun?: AgentRunTextSource;
  pendingCursorQuestions?: GrillingQuestion[];
};

const Q_BLOCK_RE = /❓\s*\*\*Q(\d+)\**\s*-\s*\*\*([^*\n]+)\*\*:([\s\S]*?)(?=❓\s*\*\*Q\d+|---\s*$|$)/g;
const RECOMMENDED_RE = /➡️\s*(.+?)(?=\n\n|$)/s;

const BUILD_SPEC_HEADER_RE = /(^|\n)#+\s*build\s*spec\b/im;
const BUILD_SPEC_PHRASE_RE = /\bbuild\s+spec\b/i;
const PLAN_HEADER_RE = /(^|\n)#+\s*(plan|implementation\s+plan|proposed\s+plan)(\b|:)/im;
const PLAN_OVERVIEW_RE = /(^|\n)#+\s*plan\s+overview\b/im;
const PLAN_READY_RE = /\b(ready to build|approve the plan|proceed with (the )?implementation|start (building|implementing)|switch to agent)\b/i;
const PLAN_APPROVE_RE = /\b(click|press|select)\s+[`"']?build[`"']?\b|\bapprove\s+(the\s+)?(build|plan)\b/i;
const PLAN_LINK_IN_TEXT_RE = /artifacts\/plans\/|\.plan\.md(?:\b|$)|\/plans\/|\.cursor\/plans?/i;
const PLAN_CREATED_RE = /\bcreated (a |the )?plan\b/i;

export const PLAN_ARTIFACT_PATH_RE =
  /(?:^|\/)plan\.md$|\.plan\.md$|(?:^|\/)plans\/|artifacts\/plans|implementation[-_]?plan|\.cursor\/plans?|build[-_]?spec|BUILD_SPEC/i;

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
    const base: GrillingQuestion = { id, title, body: block, recommendedAnswer };
    questions.push(mergeGrillingQuestionFields(base, block));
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

function planArtifactLooksSubstantive(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 120) return false;
  return /^#|\n#/.test(trimmed);
}

export function planArtifactFromList(artifacts: ChatArtifact[]): { markdown: string; name: string } | undefined {
  const candidate = artifacts.find((item) => {
    const path = item.path ?? item.name ?? '';
    if (!PLAN_ARTIFACT_PATH_RE.test(path)) return false;
    if (item.content_type !== 'text' && !item.text) return false;
    const body = item.text?.trim() ?? '';
    if (!body) return false;
  if (/\.plan\.md$|(?:^|\/)plans\//i.test(path) || /(?:^|\/)plan\.md$/i.test(path)) return true;
    return planArtifactLooksSubstantive(body);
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

export function buildAlreadyAcknowledged(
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
    || message.content.trim().toLowerCase() === CURSOR_EXECUTE_PLAN_USER_MESSAGE.trim().toLowerCase()
    || /\bbuild the plan\b/i.test(message.content)
    || /\bproceed with the build\b/i.test(message.content)
    || /\bimplement the plan\b/i.test(message.content)
    || /\bstart building\b/i.test(message.content)
  ));
}

function planRunFinishedWithoutImplementation(
  latestRun: AgentRunTextSource | undefined,
): boolean {
  if (!latestRun) return false;
  const status = normalizeAgentRunStatus(latestRun.status);
  if (!isTerminalAgentRunStatus(status) || status !== 'FINISHED') return false;
  const branches = latestRun.git?.branches;
  return !(Array.isArray(branches) && branches.length > 0);
}

function planLinkCueInText(content: string): boolean {
  return PLAN_LINK_IN_TEXT_RE.test(content) || PLAN_CREATED_RE.test(content);
}

function statusAllowsInteraction(
  status: string,
  planOrBuildPrompt: boolean,
): boolean {
  if (status === 'REVIEW' || status === 'DOING') return true;
  return planOrBuildPrompt;
}

function resolvePlanEvidence(input: AgentInteractionInput, assistant: ChatMessage): {
  artifactSpec?: { markdown: string; name: string };
  inlineSpec?: string;
  planMarkdown: string;
  title: string;
  allowed: boolean;
} | null {
  const content = assistant.content;
  const runResult = input.latestAgentRun?.result?.trim() ?? '';
  const artifactSpec = input.artifacts ? planArtifactFromList(input.artifacts) : undefined;
  const inlineSpec = extractPlanOrBuildMarkdown(content) ?? extractPlanOrBuildMarkdown(runResult);
  const scope = { projectId: input.projectId, taskId: input.taskId };
  const runMode = userRunModeForAssistant(input.messages, assistant, scope)
    ?? input.latestAgentRun?.mode;
  const planHeadersInBody = PLAN_HEADER_RE.test(content)
    || PLAN_OVERVIEW_RE.test(content)
    || PLAN_HEADER_RE.test(runResult)
    || PLAN_OVERVIEW_RE.test(runResult);
  const planCuesInBody = PLAN_READY_RE.test(content)
    || PLAN_APPROVE_RE.test(content)
    || planLinkCueInText(content)
    || planLinkCueInText(runResult);
  const planRunEvidence = planRunFinishedWithoutImplementation(input.latestAgentRun)
    && runMode === 'plan'
    && (Boolean(artifactSpec) || Boolean(inlineSpec) || planHeadersInBody || planCuesInBody);

  const hasEvidence = Boolean(artifactSpec || inlineSpec || planRunEvidence
    || (planHeadersInBody && extractPlanOrBuildMarkdown(content))
    || (planCuesInBody && (artifactSpec || inlineSpec)));

  if (!hasEvidence) return null;

  const title = artifactSpec?.name
    ?? (inlineSpec && extractCursorPlanMarkdown(content) ? 'Plan' : 'Build spec');
  const planMarkdown = artifactSpec?.markdown ?? inlineSpec ?? content;

  return {
    artifactSpec,
    inlineSpec,
    planMarkdown,
    title,
    allowed: true,
  };
}

/** When the UI may show Build and execute plan → agent transition. */
export function resolvePlanBuildEligibility(input: AgentInteractionInput): PlanBuildEligibility | null {
  const status = input.taskStatus ?? 'REVIEW';
  const scope = { projectId: input.projectId, taskId: input.taskId };
  const assistant = latestAssistantForScope(input.messages, scope);
  if (!assistant?.content?.trim()) return null;
  if (buildAlreadyAcknowledged(input.messages, assistant, scope)) return null;

  const branches = input.latestAgentRun?.git?.branches;
  if (Array.isArray(branches) && branches.length > 0) return null;

  const evidence = resolvePlanEvidence(input, assistant);
  if (!evidence?.allowed) return null;

  const questions = parseGrillingQuestions(assistant.content);
  const grillingOnly = questions.length > 0
    || looksLikeGrillingAwaitingHuman(assistant.content);
  const hasPlanMd = Boolean(extractPlanOrBuildMarkdown(evidence.planMarkdown) || evidence.artifactSpec);
  if (grillingOnly && !hasPlanMd && !evidence.artifactSpec) return null;

  if (!statusAllowsInteraction(status, true)) return null;

  return {
    title: evidence.title,
    planMarkdown: evidence.planMarkdown,
    assistantMessageId: assistant.message_id,
    runId: assistant.run_id,
    artifactName: evidence.artifactSpec?.name,
  };
}

/**
 * Detect grilling or Cursor plan/build-spec prompts from the latest assistant turn.
 * Shown in Battleplan when the task is awaiting human input (typically REVIEW).
 */
export function resolveAgentInteractionPrompt(input: AgentInteractionInput): AgentInteractionPrompt | null {
  const status = input.taskStatus ?? 'REVIEW';
  const scope = { projectId: input.projectId, taskId: input.taskId };
  const assistant = latestAssistantForScope(input.messages, scope);
  if (!assistant?.content?.trim()) return null;
  if (buildAlreadyAcknowledged(input.messages, assistant, scope)) return null;

  const planBuild = resolvePlanBuildEligibility(input);
  if (planBuild && statusAllowsInteraction(status, true)) {
    return {
      kind: 'build_spec',
      messageId: planBuild.assistantMessageId,
      runId: planBuild.runId,
      title: planBuild.title,
      summaryMarkdown: assistant.content,
      questions: [],
      buildSpecMarkdown: planBuild.planMarkdown,
      artifactName: planBuild.artifactName,
    };
  }

  if (!statusAllowsInteraction(status, false)) return null;

  const streamQuestions = input.pendingCursorQuestions ?? [];
  if (streamQuestions.length > 0) {
    return {
      kind: 'grilling',
      messageId: assistant.message_id,
      runId: assistant.run_id,
      title: 'Agent question',
      summaryMarkdown: assistant.content,
      questions: streamQuestions,
    };
  }

  const questions = parseGrillingQuestions(assistant.content);
  const isGrilling = questions.length > 0 || looksLikeGrillingAwaitingHuman(assistant.content);
  if (!isGrilling) return null;

  return {
    kind: 'grilling',
    messageId: assistant.message_id,
    runId: assistant.run_id,
    title: questions.length > 0 ? 'Agent questions' : 'Your input needed',
    summaryMarkdown: assistant.content,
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

/** Transcript text when the user clicks Build (API uses mode: agent on a follow-up run). */
export const CURSOR_EXECUTE_PLAN_USER_MESSAGE = 'Approved — implement the plan above.';

/** Steer-only prompt when the agent is busy (API allows prompt + delivery only). */
export const CURSOR_EXECUTE_PLAN_STEER_MESSAGE =
  'Approved — stop planning and implement the plan above. Switch to implementation now.';

/** @deprecated Prefer {@link CURSOR_EXECUTE_PLAN_USER_MESSAGE}. */
export const AGENT_BUILD_APPROVE_MESSAGE =
  'Approved — proceed with the build as specified in the build spec. Implement the plan.';

/** Task graph orchestration auto-Build after a finished Cursor plan run. */
export function orchestrationShouldAutoExecutePlanBuild(input: {
  orchestrationRunning: boolean;
  messages: ChatMessage[];
  taskId: string;
  taskStatus: string;
  latestAgentRun?: AgentRunTextSource;
  artifacts?: ChatArtifact[];
}): boolean {
  if (!input.orchestrationRunning) return false;
  return resolvePlanBuildEligibility({
    messages: input.messages,
    artifacts: input.artifacts,
    taskId: input.taskId,
    taskStatus: input.taskStatus,
    latestAgentRun: input.latestAgentRun,
  }) !== null;
}