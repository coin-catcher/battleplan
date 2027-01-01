import type { ProjectTask } from './models';
import type { TaskGraphEdge } from './task-graph';
import { outgoingEdges } from './task-graph';
import type { TaskBriefField } from './task-brief';

export type BlastRadiusTier = 'low' | 'medium' | 'high';

const SENSITIVE_FIELDS = new Set<TaskBriefField>(['goal', 'scope', 'acceptance']);
const MODERATE_FIELDS = new Set<TaskBriefField>(['verify', 'context', 'forbidden', 'standing']);

export function isSensitiveBriefField(field: TaskBriefField): boolean {
  return SENSITIVE_FIELDS.has(field) || MODERATE_FIELDS.has(field);
}

function dependentTaskIds(
  patched: ProjectTask,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  scope?: Set<string>,
): string[] {
  const ids = new Set<string>();
  for (const edge of outgoingEdges(patched.task_id, edges)) {
    if (scope && !scope.has(edge.to_task_id)) continue;
    ids.add(edge.to_task_id);
  }
  for (const task of tasks) {
    if (scope && !scope.has(task.task_id)) continue;
    if (task.dependencies.includes(patched.task_id) || (task.sibling_dependencies ?? []).includes(patched.task_id)) {
      ids.add(task.task_id);
    }
  }
  return [...ids];
}

function maxDependentDepth(
  patched: ProjectTask,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  scope?: Set<string>,
): number {
  const byId = new Map(tasks.map((t) => [t.task_id, t]));
  let max = 0;
  const queue: { id: string; depth: number }[] = dependentTaskIds(patched, tasks, edges, scope).map((id) => ({
    id,
    depth: 1,
  }));
  const seen = new Set<string>();
  while (queue.length) {
    const { id, depth } = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const task = byId.get(id);
    if (task && task.status !== 'DONE') max = Math.max(max, depth);
    if (task) {
      for (const nextId of dependentTaskIds(task, tasks, edges, scope)) {
        if (!seen.has(nextId)) queue.push({ id: nextId, depth: depth + 1 });
      }
    }
  }
  return max;
}

function bulletLines(text: string): string[] {
  return text.split('\n').map((l) => l.trim()).filter((l) => /^[-*]|\d+\./.test(l));
}

function deliverableDeltaPoints(before: string, after: string): number {
  const b = bulletLines(before);
  const a = bulletLines(after);
  if (b.length === a.length) {
    const edits = a.filter((line, i) => line !== b[i]);
    const big = edits.some((line) => line.length > 40);
    return big ? 15 : 0;
  }
  return 35;
}

const PATH_TOKEN = /\b(?:src|battleplan|frontend|faas)\/[\w./-]+|\b`npm [^`]+`/gi;

function newInterfaceTokens(before: string, after: string): number {
  const b = new Set((before.match(PATH_TOKEN) ?? []).map((t) => t.toLowerCase()));
  const added = (after.match(PATH_TOKEN) ?? []).filter((t) => !b.has(t.toLowerCase()));
  return Math.min(30, added.length * 10);
}

function textualDeltaRatio(before: string, after: string): number {
  const a = before.trim();
  const b = after.trim();
  if (!a && !b) return 0;
  const maxLen = Math.max(a.length, b.length, 1);
  let changes = Math.abs(a.length - b.length);
  const minLen = Math.min(a.length, b.length);
  for (let i = 0; i < minLen; i += 1) {
    if (a[i] !== b[i]) changes += 1;
  }
  return changes / maxLen;
}

function textualDeltaPoints(ratio: number): number {
  if (ratio < 0.1) return 0;
  if (ratio < 0.25) return 15;
  if (ratio < 0.4) return 25;
  return 40;
}

export function deterministicBlastRadiusScore(options: {
  patched: ProjectTask;
  field: TaskBriefField;
  before: string;
  after: string;
  tasks: ProjectTask[];
  edges: TaskGraphEdge[];
  scope?: Set<string>;
}): number {
  const { patched, before, after, tasks, edges, scope } = options;
  if (patched.status === 'BLOCKED' || patched.status === 'ABANDONED') return 999;
  const deps = dependentTaskIds(patched, tasks, edges, scope);
  let points = 0;
  if (deps.length === 0) points += 0;
  else if (deps.length <= 2) points += 10;
  else if (deps.length <= 5) points += 25;
  else points += 40;
  const depth = maxDependentDepth(patched, tasks, edges, scope);
  points += Math.min(30, depth * 5);
  const patchedGraph = patched.graph_id?.trim();
  if (patchedGraph && deps.some((id) => tasks.find((t) => t.task_id === id)?.graph_id?.trim() !== patchedGraph)) {
    points += 20;
  }
  if (patched.status === 'DONE') points += 25;
  if (patched.status === 'DOING' || patched.status === 'REVIEW' || patched.status === 'ANALYZE') {
    points += 20;
  }
  if (SENSITIVE_FIELDS.has(options.field) || options.field === 'acceptance') {
    points += deliverableDeltaPoints(before, after);
  }
  points += newInterfaceTokens(before, after);
  points += textualDeltaPoints(textualDeltaRatio(before, after));
  return points;
}

export function tierFromDeterministicScore(score: number): BlastRadiusTier {
  if (score >= 60) return 'high';
  if (score >= 25) return 'medium';
  return 'low';
}

export function combineBlastRadiusTiers(
  deterministic: BlastRadiusTier,
  llm?: BlastRadiusTier | null,
): BlastRadiusTier {
  if (!llm) return deterministic;
  return maxBlastRadiusTier(deterministic, llm);
}

function maxBlastRadiusTier(a: BlastRadiusTier, b: BlastRadiusTier): BlastRadiusTier {
  const rank: Record<BlastRadiusTier, number> = { low: 0, medium: 1, high: 2 };
  return rank[a] >= rank[b] ? a : b;
}

export function scoreBriefFieldChange(
  patched: ProjectTask,
  field: TaskBriefField,
  before: string,
  after: string,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  scope?: Set<string>,
  llmTier?: BlastRadiusTier | null,
): { tier: BlastRadiusTier; deterministic_score: number; llm_tier?: BlastRadiusTier } {
  const score = deterministicBlastRadiusScore({ patched, field, before, after, tasks, edges, scope });
  const deterministic = tierFromDeterministicScore(score);
  const tier = combineBlastRadiusTiers(deterministic, llmTier);
  return { tier, deterministic_score: score, llm_tier: llmTier ?? undefined };
}