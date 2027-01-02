import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildApplicationMenu,
  rebuildApplicationMenu,
  setCloseProjectEnabled,
  setExportProjectEnabled,
  setGraphOrchestrationTraceEnabled,
  setSaveEnabled,
} from './application-menu';
import { readJsonFile } from './atomic-write';
import { exportProject, importProject } from './battleplan-archive';
import type { AppConfigDocument, AppWindowBounds } from './document-types';
import { runAgentConnectionInMain } from './agent-connection';
import { fetchAgentStatisticsLive } from './agent-statistics';
import { FileRepository } from './file-repository';
import { downloadReleaseAsset, installDownloadedRelease } from './release-installer';
import {
  downloadProgressMessage,
  downloadProgressPercent,
  type UpdateInstallProgressPayload,
} from './update-install-progress';
import {
  BATTLEPLAN_RELEASE_REPO,
  githubAuthHeaders,
  isNewerVersion,
  latestProductionRelease,
  normalizeVersion,
  selectInstallerAsset,
  type GithubRelease,
  type GithubReleaseAsset,
} from './desktop-release-update';
import type {
  ChatArtifact,
  ChatMessage,
  Project,
  ProjectTask,
  TaskCodeOutput,
  TaskResearchOutput,
} from '../src/app/core/models';
import { attachExternalLinkHandlers } from './external-links';
import { openExternalUrlIfAllowed } from './open-external-url';
import { scheduleDeferredStartupWork } from './startup-schedule';
import { AgentStatusMonitor } from './agent-status-monitor';
import { runStructuralApproveInMain, runStructuralRejectInMain } from './structural-gap-audit-main';

const GITHUB_OWNER = BATTLEPLAN_RELEASE_REPO.owner;
const GITHUB_REPO = BATTLEPLAN_RELEASE_REPO.repo;

/** Honor Playwright/CI `--user-data-dir` before any `app.getPath('userData')` (default path ignores seeded fixtures). */
function applyUserDataDirFromArgv(): void {
  const prefix = '--user-data-dir=';
  const entry = process.argv.find((arg) => arg.startsWith(prefix));
  if (!entry) return;
  const dir = entry.slice(prefix.length).trim();
  if (!dir) return;
  app.setPath('userData', path.resolve(dir));
}
applyUserDataDirFromArgv();

let mainWindow: BrowserWindow | null = null;
let repository: FileRepository | null = null;
let agentStatusMonitor: AgentStatusMonitor | null = null;
let pendingRelease: { version: string; asset: GithubReleaseAsset } | null = null;
let windowStateSaveTimer: ReturnType<typeof setTimeout> | undefined;

function dataRoot(): string {
  return path.join(app.getPath('userData'), 'projects');
}

function repo(): FileRepository {
  if (!repository) repository = new FileRepository(dataRoot());
  return repository;
}

function normalizeWindowBounds(bounds: AppWindowBounds | undefined): Electron.Rectangle | undefined {
  if (!bounds) return undefined;
  const { x, y, width, height } = bounds;
  if (![x, y, width, height].every((value) => Number.isFinite(value))) return undefined;
  if (width < 960 || height < 640) return undefined;
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}

async function persistWindowState(window: BrowserWindow): Promise<void> {
  const patch: Partial<AppConfigDocument> = {
    window_maximized: window.isMaximized(),
  };
  if (!window.isMaximized()) {
    patch.window_bounds = window.getBounds();
  }
  await repo().writeAppConfig(patch);
}

function scheduleWindowStateSave(window: BrowserWindow): void {
  if (windowStateSaveTimer) clearTimeout(windowStateSaveTimer);
  windowStateSaveTimer = setTimeout(() => {
    void persistWindowState(window).catch((error) => console.warn('Could not save window state', error));
  }, 400);
}

