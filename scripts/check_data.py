#!/usr/bin/env python3
"""Validate every expense file: header, field count, amount, day of month, category, kind and trailing newline.

Usage: python3 scripts/check_data.py [EXPENSES_DIR]
Prints one line per problem and exits with 1 if there is any. Standard library only.
"""

import calendar
import re
import sys
from pathlib import Path

DEFAULT_DIR = Path("/home/kaneda/Documents/obsidianRemoteVault/expenses")
HEADER = "description,amount,date,category,kind"
CATEGORIES = {
    "alcoholesto",
    "caprixos",
    "comidout",
    "cucucultura",
    "cuidados",
    "fiestonga",
    "hacendado",
    "manutención al empleado",
    "sobrevivir es caro",
    "regalos",
    "transporte",
    "viajes",
}
KINDS = {"", "fixed", "extra"}


def check_file(path: Path) -> list[str]:
    problems = []
    text = path.read_text(encoding="utf-8")
    if not text.endswith("\n"):
        problems.append("missing trailing newline")
    lines = text.splitlines()
    if not lines or lines[0] != HEADER:
        problems.append(f"header should be {HEADER!r}")
    year, month = map(int, path.name[:7].split("-"))
    days = calendar.monthrange(year, month)[1]
    for n, line in enumerate(lines[1:], start=2):
        if not line.strip():
            continue
        fields = [f.strip() for f in line.split(",")]
        if not 4 <= len(fields) <= 5:
            problems.append(f"line {n}: expected 4 or 5 fields: {line}")
            continue
        description, amount, day, category, kind = fields + [""] * (5 - len(fields))
        errors = []
        if not description:
            errors.append("empty description")
        try:
            float(amount)
        except ValueError:
            errors.append("amount is not a number")
        if not day.isdigit() or not 1 <= int(day) <= days:
            errors.append(f"day must be 1-{days}")
        if category not in CATEGORIES:
            errors.append(f"unknown category {category!r}")
        if kind not in KINDS:
            errors.append(f"unknown kind {kind!r}")
        if errors:
            problems.append(f"line {n}: {', '.join(errors)}: {line}")
    return problems


def main() -> int:
    directory = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_DIR
    files = sorted(p for p in directory.iterdir() if re.fullmatch(r"\d{4}-\d{2}\.csv\.md", p.name))
    total = 0
    for path in files:
        for problem in check_file(path):
            print(f"{path.name}: {problem}")
            total += 1
    print(f"{len(files)} files checked, {total} problem(s)", file=sys.stderr)
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main())
