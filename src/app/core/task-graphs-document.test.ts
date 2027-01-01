import { describe, expect, it } from 'vitest';
import type { Project, ProjectTask } from './models';
import {
  applyTaskGraphsDocument,
  buildTaskGraphsDocument,
  childRootGraphId,
  stripGraphFieldsFromProject,
  summarizeTaskGraphPartitions,
  tasksInGraphScope,
} from './task-graphs-document';

const project = (partial?: Partial<Project>): Project => ({
  project_id: 'p1',
  title: 'Demo',
  initial_prompt: '',
  cursor_chat_link: '',
  task_graph_edges: [{ edge_id: 'tree:a->b', from_task_id: 'a', to_task_id: 'b', kind: 'tree' }],
  map_x: 10,
  map_y: 20,
  created_at: '',
  updated_at: '',
  ...partial,
});

const task = (partial: Partial<ProjectTask>): ProjectTask => ({
  task_id: 't1',
  project_id: 'p1',
  title: 'T1',
  prompt: '',
  dependencies: [],
  status: 'TODO',
  output_type: 'code',
  order: 0,
  created_at: '',
  updated_at: '',
  ...partial,
});

describe('task-graphs-document', () => {
  it('strips graph fields for local project_config storage', () => {
    const stripped = stripGraphFieldsFromProject(project());
    expect(stripped.task_graph_edges).toBeUndefined();
    expect(stripped.map_x).toBeUndefined();
  });

  it('round-trips graph overlay onto tasks', () => {
    const tasks = [
      task({ task_id: 'a', title: 'A', graph_id: 'g1' }),
      task({ task_id: 'b', title: 'B', graph_id: 'g2', status: 'DONE' }),
    ];
    const doc = buildTaskGraphsDocument(project(), tasks);
    doc.nodes.find((node) => node.task_id === 'a')!.title = 'A patched';
    const applied = applyTaskGraphsDocument(project(), tasks, doc);
    expect(applied.tasks.find((item) => item.task_id === 'a')?.title).toBe('A patched');
    expect(applied.project.map_x).toBe(10);
  });

  it('keeps task document graph_id when graph node omits graph_id', () => {
    const live = task({ task_id: 'a', title: 'A', graph_id: 'g-live' });
    const doc = buildTaskGraphsDocument(project(), [task({ task_id: 'a', title: 'A' })]);
    const node = doc.nodes.find((n) => n.task_id === 'a');
    if (node) delete node.graph_id;
    const applied = applyTaskGraphsDocument(project(), [live], doc);
    expect(applied.tasks[0]?.graph_id).toBe('g-live');
  });

  it('does not overwrite live task workflow status from stale graph nodes', () => {
    const live = task({ task_id: 'a', title: 'A', status: 'REVIEW' });
    const doc = buildTaskGraphsDocument(project(), [task({ task_id: 'a', title: 'A', status: 'TODO' })]);
    const applied = applyTaskGraphsDocument(project(), [live], doc);
    expect(applied.tasks[0]?.status).toBe('REVIEW');
  });

  it('keeps user-configured project git when applying a remote task_graphs document', () => {
    const p = project({
      release_source_ref: 'develop',
      repo_url: 'https://github.com/coin-catcher/battleplan',
      release_version_branch: 'cursor/mindmap-task-interactions-3ef6',
    });
    const localGit = {
      repository_url: 'https://github.com/coin-catcher/battleplan',
      source_branch: 'develop',
      project_working_branch: 'cursor/mindmap-task-interactions-3ef6',
      user_configured: { repository_url: true, project_working_branch: true },
    };
    const doc = buildTaskGraphsDocument(p, [task({ task_id: 'a' })]);
    doc.git = {
      repository_url: 'https://github.com/coin-catcher/wrong',
      source_branch: 'develop',
      project_working_branch: 'cursor/battleplan-app-15ddb36c',
    };
    const applied = applyTaskGraphsDocument(p, [task({ task_id: 'a' })], doc, { localGit });
    expect(applied.project.repo_url).toBe('https://github.com/coin-catcher/battleplan');
    expect(applied.project.release_version_branch).toBe('cursor/mindmap-task-interactions-3ef6');
  });

  it('round-trips git block and brief.git on nodes', () => {
    const tasks = [
      task({
        task_id: 'a',
        brief: {
          goal: 'g',
          scope: 's',
          context: 'c',
          acceptance: 'a',
          verify: 'v',
          timebox: 't',
          forbidden: 'f',
          report: 'r',
          standing: 'st',
          git: { working_branch: 'cursor/work-a' },
        },
      }),
    ];
    const doc = buildTaskGraphsDocument(
      project({
        repo_url: 'https://github.com/o/r',
        release_source_ref: 'develop',
        release_target_ref: 'main',
        release_version_branch: 'cursor/project',
      }),
      tasks,
    );
    expect(doc.git?.repository_url).toContain('github.com');
    expect(doc.git?.source_branch).toBe('develop');
    expect(doc.git?.project_working_branch).toBe('cursor/project');
    expect(doc.nodes[0]?.brief?.git?.working_branch).toBe('cursor/work-a');
    const applied = applyTaskGraphsDocument(project(), tasks, doc);
    expect(applied.project.release_source_ref).toBe('develop');
    expect(applied.tasks[0]?.brief?.git?.working_branch).toBe('cursor/work-a');
  });

  it('filters scope by graph_id and excludes DONE', () => {
    const tasks = [
      task({ task_id: '1', graph_id: 'g-open', status: 'TODO' }),
      task({ task_id: '2', graph_id: 'g-done', status: 'DONE' }),
      task({ task_id: '3', graph_id: 'g-other', status: 'TODO' }),
    ];
    const scoped = tasksInGraphScope(tasks, ['g-open', 'g-done'], true);
    expect(scoped.map((item) => item.task_id)).toEqual(['1']);
    const summary = summarizeTaskGraphPartitions(project(), tasks);
    expect(summary.length).toBe(3);
  });

  it('surfaces a full-graph partition when no task has graph_id', () => {
    const tasks = [
      task({ task_id: '1', status: 'TODO' }),
      task({ task_id: '2', status: 'DONE' }),
    ];
    const summary = summarizeTaskGraphPartitions(project(), tasks);
    expect(summary).toHaveLength(1);
    expect(summary[0]?.graph_id).toBe('__full_graph__');
    expect(summary[0]?.task_count).toBe(2);
    const scoped = tasksInGraphScope(tasks, ['__full_graph__'], true);
    expect(scoped.map((item) => item.task_id)).toEqual(['1']);
  });

  it('derives gap partitions from direct children of the brainstorm task when graph_id is absent', () => {
    const root = task({ task_id: 'root', node_kind: 'brainstorm', dependencies: ['a', 'b'], order: 0 });
    const partitionA = task({ task_id: 'a', title: 'Partition A', dependencies: ['a1'], order: 1 });
    const aChild = task({ task_id: 'a1', title: 'A child', order: 2 });
    const partitionB = task({ task_id: 'b', title: 'Partition B', order: 3 });
    const tasks = [root, partitionA, aChild, partitionB];
    const summary = summarizeTaskGraphPartitions(project(), tasks, { brainstormRootTaskId: 'root' });
    expect(summary).toHaveLength(2);
    expect(summary.every((row) => row.derived_from_child_root)).toBe(true);
    expect(summary.find((row) => row.root_task_id === 'a')?.task_count).toBe(2);
    const scoped = tasksInGraphScope(tasks, [childRootGraphId('a')], false);
    expect(scoped.map((item) => item.task_id).sort()).toEqual(['a', 'a1']);
  });

  it('lists graph_discovery_index entries even when tasks lack graph_id', () => {
    const tasks = [task({ task_id: '1' })];
    const scopedProject = {
      ...project(),
      graph_discovery_index: [{
        graph_id: 'partition-a',
        root_task_id: '1',
        final_goal: 'Goal A',
        task_summary: 'summary',
        completed_at: '2026-01-01T00:00:00.000Z',
      }],
    };
    const summary = summarizeTaskGraphPartitions(scopedProject, tasks);
    expect(summary.some((row) => row.graph_id === 'partition-a')).toBe(true);
  });
});