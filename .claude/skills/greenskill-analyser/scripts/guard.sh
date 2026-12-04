#!/usr/bin/env bash
# Safety net for optimisations: snapshot files, run tests, restore them if tests fail.
# Usage:
#   guard.sh snapshot <files...>   save the files before editing
#   guard.sh check -- <test cmd>   run tests; on failure restore the snapshot and exit 1
#   guard.sh restore               restore the snapshot by hand
# shortcut: files created by the fix are not deleted on restore; delete them by hand if any.
set -euo pipefail

dir=${GREENSKILL_GUARD_DIR:-$(git rev-parse --git-dir)/greenskill-guard}
snap=$dir/snapshot.tar

restore() {
  [[ -f $snap ]] || { echo "no snapshot in $dir" >&2; exit 1; }
  tar -xf "$snap"
  echo "restored: $(tar -tf "$snap" | tr '\n' ' ')" >&2
}

case ${1:-} in
  snapshot)
    shift
    [[ $# -gt 0 ]] || { echo "usage: guard.sh snapshot <files...>" >&2; exit 2; }
    mkdir -p "$dir"
    tar -cf "$snap" -- "$@"
    echo "snapshot: $*" >&2
    ;;
  check)
    shift
    [[ ${1:-} == -- ]] && shift
    [[ $# -gt 0 ]] || { echo "usage: guard.sh check -- <test cmd>" >&2; exit 2; }
    if "$@"; then
      echo "tests green: fix kept" >&2
    else
      echo "tests red: fix rolled back" >&2
      restore
      exit 1
    fi
    ;;
  restore) restore ;;
  *) sed -n '2,7p' "$0" >&2; exit 2 ;;
esac
