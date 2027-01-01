import type { ChatMessage, ProjectTask, TaskStatus } from './models';
import { authoritativeWorkflowMayComplete } from './agent-authoritative-completion';
import { agentTurnMayCompleteWorkflow, taskTurnAwaitingCompletion } from './agent-run-completion';
import { isSubstantiveAgentResponse, isTerminalAgentRunStatus, type AgentRunTextSource } from './agent-run-response';
import { taskNeedsDoingBackgroundPoll } from './task-state-machine';

const TERMINAL_WHILE_POLLING: TaskStatus[] = [
  'TODO',
  'REVIEW',
  'ANALYZE',
  'DONE',
  'BLOCKED',
  'ABANDONED',
];

/** Higher rank wins when merging live store rows with chat cache or engine snapshots. */
const WORKFLOW_STATUS_RANK: Record<TaskStatus, number> = {
  TODO: 0,
  DOING: 1,
  BLOCKED: 2,
  REVIEW: 3,
  ANALYZE: 4,
  DONE: 5,
  ABANDONED: 6,
};

export function preferredTaskWorkflowStatus(left: TaskStatus, right: TaskStatus): TaskStatus {
  return WORKFLOW_STATUS_RANK[left] >= WORKFLOW_STATUS_RANK[right] ? left : right;
}

/** Shallow clone so task rows in the store and chat cache do not share one object. */
export function cloneProjectTask(task: ProjectTask): ProjectTask {
  return {
    ...task,
    dependencies: [...task.dependencies],
    sibling_dependencies: [...(task.sibling_dependencies ?? [])],
    subproject_ids: task.subproject_ids ? [...task.subproject_ids] : undefined,
  };
}

/**
 * Merge a live `tasks()` row with a chat-cache or engine snapshot.
 * Uses monotonic workflow status so DONE is never replaced by stale TODO from cache.
 * While a background poll is active, keeps DOING over stale terminal cache rows until the run completes.
 */
export function coalesceCachedTaskStatus(
  live: ProjectTask | undefined,
  cached: ProjectTask,
  backgroundPollActive: boolean,
): ProjectTask {
  const next = cloneProjectTask(cached);
  if (!live) return next;

  let status: TaskStatus;
  if (
    backgroundPollActive
    && live.status === 'DOING'
    && TERMINAL_WHILE_POLLING.includes(next.status)
  ) {
    status = 'DOING';
  } else {
    status = preferredTaskWorkflowStatus(live.status, next.status);
  }

  const statusSource = status === live.status ? live : next;
  return {
    ...next,
    status,
    latest_run_id: live.latest_run_id ?? next.latest_run_id ?? statusSource.latest_run_id,
    pending_action: live.pending_action ?? next.pending_action ?? statusSource.pending_action,
    updated_at: live.updated_at ?? next.updated_at,
  };
}

export function taskBackgroundPollActive(
  task: ProjectTask | undefined,
  subprojectCursorAgentId: string | undefined,
  doingBackgroundGenerationHasTask: boolean,
): boolean {
  if (!task) return doingBackgroundGenerationHasTask;
  return doingBackgroundGenerationHasTask
    || taskNeedsDoingBackgroundPoll(task, subprojectCursorAgentId);
}

/** User message with run_id but no assistant reply for that run (Cursor import still needed). */
export function taskHasUnansweredCursorRun(
  messages: ChatMessage[],
  task: Pick<ProjectTask, 'task_id' | 'cursor_agent_id'>,
): boolean {
  if (!task.cursor_agent_id) return false;
  const scoped = messages.filter((message) => (
    message.scope === 'task' && message.task_id === task.task_id
  ));
  return scoped.some((message) => message.role === 'user'
    && message.run_id
    && !scoped.some((item) => item.role === 'assistant' && item.run_id === message.run_id));
}

/** True while the latest run has a user message but no workflow-terminal assistant reply yet. */
export function taskChatAwaitingWorkflowReply(
  messages: ChatMessage[],
  taskId: string,
  latestRunId?: string,
  latestRun?: AgentRunTextSource,
): boolean {
  return taskTurnAwaitingCompletion(messages, taskId, latestRunId, latestRun);
}

function latestRunAssistantMessage(
  messages: ChatMessage[],
  taskId: string,
  latestRunId?: string,
): ChatMessage | undefined {
  if (!latestRunId) return undefined;
  return messages.find((message) => (
    message.scope === 'task'
    && message.task_id === taskId
    && message.role === 'assistant'
    && message.run_id === latestRunId
  ));
}

export function shouldCoalesceInboundTaskStatus(
  live: ProjectTask | undefined,
  inbound: ProjectTask,
  messages: ChatMessage[],
  backgroundPollActive: boolean,
  latestRun?: AgentRunTextSource,
): boolean {
  if (!live || live.status !== 'DOING') return backgroundPollActive;
  if (!TERMINAL_WHILE_POLLING.includes(inbound.status)) return backgroundPollActive;

  const runId = live.latest_run_id ?? inbound.latest_run_id;
  const assistant = latestRunAssistantMessage(messages, inbound.task_id, runId);
  const assistantText = assistant?.content ?? '';
  const runStatus = (latestRun?.status ?? '').trim().toUpperCase();
  const terminalFromRun = latestRun
    && runStatus === 'FINISHED'
    && authoritativeWorkflowMayComplete(assistantText, latestRun);
  if (
    (inbound.status === 'REVIEW' || inbound.status === 'DONE')
    && terminalFromRun
  ) {
    return false;
  }
  if (
    inbound.status === 'REVIEW'
    && assistant
    && authoritativeWorkflowMayComplete(
      assistant.content,
      latestRun ?? { status: 'FINISHED', result: assistant.content },
    )
  ) {
    return false;
  }

  return backgroundPollActive
    || taskChatAwaitingWorkflowReply(messages, inbound.task_id, runId, latestRun);
}
