import { describe, expect, it } from 'vitest';
import { MemoryRepository } from './memory-repository';
import { LocalEngine } from './local-engine';
import { defaultScoringConfig, scoringConfigGitPath } from '../core/scoring-config';

describe('local-engine scoring_config', () => {
  it('reads defaults when mirror file is missing', async () => {
    const repo = new MemoryRepository();
    const project = {
      project_id: 'p1',
      title: 'P',
      created_at: 't',
      updated_at: 't',
    };
    await repo.saveProject(project);
    const engine = new LocalEngine(repo);
    const config = await engine.readProjectScoringConfig('p1');
    expect(config.gap_audit.gap_audit_max_new_tasks_per_audit).toBe(10);
  });

  it('persists scoring config to git mirror', async () => {
    const repo = new MemoryRepository();
    const project = {
      project_id: 'p1',
      title: 'P',
      created_at: 't',
      updated_at: 't',
    };
    await repo.saveProject(project);
    const engine = new LocalEngine(repo);
    const next = defaultScoringConfig();
    next.gap_audit.gap_audit_max_new_tasks_per_audit = 8;
    await engine.saveProjectScoringConfig('p1', next);
    const raw = await repo.readGitMirrorFile('p1', scoringConfigGitPath('p1'));
    expect(raw).toContain('"gap_audit_max_new_tasks_per_audit": 8');
  });
});