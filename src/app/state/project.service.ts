import { Injectable, computed, inject, signal } from '@angular/core';
import { BattleplanApi } from '../api/battleplan-api.service';
import {
  mergeProjectGitPolicy,
  sourceBranch,
  targetBranch,
  type ProjectGitPolicyView,
} from '../core/git-branch-policy';
import type { Project } from '../core/models';
import type { ProjectContextBundle } from '../core/project-context';
import type { TaskGraphsProjectGit } from '../core/task-graphs-document';

export type { ProjectContextBundle };

@Injectable({ providedIn: 'root' })
export class ProjectService {
  private readonly api = inject(BattleplanApi);
  private readonly cache = signal<Record<string, ProjectContextBundle>>({});
  readonly activeProjectId = signal<string | null>(null);

  readonly active = computed(() => {
    const projectId = this.activeProjectId();
    if (!projectId) return null;
    return this.cache()[projectId] ?? null;
  });

  context(projectId: string): ProjectContextBundle | null {
    return this.cache()[projectId] ?? null;
  }

  hasRepository(projectId?: string): boolean {
    const id = projectId ?? this.activeProjectId();
    if (!id) return false;
    const ctx = id === this.activeProjectId() ? this.active() : this.context(id);
    return Boolean(ctx?.policy.repository_url?.trim());
  }

  repositoryUrl(): string {
    return this.active()?.policy.repository_url?.trim() ?? '';
  }

  sourceBranch(): string {
    const ctx = this.active();
    if (!ctx) return 'develop';
    return sourceBranch(ctx.project, ctx.docGit);
  }

  targetBranch(): string {
    const ctx = this.active();
    if (!ctx) return 'main';
    return targetBranch(ctx.project, ctx.docGit);
  }

  policy(): ProjectGitPolicyView | null {
    return this.active()?.policy ?? null;
  }

  async load(projectId: string): Promise<ProjectContextBundle> {
    const bundle = await this.api.getProjectContext(projectId);
    this.putCache(projectId, bundle);
    return bundle;
  }

  async reload(projectId: string): Promise<ProjectContextBundle> {
    return this.load(projectId);
  }

  async setActive(projectId: string | null): Promise<void> {
    this.activeProjectId.set(projectId);
    if (projectId) await this.load(projectId);
  }

  async ensureActive(projectId: string): Promise<void> {
    this.activeProjectId.set(projectId);
    if (!this.context(projectId)) await this.load(projectId);
  }

  patchProject(project: Project): void {
    const existing = this.cache()[project.project_id];
    const docGit = existing?.docGit ?? null;
    this.putCache(project.project_id, {
      project,
      docGit,
      policy: mergeProjectGitPolicy(project, docGit),
    });
  }

  patchDocGit(projectId: string, docGit: TaskGraphsProjectGit | null): void {
    const existing = this.cache()[projectId];
    const project = existing?.project;
    if (!project) return;
    this.putCache(projectId, {
      project,
      docGit,
      policy: mergeProjectGitPolicy(project, docGit),
    });
  }

  invalidate(projectId: string): void {
    this.cache.update((entries) => {
      const next = { ...entries };
      delete next[projectId];
      return next;
    });
  }

  private putCache(projectId: string, bundle: ProjectContextBundle): void {
    this.cache.update((entries) => ({ ...entries, [projectId]: bundle }));
  }
}