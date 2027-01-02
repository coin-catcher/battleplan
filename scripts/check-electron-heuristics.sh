#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
# shellcheck source=scripts/lib/search-tool.sh
source "$ROOT/scripts/lib/search-tool.sh"
search_ensure_tool || exit 2

if search_paths_skip_test_ts 'ipcRenderer\.sendSync|\.sendSync\(' src electron; then
  echo "H1: synchronous IPC forbidden" >&2
  exit 1
fi

if search_paths_all '@electron/remote' src electron; then
  echo "H2: @electron/remote forbidden" >&2
  exit 1
fi

if search_electron_main_sync_fs 'readFileSync|writeFileSync|appendFileSync|readdirSync|statSync|copyFileSync|unlinkSync|mkdirSync|rmSync|execSync|spawnSync'; then
  echo "H3: synchronous fs/child_process in electron/ forbidden (use fs/promises)" >&2
  exit 1
fi

if ! search_file_quiet "ipcMain\.handle\(channel, async \(_event, \.\.\.args\) =>" electron/main.ts \
  && ! search_file_quiet "ipcMain\.handle\(channel, \(_event, \.\.\.args\) => handler\(\.\.\.args\)\)" electron/main.ts; then
  echo "H4: ipcMain handlers must delegate to promise-returning handler table" >&2
  exit 1
fi

if search_files_line_start "^\s*require\(['\"]" electron/main.ts electron/preload.ts; then
  echo "H5: top-level require() in electron main/preload forbidden" >&2
  exit 1
fi

INDEX="$ROOT/dist/frontend/browser/index.html"
if [[ -f "$INDEX" ]] && ! grep -q '<base href="./">' "$INDEX"; then
  echo "H6: dist/frontend/browser/index.html must use <base href=\"./\"> (run npm run build:electron; avoid production ng build overwriting it before Electron tests)" >&2
  exit 1
fi

echo "Electron heuristics H1–H6: OK"