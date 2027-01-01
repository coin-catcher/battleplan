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

echo "Renderer perf heuristics H10–H11 bootstrap: OK"