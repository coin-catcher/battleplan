import { describe, expect, it } from 'vitest';
import type { Project, ProjectTask } from './models';
import {
  canAutoResumeDiscoveryOnOpen,
  isBrainstormingAbandoned,
  shouldRestartBrainstormSession,
} from './brainstorm-session';

const brainstorm: ProjectTask = {
  task_id: 'b1',
  project_id: 'p1',
  title: 'Brainstorm',
  prompt: '',
  dependencies: [],
  status: 'DOING',
  output_type: 'research',
  node_kind: 'brainstorm',
  order: 0,
  created_at: '',
  updated_at: '',
};

const project = (discovery_session?: Project['discovery_session']): Project => ({
  project_id: 'p1',
  title: 'P',
  repo_url: '',
  starting_ref: 'main',
  created_at: '',
  updated_at: '',
  discovery_session,
});

describe('brainstorm-session', () => {
  it('detects abandoned and DONE as session restart', () => {
    expect(shouldRestartBrainstormSession({ ...brainstorm, brainstorming_abandoned: true }, null)).toBe(true);
    expect(shouldRestartBrainstormSession({ ...brainstorm, status: 'DONE' }, null)).toBe(true);
    expect(shouldRestartBrainstormSession(brainstorm, null)).toBe(false);
  });

  it('does not restart while Start Discovery session is active on project', () => {
    const active = project({ source_task_id: 'b1', phase: 'partition', layer: 1, active_graph_id: 'g', active_graph_goal: 'x', partition_titles: [], partition_index: 0 });
    expect(shouldRestartBrainstormSession({ ...brainstorm, status: 'DONE' }, active)).toBe(true);
    expect(shouldRestartBrainstormSession(brainstorm, active)).toBe(false);
  });

  it('blocks auto-resume on open when abandoned', () => {
    expect(canAutoResumeDiscoveryOnOpen({ ...brainstorm, brainstorming_abandoned: true })).toBe(false);
    expect(canAutoResumeDiscoveryOnOpen(brainstorm)).toBe(true);
    expect(isBrainstormingAbandoned({ ...brainstorm, brainstorming_abandoned: true })).toBe(true);
  });
});