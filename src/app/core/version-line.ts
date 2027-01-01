/** D11 A′ — binding MAJOR.MINOR from develop `version_line.json`. */

export interface VersionLineDocument {
  major: number;
  minor: number;
  /** Optional human label */
  label?: string;
}

const SEMVER_LINE = /^(\d+)\.(\d+)(?:\.0)?$/;

export function parseVersionLineDocument(raw: unknown): VersionLineDocument | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const major = Number(record['major']);
  const minor = Number(record['minor']);
  if (!Number.isInteger(major) || !Number.isInteger(minor) || major < 0 || minor < 0) return null;
  const label = typeof record['label'] === 'string' ? record['label'].trim() : undefined;
  return { major, minor, ...(label ? { label } : {}) };
}

export function bindingMajorMinorFromVersionLine(doc: VersionLineDocument): string {
  return `${doc.major}.${doc.minor}`;
}

export function resolveBindingMajorMinor(input: {
  versionLine?: VersionLineDocument | null;
  fallback?: string;
}): string {
  if (input.versionLine) return bindingMajorMinorFromVersionLine(input.versionLine);
  const fallback = input.fallback?.trim();
  if (fallback) {
    const match = /^(\d+)\.(\d+)/.exec(fallback);
    if (match) return `${match[1]}.${match[2]}`;
  }
  return '1.0';
}

export function battleplanVersionLineGitPath(projectId: string): string {
  return `battleplan/projects/${projectId}/version_line.json`;
}