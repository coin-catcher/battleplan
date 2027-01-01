import fs from 'node:fs/promises';
import path from 'node:path';
import { FileRepository } from '../../electron/file-repository';
import type { Project, ProjectTask } from '../../src/app/core/models';
import { stabilizeMindmapProjectForE2E } from '../../src/app/core/e2e-mindmap-project-stable';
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
  const spreadX = 220;
  const spreadY = 160;
  const originX = 520;
  const originY = 420;
  const spreadTasks: ProjectTask[] = [];
  for (let index = 0; index < payload.tasks.length; index++) {
    const task = payload.tasks[index]!;
    const spread: ProjectTask = {
      ...task,
      map_x: originX + (index % 4) * spreadX,
      map_y: originY + Math.floor(index / 4) * spreadY,
      updated_at: new Date().toISOString(),
    };
    await repo.saveTask(spread);
    spreadTasks.push(spread);
  }
  const project = stabilizeMindmapProjectForE2E({
    ...payload.project,
    map_x: originX - 180,
    map_y: originY - 60,
  });
  await repo.saveProject(project);
  return { project, tasks: spreadTasks };
}

export function electronUserDataDir(tempRoot: string): string {
  return path.join(tempRoot, 'electron-user-data');
}