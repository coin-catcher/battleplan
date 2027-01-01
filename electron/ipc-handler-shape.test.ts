import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('ipc handler shape (H4)', () => {
  it('registers ipcMain handlers via promise-returning handler table', () => {
    const mainSource = readFileSync(path.join(process.cwd(), 'electron/main.ts'), 'utf8');
    expect(mainSource).toMatch(/ipcMain\.handle\(channel,\s*async\s*\(_event,\s*\.\.\.args\)\s*=>\s*\{[\s\S]*await handler\(\.\.\.args\)/);
    expect(mainSource).toMatch(/'repo:listTasks': \(projectId\) => repo\(\)\.listTasks/);
  });
});