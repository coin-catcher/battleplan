#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if rg -n 'ipcRenderer\.sendSync|\.sendSync\(' src electron --glob '!**/*.test.ts' 2>/dev/null; then
  echo "H1: synchronous IPC forbidden" >&2
  exit 1
fi

if rg -n '@electron/remote' src electron 2>/dev/null; then
  echo "H2: @electron/remote forbidden" >&2
  exit 1
fi

if rg -n 'readFileSync|writeFileSync|appendFileSync|readdirSync|statSync|copyFileSync|unlinkSync|mkdirSync|rmSync|execSync|spawnSync' \
  electron --glob '!**/*.test.ts' --glob '!packaged-main-deps.test.ts' 2>/dev/null; then
  echo "H3: synchronous fs/child_process in electron/ forbidden (use fs/promises)" >&2
  exit 1
fi

if ! rg -q "ipcMain\.handle\(channel, \(_event, \.\.\.args\) => handler\(\.\.\.args\)\)" electron/main.ts; then
  echo "H4: ipcMain handlers must delegate to promise-returning handler table" >&2
  exit 1
fi

if rg -n "^\s*require\(['\"]" electron/main.ts electron/preload.ts 2>/dev/null; then
  echo "H5: top-level require() in electron main/preload forbidden" >&2
  exit 1
fi

echo "Electron heuristics H1–H5: OK"