#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
# shellcheck source=scripts/lib/search-tool.sh
source "$ROOT/scripts/lib/search-tool.sh"
search_ensure_tool || exit 2

if search_single_file 'JSON\.parse\(' src/app/app.component.ts; then
  echo "H11: JSON.parse on app shell hot path forbidden" >&2
  exit 1
fi

for file in src/app/core/interaction-tracer.ts src/app/core/perf-bootstrap.ts; do
  if [ ! -f "$file" ]; then
    echo "H10/H14 bootstrap missing: $file" >&2
    exit 1
  fi
done

DIALOG_FILES=(
  src/app/app.component.ts
  src/app/components/needs-attention-drawer/needs-attention-drawer.component.ts
)
DIALOG_PATTERN='await[^\n]{0,240}\n[^\n]{0,240}(unsavedPromptOpen|[A-Za-z]+ModalOpen|[A-Za-z]+Open)\.set\(false\)'
for file in "${DIALOG_FILES[@]}"; do
  if [ "${SEARCH_BACKEND}" = rg ]; then
  if rg -U -n "$DIALOG_PATTERN" "$file"; then
    echo "H17: await network/git/IPC work before closing a dialog in $file" >&2
    exit 1
  fi
  fi
done

echo "Renderer perf heuristics H10–H11 bootstrap: OK; H17 dialog-close: OK"