function attachWindowStatePersistence(window: BrowserWindow): void {
  const saveNow = (): void => {
    void persistWindowState(window).catch((error) => console.warn('Could not save window state', error));
  };
  window.on('resize', () => scheduleWindowStateSave(window));
  window.on('move', () => scheduleWindowStateSave(window));
  window.on('maximize', saveNow);
  window.on('unmaximize', saveNow);
  window.on('close', saveNow);
}

async function createWindow(): Promise<void> {
  const config = await repo().readAppConfig();
  const savedBounds = normalizeWindowBounds(config.window_bounds);
  mainWindow = new BrowserWindow({
    width: savedBounds?.width ?? 1440,
    height: savedBounds?.height ?? 900,
    x: savedBounds?.x,
    y: savedBounds?.y,
    minWidth: 960,
    minHeight: 640,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (config.window_maximized) {
    mainWindow.maximize();
  }

  attachWindowStatePersistence(mainWindow);

  const devUrl = process.env['BATTLEPLAN_DEV_SERVER_URL'];
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../../dist/frontend/browser/index.html'));
  }

  // Apply to every BrowserWindow webContents (security: no blank popup windows for external URLs).
  attachExternalLinkHandlers(mainWindow.webContents, {
    devServerUrl: devUrl,
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerRepositoryHandlers(): void {
  const handlers: Record<string, (...args: unknown[]) => Promise<unknown>> = {
    'repo:saveProject': (project) => repo().saveProject(project as Project),
    'repo:getProject': (projectId) => repo().getProject(projectId as string),
    'repo:listProjects': () => repo().listProjects(),
    'repo:deleteProject': (projectId) => repo().deleteProject(projectId as string),
    'repo:saveTask': (task) => repo().saveTask(task as ProjectTask),
    'repo:saveTasks': (tasks) => repo().saveTasks(tasks as ProjectTask[]),
    'repo:getTask': (taskId) => repo().getTask(taskId as string),
    'repo:listTasks': (projectId) => repo().listTasks(projectId as string),
    'repo:deleteTask': (taskId) => repo().deleteTask(taskId as string),
    'repo:getCodeOutput': (taskId) => repo().getCodeOutput(taskId as string),
    'repo:saveCodeOutput': (output) => repo().saveCodeOutput(output as TaskCodeOutput),
    'repo:clearCodeOutput': (taskId) => repo().clearCodeOutput(taskId as string),
    'repo:getResearchOutput': (taskId) => repo().getResearchOutput(taskId as string),
    'repo:saveResearchOutput': (output) => repo().saveResearchOutput(output as TaskResearchOutput),
    'repo:clearResearchOutput': (taskId) => repo().clearResearchOutput(taskId as string),
    'repo:writeGitMirrorFile': async (projectId, gitRelativePath, content) => {
      await repo().writeGitMirrorFile(projectId as string, gitRelativePath as string, content as string);
    },
    'repo:readGitMirrorFile': (projectId, gitRelativePath) =>
      repo().readGitMirrorFile(projectId as string, gitRelativePath as string),
    'repo:ensureLocalWorkspaceLayout': () => repo().ensureLocalWorkspaceLayout(),
    'repo:stageUpstreamInputsForTask': (projectId, taskId, upstream) =>
      repo().stageUpstreamInputsForTask(
        projectId as string,
        taskId as string,
        upstream as import('./task-workspace-staging').UpstreamInputSpec[],
      ),
    'repo:readTaskGraphsDocument': (projectId) => repo().readTaskGraphsDocument(projectId as string),
    'repo:writeTaskGraphsDocument': async (projectId, document) => {
      await repo().writeTaskGraphsDocument(
        projectId as string,
        document as import('../src/app/core/task-graphs-document').TaskGraphsDocument,
      );
      return { ok: true };
    },
    'repo:taskGraphsFileExists': (projectId) => repo().taskGraphsFileExists(projectId as string),
    'repo:readDecisionLedgerDocument': (projectId) => repo().readDecisionLedgerDocument(projectId as string),
    'repo:writeDecisionLedgerDocument': async (projectId, document) => {
      await repo().writeDecisionLedgerDocument(
        projectId as string,
        document as import('../src/app/core/decision-ledger-document').DecisionLedgerDocument,
      );
      return { ok: true };
    },
    'repo:listProjectMessages': (projectId) => repo().listProjectMessages(projectId as string),
    'repo:listTaskMessages': (taskId) => repo().listTaskMessages(taskId as string),
    'repo:saveMessage': (message) => repo().saveMessage(message as ChatMessage),
    'repo:listPendingChanges': (projectId) => repo().listPendingChanges(projectId as string),
    'repo:savePendingChanges': async (projectId, changes) => {
      await repo().savePendingChanges(projectId as string, changes as import('../src/app/core/models').PendingChange[]);
      return { ok: true };
    },
    'repo:listProjectAgents': (projectId) => repo().listProjectAgents(projectId as string),
    'repo:saveProjectAgents': async (projectId, agents) => {
      await repo().saveProjectAgents(
        projectId as string,
        agents as import('../src/app/core/models').ProjectAgent[],
      );
      return { ok: true };
    },
    'repo:getAgentUsageLedger': (projectId) => repo().getAgentUsageLedger(projectId as string),
    'repo:saveAgentUsageLedger': async (projectId, ledger) => {
      await repo().saveAgentUsageLedger(
        projectId as string,
        ledger as Record<string, import('../src/app/core/models').AgentUsageLedger>,
      );
      return { ok: true };
    },
    'repo:getProjectUiState': (projectId) => repo().getProjectUiState(projectId as string),
    'repo:saveProjectUiState': async (projectId, state) => {
      await repo().saveProjectUiState(
        projectId as string,
        state as import('../src/app/core/project-ui-state').ProjectWorkspaceUiState,
      );
      return { ok: true };
    },
    'repo:listArtifacts': async (scope, ownerId) => enrichArtifacts(scope as 'project' | 'task', ownerId as string),
    'repo:saveArtifact': (artifact) => repo().saveArtifact(artifact as ChatArtifact),
    'config:read': () => repo().readAppConfig(),
    'config:write': (patch) => repo().writeAppConfig(patch as Partial<AppConfigDocument>),
    'project:export': async (projectId) => {
      const project = await repo().getProject(projectId as string);
      if (!project) throw new Error('Project was not found.');
      const result = await dialog.showSaveDialog(mainWindow!, {
        title: 'Export battleplan project',
        defaultPath: `${sanitizeFilename(project.title)}.battleplan`,
        filters: [{ name: 'Battleplan archive', extensions: ['battleplan'] }],
      });
      if (result.canceled || !result.filePath) return { canceled: true };
      const filePath = result.filePath.endsWith('.battleplan') ? result.filePath : `${result.filePath}.battleplan`;
      await exportProject(repo(), project.project_id, filePath);
      return { canceled: false, filePath };
    },
    'project:import': async (overwrite) => {
      const picked = await dialog.showOpenDialog(mainWindow!, {
        title: 'Import battleplan project',
        filters: [{ name: 'Battleplan archive', extensions: ['battleplan'] }],
        properties: ['openFile'],
      });
      if (picked.canceled || !picked.filePaths[0]) return { canceled: true };
      try {
        const project = await importProject(repo(), picked.filePaths[0], Boolean(overwrite));
        return { canceled: false, project };
      } catch (error) {
        if (error instanceof Error && error.message === 'PROJECT_EXISTS') {
          return { canceled: false, exists: true };
        }
        throw error;
      }
    },
    'update:install': async () => installPendingRelease(),
    'update:check': async () => checkForUpdatesFromGitHub(true),
    'shell:openExternal': async (url) => {
      const target = String(url ?? '').trim();
      if (!(await openExternalUrlIfAllowed(target))) {
        throw new Error('Only http(s) and mailto URLs can be opened externally.');
      }
      return { ok: true };
    },
    'agent:testConnection': async (params) =>
      runAgentConnectionInMain(params as import('../src/app/core/agent-connection').AgentConnectionInput),
    'agent:listModels': async (params) =>
      import('../src/app/core/agent-connection').then(({ listAgentModels }) =>
        listAgentModels(params as import('../src/app/core/agent-connection').AgentConnectionInput, fetch),
      ),
    'agent:fetchStatistics': async (params) =>
      fetchAgentStatisticsLive(params as import('./agent-statistics').AgentStatisticsFetchInput),
    'menu:sync-state': async (state) => {
      const patch = state as {
        exportEnabled?: boolean;
        saveEnabled?: boolean;
        closeEnabled?: boolean;
        orchestrationTraceEnabled?: boolean;
      };
      if (typeof patch.exportEnabled === 'boolean') {
        setExportProjectEnabled(patch.exportEnabled);
      }
      if (typeof patch.orchestrationTraceEnabled === 'boolean') {
        setGraphOrchestrationTraceEnabled(patch.orchestrationTraceEnabled);
      }
      if (typeof patch.saveEnabled === 'boolean') {
        setSaveEnabled(patch.saveEnabled);
      }
      if (typeof patch.closeEnabled === 'boolean') {
        setCloseProjectEnabled(patch.closeEnabled);
      }
      return { ok: true };
    },
    'agent-monitor:sync-watches': async (payload) => {
      const data = payload as { watches?: Array<{ agentId: string; taskId: string; projectId: string }> };
      const config = await repo().readAppConfig();
      const apiKey = config.cursor_api_key?.trim();
      if (!apiKey) return { ok: false, reason: 'missing_cursor_api_key' };
      agentStatusMonitor ??= new AgentStatusMonitor(() => mainWindow);
      agentStatusMonitor.syncWatches(data.watches ?? [], apiKey);
      return { ok: true };
    },
    'menu:rebuild': async (payload) => {
      const data = payload as {
        projects?: Array<{ id: string; title: string }>;
        themeId?: string;
      };
      rebuildApplicationMenu(
        () => mainWindow,
        data.projects ?? [],
        data.themeId ?? 'harbor',
      );
      return { ok: true };
    },
  };

  const workspaceNotifyChannels = new Set([
    'repo:saveProject',
    'repo:saveTask',
    'repo:saveTasks',
    'repo:writeTaskGraphsDocument',
    'repo:writeDecisionLedgerDocument',
  ]);

  function workspacePayloadFromChannel(channel: string, args: unknown[]): { projectId: string; areas: string[] } | null {
    if (channel === 'repo:saveProject') {
      const project = args[0] as Project | undefined;
      return project?.project_id ? { projectId: project.project_id, areas: ['project', 'orchestration', 'needs_attention'] } : null;
    }
    if (channel === 'repo:saveTask') {
      const task = args[0] as ProjectTask | undefined;
      return task?.project_id ? { projectId: task.project_id, areas: ['tasks', 'orchestration', 'needs_attention'] } : null;
    }
    if (channel === 'repo:saveTasks') {
      const tasks = args[0] as ProjectTask[] | undefined;
      const projectId = tasks?.[0]?.project_id;
      return projectId ? { projectId, areas: ['tasks', 'orchestration', 'needs_attention'] } : null;
    }
    if (channel === 'repo:writeTaskGraphsDocument' || channel === 'repo:writeDecisionLedgerDocument') {
      const projectId = args[0] as string | undefined;
      return projectId ? { projectId, areas: ['project', 'tasks', 'needs_attention', 'ledger'] } : null;
    }
    return null;
  }

  function notifyWorkspaceChanged(channel: string, args: unknown[]): void {
    if (!workspaceNotifyChannels.has(channel)) return;
    const payload = workspacePayloadFromChannel(channel, args);
    if (!payload || !mainWindow) return;
    mainWindow.webContents.send('battleplan:workspace-changed', payload);
  }

  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, async (_event, ...args) => {
      const result = await handler(...args);
      notifyWorkspaceChanged(channel, args);
      return result;
    });
  }

  function notifyStructuralWorkspace(projectId: string): void {
    if (!mainWindow) return;
    mainWindow.webContents.send('battleplan:workspace-changed', {
      projectId,
      areas: ['project', 'tasks', 'orchestration', 'needs_attention'],
    });
  }

  ipcMain.handle('engine:approveOrchestrationStructuralProposal', async (_event, projectId, selectedOpIndexes) => {
    const pid = projectId as string;
    const result = await runStructuralApproveInMain(repo(), pid, selectedOpIndexes as number[] | undefined);
    notifyStructuralWorkspace(pid);
    return result;
  });

  ipcMain.handle('engine:rejectOrchestrationStructuralProposal', async (_event, projectId) => {
    const pid = projectId as string;
    const result = await runStructuralRejectInMain(repo(), pid);
    notifyStructuralWorkspace(pid);
    return result;
  });

  if (process.env['CI'] === 'true') {
    ipcMain.handle('test:publishWorkspaceChanged', (_event, projectId) => {
      const pid = typeof projectId === 'string' ? projectId : '';
      if (pid) notifyStructuralWorkspace(pid);
    });
  }
}

async function enrichArtifacts(scope: 'project' | 'task', ownerId: string): Promise<ChatArtifact[]> {
  const store = repo();
  const projectId = scope === 'project' ? ownerId : (await store.getTask(ownerId))?.project_id;
  if (!projectId) return store.listArtifacts(scope, ownerId);
  const rawPath = scope === 'project'
    ? path.join(store.root(), projectId, 'project_config.json')
    : path.join(store.root(), projectId, ownerId, 'task_config.json');
  const doc = await readJsonFile<{ artifacts: Array<ChatArtifact & { local_file?: string }> }>(rawPath);
  const artifacts = doc?.artifacts ?? [];
  return artifacts.map((stored) => {
    const { local_file, ...rest } = stored;
    const artifact: ChatArtifact = { ...rest };
    if (local_file) {
      const filePath = store.artifactFilePath(scope, projectId, ownerId, local_file);
      artifact.url = pathToFileURL(filePath).href;
    }
    return artifact;
  }).sort((left, right) => left.updated_at.localeCompare(right.updated_at));
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^\w.\- ]+/g, '_').trim() || 'battleplan-project';
}

