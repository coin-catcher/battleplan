#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
if [ ! -d battleplan ]; then
  echo "No battleplan/ tree; skip secret lint"
  exit 0
fi
if rg -n '"(github_pat|api_key|admin_api_key|cursor_chat_link)"\s*:\s*"[^"]{8,}"' battleplan --glob '**/*.json' 2>/dev/null; then
  echo "Denylisted secret-like key with value in battleplan/**/*.json" >&2
  exit 1
fi
echo "battleplan secret lint: OK"