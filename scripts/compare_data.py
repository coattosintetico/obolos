#!/usr/bin/env python3
"""Check that a bulk edit of the expense files didn't change or lose any expense.

Compares every file in BACKUP_DIR with the same file in EXPENSES_DIR: same number of rows, and the same
description, amount, date and category on every row (the `kind` column may differ).

Usage: python3 scripts/compare_data.py BACKUP_DIR [EXPENSES_DIR]
Standard library only.
"""

import csv
import sys
from pathlib import Path

DEFAULT_DIR = Path("/home/kaneda/Documents/obsidianRemoteVault/expenses")
KEY_COLUMNS = 4  # description, amount, date, category


def rows(path: Path) -> list[list[str]]:
    with path.open(encoding="utf-8", newline="") as f:
        return [r[:KEY_COLUMNS] for r in csv.reader(f) if r][1:]


def main() -> int:
    backup = Path(sys.argv[1])
    current = Path(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_DIR
    differences = 0
    files = sorted(backup.glob("*.csv.md"))
    for old_path in files:
        new_path = current / old_path.name
        if not new_path.exists():
            print(f"{old_path.name}: missing in {current}")
            differences += 1
            continue
        old, new = rows(old_path), rows(new_path)
        if len(old) != len(new):
            print(f"{old_path.name}: {len(old)} rows before, {len(new)} now")
            differences += 1
        for n, (a, b) in enumerate(zip(old, new), start=2):
            if a != b:
                print(f"{old_path.name} line {n}: {','.join(a)!r} -> {','.join(b)!r}")
                differences += 1
    print(f"{len(files)} files compared, {differences} difference(s)", file=sys.stderr)
    return 1 if differences else 0


if __name__ == "__main__":
    sys.exit(main())
