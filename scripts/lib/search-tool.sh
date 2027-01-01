#!/usr/bin/env bash
# Shared ripgrep/grep helper for CI heuristic scripts.

search_ensure_tool() {
  if command -v rg >/dev/null 2>&1; then
    SEARCH_BACKEND=rg
    return 0
  fi
  if command -v grep >/dev/null 2>&1; then
    SEARCH_BACKEND=grep
    return 0
  fi
  echo "ERROR: Heuristic scripts need ripgrep (rg) or grep. Install ripgrep (recommended: apt-get install ripgrep)." >&2
  return 2
}

_search_find_ts() {
  local dir="$1"
  local extra_name_exclude="${2:-}"
  if [ ! -d "$dir" ]; then
    return 1
  fi
  if [ -n "$extra_name_exclude" ]; then
    find "$dir" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.mjs' \) \
      ! -name '*.test.ts' ! -name "$extra_name_exclude" -print0
  else
    find "$dir" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.mjs' \) \
      ! -name '*.test.ts' -print0
  fi
}

# -n scan paths; skip *\.test.ts; print matches; exit 0 if found.
search_paths_skip_test_ts() {
  local pattern="$1"
  shift
  if [ "${SEARCH_BACKEND}" = rg ]; then
    rg -n "$pattern" "$@" --glob '!**/*.test.ts'
    return $?
  fi
  local hits=1
  local dir
  local -a buffer=()
  for dir in "$@"; do
    while IFS= read -r -d '' f; do
      buffer+=("$f")
    done < <(_search_find_ts "$dir")
  done
  if [ "${#buffer[@]}" -eq 0 ]; then
    return 1
  fi
  grep -HnE "$pattern" "${buffer[@]}" 2>/dev/null && hits=0
  return $hits
}

# -n scan paths (all files rg would search); exit 0 if found.
search_paths_all() {
  local pattern="$1"
  shift
  if [ "${SEARCH_BACKEND}" = rg ]; then
    rg -n "$pattern" "$@"
    return $?
  fi
  local hits=1
  local dir
  local -a buffer=()
  for dir in "$@"; do
    [ -d "$dir" ] || continue
    while IFS= read -r -d '' f; do
      buffer+=("$f")
    done < <(find "$dir" -type f -print0)
  done
  if [ "${#buffer[@]}" -eq 0 ]; then
    return 1
  fi
  grep -HnE "$pattern" "${buffer[@]}" 2>/dev/null && hits=0
  return $hits
}

# electron/ only; skip *.test.ts and packaged-main-deps.test.ts
search_electron_main_sync_fs() {
  local pattern="$1"
  if [ "${SEARCH_BACKEND}" = rg ]; then
    rg -n "$pattern" electron --glob '!**/*.test.ts' --glob '!packaged-main-deps.test.ts'
    return $?
  fi
  local -a buffer=()
  while IFS= read -r -d '' f; do
    buffer+=("$f")
  done < <(_search_find_ts electron packaged-main-deps.test.ts)
  if [ "${#buffer[@]}" -eq 0 ]; then
    return 1
  fi
  grep -HnE "$pattern" "${buffer[@]}" 2>/dev/null
}

search_file_quiet() {
  local pattern="$1"
  local file="$2"
  if [ "${SEARCH_BACKEND}" = rg ]; then
    rg -q "$pattern" "$file"
    return $?
  fi
  grep -qE "$pattern" "$file"
}

search_files_line_start() {
  local pattern="$1"
  shift
  if [ "${SEARCH_BACKEND}" = rg ]; then
    rg -n "$pattern" "$@"
    return $?
  fi
  grep -HnE "$pattern" "$@" 2>/dev/null
}

search_single_file() {
  local pattern="$1"
  local file="$2"
  if [ "${SEARCH_BACKEND}" = rg ]; then
    rg -n "$pattern" "$file"
    return $?
  fi
  grep -HnE "$pattern" "$file" 2>/dev/null
}

search_battleplan_json() {
  local pattern="$1"
  if [ "${SEARCH_BACKEND}" = rg ]; then
    rg -n "$pattern" battleplan --glob '**/*.json'
    return $?
  fi
  if [ ! -d battleplan ]; then
    return 1
  fi
  local -a buffer=()
  while IFS= read -r -d '' f; do
    buffer+=("$f")
  done < <(find battleplan -type f -name '*.json' -print0)
  if [ "${#buffer[@]}" -eq 0 ]; then
    return 1
  fi
  grep -HnE "$pattern" "${buffer[@]}" 2>/dev/null
}