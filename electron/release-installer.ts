import { createWriteStream } from 'node:fs';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { finished } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { shell } from 'electron';
import { githubAssetDownloadHeaders } from './desktop-release-update';

export async function downloadReleaseAsset(input: {
  assetApiUrl: string;
  token: string;
  destinationPath: string;
  onProgress?: (progress: { receivedBytes: number; totalBytes?: number }) => void;
}): Promise<void> {
  const response = await fetch(input.assetApiUrl, {
    headers: githubAssetDownloadHeaders(input.token),
    redirect: 'follow',
  });
  if (!response.ok) {
    throw new Error(`Installer download failed (${response.status}).`);
  }
  const totalBytesHeader = response.headers.get('content-length');
  const totalBytes = totalBytesHeader ? Number(totalBytesHeader) : undefined;
  const parsedTotal = totalBytes && Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : undefined;

  await fs.mkdir(path.dirname(input.destinationPath), { recursive: true });

  if (!response.body) {
    const buffer = Buffer.from(await response.arrayBuffer());
    input.onProgress?.({ receivedBytes: buffer.length, totalBytes: parsedTotal ?? buffer.length });
    await fs.writeFile(input.destinationPath, buffer);
    return;
  }

  let receivedBytes = 0;
  const nodeReadable = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream);
  nodeReadable.on('data', (chunk: Buffer | string) => {
    receivedBytes += typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.length;
    input.onProgress?.({ receivedBytes, totalBytes: parsedTotal });
  });

  const writer = createWriteStream(input.destinationPath);
  nodeReadable.pipe(writer);
  await finished(writer);
  input.onProgress?.({ receivedBytes, totalBytes: parsedTotal ?? receivedBytes });
}

export async function installDownloadedRelease(filePath: string, platform: NodeJS.Platform): Promise<void> {
  if (platform === 'win32') {
    spawn(filePath, [], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  if (platform === 'darwin') {
    const opened = await shell.openPath(filePath);
    if (opened) throw new Error(opened);
    return;
  }
  if (platform === 'linux') {
    if (filePath.endsWith('.AppImage')) {
      await fs.chmod(filePath, 0o755);
      spawn(filePath, [], { detached: true, stdio: 'ignore' }).unref();
      return;
    }
    if (filePath.endsWith('.deb')) {
      spawn('xdg-open', [filePath], { detached: true, stdio: 'ignore' }).unref();
      return;
    }
  }
  throw new Error('Unsupported installer type for this platform.');
}