const MISSING_GITHUB_PAT_MESSAGE = 'Add a GitHub personal access token under File → GitHub Token (Updates).';

async function readGithubPatFromConfig(): Promise<string | null> {
  const config = await repo().readAppConfig();
  const token = config.github_pat?.trim();
  return token || null;
}

async function requireGithubPat(): Promise<string> {
  const token = await readGithubPatFromConfig();
  if (!token) throw new Error(MISSING_GITHUB_PAT_MESSAGE);
  return token;
}

async function fetchGithubReleases(token: string): Promise<GithubRelease[]> {
  const response = await fetch(`https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases?per_page=100`, {
    headers: githubAuthHeaders(token),
  });
  if (!response.ok) {
    throw new Error(`Could not read GitHub releases (${response.status}).`);
  }
  return await response.json() as GithubRelease[];
}

function sendUpdateInstallProgress(payload: UpdateInstallProgressPayload): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('update:progress', payload);
}

function notifyUpdateAvailable(release: GithubRelease, version: string, asset: GithubReleaseAsset): void {
  pendingRelease = { version, asset };
  mainWindow?.webContents.send('update:available', {
    version,
    releaseNotes: release.body ?? 'A newer Battleplan release is available.',
  });
}

async function checkForUpdatesFromGitHub(notifyWhenCurrent: boolean): Promise<{
  ok: boolean;
  upToDate?: boolean;
  current?: string;
  latest?: string;
  message?: string;
}> {
  if (!app.isPackaged) {
    return { ok: false, message: 'Updates are only available in the packaged desktop app.' };
  }
  try {
    const token = await readGithubPatFromConfig();
    if (!token) {
      if (notifyWhenCurrent) {
        return { ok: false, message: MISSING_GITHUB_PAT_MESSAGE };
      }
      return { ok: true, upToDate: true };
    }
    const current = normalizeVersion(app.getVersion());
    const latestRelease = latestProductionRelease(await fetchGithubReleases(token));
    if (!latestRelease) return { ok: false, message: 'Could not read the latest GitHub release.' };
    const latest = normalizeVersion(latestRelease.tag_name);
    const asset = selectInstallerAsset(latestRelease.assets, process.platform);
    if (!asset) {
      return { ok: false, message: `Release ${latest} has no installer for ${process.platform}.` };
    }
    if (!isNewerVersion(latest, current)) {
      pendingRelease = null;
      if (notifyWhenCurrent) {
        mainWindow?.webContents.send('update:status', { upToDate: true, current, latest });
      }
      return { ok: true, upToDate: true, current, latest };
    }
    pendingRelease = { version: latest, asset };
    notifyUpdateAvailable(latestRelease, latest, asset);
    return { ok: true, upToDate: false, current, latest };
  } catch (error) {
    console.error('Could not check for updates', error);
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Update check failed.',
    };
  }
}

