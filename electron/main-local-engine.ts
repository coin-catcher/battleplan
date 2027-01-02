import type { CursorClient } from '../src/app/data/cursor-browser';
import { LocalEngine } from '../src/app/data/local-engine';
import type { FileRepository } from './file-repository';

function noopCursorClient(): CursorClient {
  return {
    async createAgent() {
      return {
        agent: { id: 'main-engine', name: 'Main', status: 'IDLE', url: 'https://cursor.com/agents/main-engine' },
        run: { id: 'run-main', agentId: 'main-engine', status: 'FINISHED' },
      };
    },
    async getAgent() {
      return { id: 'main-engine', name: 'Main', status: 'IDLE', url: 'https://cursor.com/agents/main-engine' };
    },
    async updateAgent() {
      return true;
    },
    async archiveAgent() {},
    async createRun() {
      return { id: 'run-main', agentId: 'main-engine', status: 'FINISHED' };
    },
    async listRuns() {
      return [];
    },
    async getRun() {
      return { id: 'run-main', agentId: 'main-engine', status: 'FINISHED' };
    },
    async streamRunText() {
      return undefined;
    },
    async streamRunSnapshot() {
      return undefined;
    },
    async listArtifacts() {
      return [];
    },
    async downloadArtifact() {
      return { url: 'https://example.test', expiresAt: '2099-01-01T00:00:00.000Z' };
    },
  };
}

let engineInstance: LocalEngine | null = null;

export function mainLocalEngine(store: FileRepository): LocalEngine {
  if (!engineInstance) {
    engineInstance = new LocalEngine(store, noopCursorClient());
  }
  return engineInstance;
}