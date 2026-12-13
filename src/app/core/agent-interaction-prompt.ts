import type { ChatArtifact, ChatMessage } from './models';
import { looksLikeGrillingAwaitingHuman } from './agent-run-response';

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

function buildSpecFromArtifact(artifacts: ChatArtifact[]): { markdown: string; name: string } | undefined {
  const candidate = artifacts.find((item) => {
    const path = item.path ?? item.name ?? '';
    return /build[-_]?spec|implementation[-_]?plan|BUILD_SPEC/i.test(path)
      && (item.content_type === 'text' || Boolean(item.text));
  });
  if (!candidate?.text?.trim()) return undefined;
  return { markdown: candidate.text, name: candidate.name ?? candidate.path ?? 'Build spec' };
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

/**
 * Detect grilling or Cursor build-spec prompts from the latest assistant turn.
 * Shown in Battleplan when the task is awaiting human input (typically REVIEW).
 */
export function resolveAgentInteractionPrompt(input: {
  messages: ChatMessage[];
  artifacts?: ChatArtifact[];
  projectId?: string;
  taskId?: string;
  taskStatus?: string;
}): AgentInteractionPrompt | null {
  const status = input.taskStatus ?? 'REVIEW';
  if (status !== 'REVIEW' && status !== 'DOING') return null;

  const assistant = latestAssistantForScope(input.messages, {
    projectId: input.projectId,
    taskId: input.taskId,
  });
  if (!assistant?.content?.trim()) return null;

  const content = assistant.content;
  const artifactSpec = input.artifacts ? buildSpecFromArtifact(input.artifacts) : undefined;
  const inlineSpec = extractBuildSpecMarkdown(content);

  if (artifactSpec || inlineSpec) {
    return {
      kind: 'build_spec',
      messageId: assistant.message_id,
      runId: assistant.run_id,
      title: artifactSpec?.name ?? 'Build spec',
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