async function installPendingRelease(): Promise<{ ok: boolean; message?: string }> {
  if (!pendingRelease) return { ok: false, message: 'No update is ready to install.' };
  try {
    const token = await requireGithubPat();
    const destination = path.join(app.getPath('temp'), pendingRelease.asset.name);
    sendUpdateInstallProgress({
      phase: 'preparing',
      message: `Preparing to download Battleplan ${pendingRelease.version}…`,
    });
    await downloadReleaseAsset({
      assetApiUrl: pendingRelease.asset.url,
      token,
      destinationPath: destination,
      onProgress: ({ receivedBytes, totalBytes }) => {
        sendUpdateInstallProgress({
          phase: 'downloading',
          message: downloadProgressMessage(receivedBytes, totalBytes),
          percent: downloadProgressPercent(receivedBytes, totalBytes),
          receivedBytes,
          totalBytes,
        });
      },
    });
    sendUpdateInstallProgress({
      phase: 'saving',
      message: 'Installer saved. Starting setup…',
    });
    sendUpdateInstallProgress({
      phase: 'launching',
      message: process.platform === 'darwin'
        ? 'Opening the installer. Follow the macOS prompts to replace Battleplan.'
        : 'Running the installer. Windows or Linux may prompt for permission.',
    });
    await installDownloadedRelease(destination, process.platform);
    if (process.platform === 'win32' || process.platform === 'linux') {
      sendUpdateInstallProgress({
        phase: 'quitting',
        message: 'Closing Battleplan so the new version can install…',
      });
      setTimeout(() => app.quit(), 400);
    } else {
      sendUpdateInstallProgress({
        phase: 'quitting',
        message: 'Complete the installer, then reopen Battleplan from Applications.',
      });
    }
    return { ok: true };
  } catch (error) {
    console.error('Could not install update', error);
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Update install failed.',
    };
  }
}

async function checkForUpdatesOnStartup(): Promise<void> {
  try {
    await checkForUpdatesFromGitHub(false);
  } catch (error) {
    console.warn('Startup update check skipped', error);
  }
}

app.whenReady().then(async () => {
  registerRepositoryHandlers();
  await repo().ensureLocalWorkspaceLayout();
  buildApplicationMenu(() => mainWindow);
  await createWindow();
  scheduleDeferredStartupWork(() => checkForUpdatesOnStartup());

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});

app.on('window-all-closed', () => {
  agentStatusMonitor?.dispose();
  agentStatusMonitor = null;
  if (process.platform !== 'darwin') app.quit();
});
