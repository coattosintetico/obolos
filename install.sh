#!/usr/bin/env bash
# Copies obolos.md (the source of truth, in this repo) into the Obsidian vault.
# Refuses to overwrite a vault copy that differs and was modified after the repo copy (i.e. edited inside
# Obsidian), unless FORCE=1.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
src=$here/obolos.md
dest=${EXPENSES_DIR:-/home/kaneda/Documents/obsidianRemoteVault/expenses}/obolos.md

if [[ -f $dest ]] && ! cmp -s "$src" "$dest" && [[ $dest -nt $src ]] && [[ ${FORCE:-0} != 1 ]]; then
  echo "$dest was edited after $src:" >&2
  diff -u "$src" "$dest" >&2 || true
  echo "Bring those changes into the repo copy, or rerun with FORCE=1 to overwrite them." >&2
  exit 1
fi

cp "$src" "$dest"
echo "Installed $dest"
