import { describe, expect, it } from 'vitest';
import { formatDecisionsAlreadyMadeBlock } from './decision-propagate';

describe('decision-propagate', () => {
  it('formats binding decisions block', () => {
    const block = formatDecisionsAlreadyMadeBlock([{
      decision_id: 'G4',
      question: 'Session storage?',
      chosen_option: 'HttpOnly cookies',
      decided_by: 'human',
      decided_at: 't',
      source_task_id: 'a',
      scope: { kind: 'graph', graph_id: 'g1' },
      status: 'active',
    }]);
    expect(block).toContain('do not re-ask');
    expect(block).toContain('G4');
    expect(block).toContain('HttpOnly cookies');
  });
});