import fs from 'node:fs/promises';
import path from 'node:path';
import { FileRepository } from '../../electron/file-repository';
import type { Project, ProjectTask } from '../../src/app/core/models';
import { mindmapBrowserSeedPayloadMigrated } from '../../e2e/seed-indexeddb';

export async function seedElectronUserDataProjects(projectsRoot: string): Promise<{
  project: Project;
  tasks: ProjectTask[];
}> {
  await fs.mkdir(projectsRoot, { recursive: true });
  const repo = new FileRepository(projectsRoot);
  const payload = mindmapBrowserSeedPayloadMigrated();
  await repo.writeAppConfig({
    cursor_api_key: 'playwright-test-key',
    current_project_id: payload.project.project_id,
  });
  await repo.saveProject(payload.project);
  for (const task of payload.tasks) {
    await repo.saveTask(task);
  }
  return { project: payload.project, tasks: payload.tasks };
}

export function electronUserDataDir(tempRoot: string): string {
  return path.join(tempRoot, 'electron-user-data');
}