export type UpdateInstallPhase =
  | 'preparing'
  | 'downloading'
  | 'saving'
  | 'launching'
  | 'quitting';

export interface UpdateInstallProgressPayload {
  phase: UpdateInstallPhase;
  message: string;
  percent?: number;
  receivedBytes?: number;
  totalBytes?: number;
}

export function formatDownloadBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function downloadProgressMessage(receivedBytes: number, totalBytes?: number): string {
  if (totalBytes && totalBytes > 0) {
    const percent = Math.min(100, Math.round((receivedBytes / totalBytes) * 100));
    return `Downloading installer… ${percent}% (${formatDownloadBytes(receivedBytes)} of ${formatDownloadBytes(totalBytes)})`;
  }
  return `Downloading installer… ${formatDownloadBytes(receivedBytes)} received`;
}

export function downloadProgressPercent(receivedBytes: number, totalBytes?: number): number | undefined {
  if (!totalBytes || totalBytes <= 0) return undefined;
  return Math.min(100, Math.round((receivedBytes / totalBytes) * 100));
}