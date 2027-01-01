import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('ipc handler shape (H4)', () => {
  it('registers ipcMain handlers via promise-returning handler table', () => {
    const mainSource = readFileSync(path.join(process.cwd(), 'electron/main.ts'), 'utf8');
    expect(mainSource).toContain("ipcMain.handle(channel, (_event, ...args) => handler(...args))");
    expect(mainSource).toMatch(/'repo:listTasks': \(projectId\) => repo\(\)\.listTasks/);
  });
});