import { parseCursorAgentPayloadMode } from '../core/cursor-agent-mode';
import { parseCursorRunStreamBody, type CursorRunStreamSnapshot } from '../core/cursor-run-stream';
import { scheduleCursorGetRun } from '../core/cursor-get-run-scheduler';
import { CursorAgentBusyError, isCursorAgentBusyMessage } from './cursor-agent-busy';

export interface CursorAgent {
  id: string;
  name: string;
  status: string;
  url: string;
  latestRunId?: string;
  mode?: 'agent' | 'plan';
}

export interface CursorGitBranch {
  repoUrl: string;
  branch?: string;
  prUrl?: string;
}

export interface CursorRun {
  id: string;
  agentId: string;
  status: string;
  result?: string;
  git?: { branches: CursorGitBranch[] };
  mode?: 'agent' | 'plan';
}

export interface CursorArtifact {
  path: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface ArtifactDownload {
  url: string;
  expiresAt: string;
}

/** Cursor Cloud Agent repo policy: Battleplan owns PRs; agents use one auto branch per agent. */
export const CURSOR_AGENT_DISABLE_PLATFORM_PRS = {
  autoCreatePR: false,
  workOnCurrentBranch: false,
} as const;

export const BATTLEPLAN_AGENT_ENV_VARS: Record<string, string> = {
  BATTLEPLAN_PR_POLICY: 'cursor_agents_must_not_create_or_merge_pull_requests',
};

export interface CreateAgentInput {
  prompt: string;
  name?: string;
  mode?: 'agent' | 'plan';
  repoUrl?: string;
  startingRef?: string;
  /** Ignored — platform PR creation is always disabled. */
  autoCreatePr?: boolean;
  /** Ignored — PR-scoped agent creates are not allowed. */
  prUrl?: string;
  envVars?: Record<string, string>;
  /** Optional override for library Cursor agents (falls back to global Cursor key). */
  apiKey?: string;
}

export interface CursorClient {
  createAgent(input: CreateAgentInput): Promise<{ agent: CursorAgent; run: CursorRun }>;
  getAgent(agentId: string, apiKey?: string): Promise<CursorAgent>;
  updateAgent(agentId: string, patch: { mode: 'agent' | 'plan' }, apiKey?: string): Promise<boolean>;
  archiveAgent(agentId: string): Promise<void>;
  createRun(agentId: string, input: {
    text: string;
    mode?: 'agent' | 'plan';
    apiKey?: string;
    delivery?: 'steer';
  }): Promise<CursorRun>;
  listRuns(agentId: string): Promise<CursorRun[]>;
  getRun(agentId: string, runId: string): Promise<CursorRun>;
  streamRunText(agentId: string, runId: string): Promise<string | undefined>;
  streamRunSnapshot(agentId: string, runId: string): Promise<CursorRunStreamSnapshot | undefined>;
  listArtifacts(agentId: string): Promise<CursorArtifact[]>;
  downloadArtifact(agentId: string, path: string): Promise<ArtifactDownload>;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function mapAgent(value: unknown): CursorAgent {
  const record = asRecord(value);
  const mode = parseCursorAgentPayloadMode(record);
  return {
    id: String(record['id'] ?? ''),
    name: String(record['name'] ?? ''),
    status: String(record['status'] ?? ''),
    url: String(record['url'] ?? ''),
    latestRunId: typeof record['latestRunId'] === 'string' ? record['latestRunId'] : undefined,
    mode,
  };
}

function extractAgentIdFromPath(path: string): string | undefined {
  const match = path.match(/\/v1\/agents\/([^/]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : undefined;
}

function runResultFromRecord(record: Record<string, unknown>): string | undefined {
  if (typeof record['result'] === 'string') return record['result'];
  if (typeof record['output'] === 'string') return record['output'];
  const output = asRecord(record['output']);
  if (typeof output['text'] === 'string') return output['text'];
  if (typeof record['finalMessage'] === 'string') return record['finalMessage'];
  const message = asRecord(record['message']);
  if (typeof message['text'] === 'string') return message['text'];
  return undefined;
}

function mapRun(value: unknown): CursorRun {
  const record = asRecord(value);
  const git = asRecord(record['git']);
  const branches = Array.isArray(git['branches']) ? git['branches'].map((item) => {
    const branch = asRecord(item);
    return {
      repoUrl: String(branch['repoUrl'] ?? ''),
      branch: typeof branch['branch'] === 'string' ? branch['branch'] : undefined,
      prUrl: typeof branch['prUrl'] === 'string' ? branch['prUrl'] : undefined,
    };
  }) : undefined;
  const modeRaw = typeof record['mode'] === 'string' ? record['mode'].trim().toLowerCase() : '';
  const mode = modeRaw === 'plan' ? 'plan' as const : modeRaw === 'agent' ? 'agent' as const : undefined;
  return {
    id: String(record['id'] ?? ''),
    agentId: String(record['agentId'] ?? ''),
    status: String(record['status'] ?? '').trim().toUpperCase(),
    result: runResultFromRecord(record),
    git: branches ? { branches } : undefined,
    mode,
  };
}

export function normalizeRepoUrl(repoUrl: string): string {
  if (/^https?:\/\//i.test(repoUrl)) return repoUrl.replace(/\/$/, '');
  return `https://${repoUrl.replace(/\/$/, '')}`;
}

export class BrowserCursor implements CursorClient {
  constructor(private readonly apiKey: () => string) {}

  async createAgent(input: CreateAgentInput): Promise<{ agent: CursorAgent; run: CursorRun }> {
    const body: Record<string, unknown> = {
      prompt: { text: input.prompt },
      mode: input.mode ?? 'agent',
      ...CURSOR_AGENT_DISABLE_PLATFORM_PRS,
      envVars: { ...BATTLEPLAN_AGENT_ENV_VARS, ...(input.envVars ?? {}) },
    };
    if (input.name) body['name'] = input.name.slice(0, 100);
    if (input.repoUrl) {
      const repo: Record<string, string> = { url: input.repoUrl };
      if (input.startingRef) repo['startingRef'] = input.startingRef;
      body['repos'] = [repo];
    }
    const payload = await this.request<Record<string, unknown>>('POST', '/v1/agents', body, input.apiKey);
    return { agent: mapAgent(payload['agent']), run: mapRun(payload['run']) };
  }

  async getAgent(agentId: string, apiKey?: string): Promise<CursorAgent> {
    const payload = await this.request<Record<string, unknown>>(
      'GET',
      `/v1/agents/${encodeURIComponent(agentId)}`,
      undefined,
      apiKey,
    );
    return mapAgent(payload);
  }

  /** Returns true when Cursor accepted the update; false when PATCH is unsupported. */
  async updateAgent(
    agentId: string,
    patch: { mode: 'agent' | 'plan' },
    apiKey?: string,
  ): Promise<boolean> {
    try {
      await this.request(
        'PATCH',
        `/v1/agents/${encodeURIComponent(agentId)}`,
        patch,
        apiKey,
      );
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/404|405|not found|method not allowed/i.test(message)) return false;
      throw error;
    }
  }

  async archiveAgent(agentId: string): Promise<void> {
    await this.request('POST', `/v1/agents/${encodeURIComponent(agentId)}/archive`);
  }

  async createRun(agentId: string, input: {
    text: string;
    mode?: 'agent' | 'plan';
    apiKey?: string;
    delivery?: 'steer';
  }): Promise<CursorRun> {
    const body: Record<string, unknown> = input.delivery === 'steer'
      ? { prompt: { text: input.text }, delivery: 'steer' }
      : { prompt: { text: input.text } };
    if (input.delivery !== 'steer' && input.mode) body['mode'] = input.mode;
    const payload = await this.request<Record<string, unknown>>(
      'POST',
      `/v1/agents/${encodeURIComponent(agentId)}/runs`,
      body,
      input.apiKey,
    );
    return mapRun(payload['run'] ?? payload);
  }

  async listRuns(agentId: string): Promise<CursorRun[]> {
    const payload = await this.request<Record<string, unknown>>(
      'GET',
      `/v1/agents/${encodeURIComponent(agentId)}/runs?limit=20`,
    );
    const items = Array.isArray(payload['items']) ? payload['items'] : [];
    return items.map((item) => mapRun(item));
  }

  async getRun(agentId: string, runId: string): Promise<CursorRun> {
    const key = `${agentId}:${runId}`;
    return scheduleCursorGetRun(key, async () => mapRun(await this.request(
      'GET',
      `/v1/agents/${encodeURIComponent(agentId)}/runs/${encodeURIComponent(runId)}`,
    )));
  }

  async streamRunSnapshot(agentId: string, runId: string): Promise<CursorRunStreamSnapshot | undefined> {
    const apiKey = this.apiKey().trim();
    if (!apiKey) return undefined;
    let response: Response;
    try {
      response = await fetch(
        `https://api.cursor.com/v1/agents/${encodeURIComponent(agentId)}/runs/${encodeURIComponent(runId)}/stream`,
        {
          headers: {
            authorization: `Basic ${btoa(`${apiKey}:`)}`,
            accept: 'text/event-stream',
          },
        },
      );
    } catch {
      return undefined;
    }
    if (!response.ok) return undefined;
    const snapshot = parseCursorRunStreamBody(await response.text());
    return snapshot.text || snapshot.pendingQuestions.length > 0 ? snapshot : undefined;
  }

  async streamRunText(agentId: string, runId: string): Promise<string | undefined> {
    const snapshot = await this.streamRunSnapshot(agentId, runId);
    return snapshot?.text || undefined;
  }

  async listArtifacts(agentId: string): Promise<CursorArtifact[]> {
    const payload = await this.request<Record<string, unknown>>(
      'GET',
      `/v1/agents/${encodeURIComponent(agentId)}/artifacts`,
    );
    const items = Array.isArray(payload['items']) ? payload['items'] : [];
    return items.map((item) => {
      const record = asRecord(item);
      return {
        path: String(record['path'] ?? ''),
        sizeBytes: Number(record['sizeBytes'] ?? 0),
        updatedAt: String(record['updatedAt'] ?? ''),
      };
    }).filter((item) => item.path.length > 0);
  }

  async downloadArtifact(agentId: string, path: string): Promise<ArtifactDownload> {
    const payload = await this.request<Record<string, unknown>>(
      'GET',
      `/v1/agents/${encodeURIComponent(agentId)}/artifacts/download?path=${encodeURIComponent(path)}`,
    );
    return {
      url: String(payload['url'] ?? ''),
      expiresAt: String(payload['expiresAt'] ?? ''),
    };
  }

  private async request<T>(method: string, path: string, body?: unknown, apiKeyOverride?: string): Promise<T> {
    const apiKey = (apiKeyOverride ?? this.apiKey()).trim();
    if (!apiKey) throw new Error('Save a Cursor API key in this browser before talking to Cursor.');
    let response: Response;
    try {
      response = await fetch(`https://api.cursor.com${path}`, {
        method,
        headers: {
          authorization: `Basic ${btoa(`${apiKey}:`)}`,
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new Error('The browser could not reach the Cursor API.');
    }
    const text = await response.text();
    let parsed: unknown = {};
    if (text) {
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        parsed = { message: text };
      }
    }
    if (!response.ok) {
      const record = asRecord(parsed);
      const message = typeof record['message'] === 'string' && record['message']
        ? record['message']
        : text || response.statusText;
      if (response.status === 409 || isCursorAgentBusyMessage(message)) {
        const agentId = extractAgentIdFromPath(path);
        throw new CursorAgentBusyError(agentId ?? 'unknown', message);
      }
      throw new Error(`Cursor API error: ${message}`);
    }
    return parsed as T;
  }
}
