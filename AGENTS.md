# AGENTS.md

**obolos** (from ὀβολός, the smallest Greek coin) — personal expense dashboard for one user, built inside Obsidian.
A single DataviewJS block (`obolos.md`) reads monthly expense CSVs stored in the user's Obsidian vault and renders an
interactive budget view, used mostly **on the phone** (Obsidian mobile). There is no backend and no build step: the
"deploy" is copying one file into the vault.

(History: this replaced a Python CLI in a now-deleted `expenses` repo. Nothing from it is needed; the only thing it
did that the dashboard doesn't — validating categories — lives in `scripts/check_data.py`.)

The user discusses design choices before building and expects a recommendation, not a survey of options. UI text is
English; expense descriptions and categories are Spanish.

## Where things live

This repo:

| Path | What |
|---|---|
| `obolos.md` | **Source of truth** for the dashboard: logic, SVG chart and CSS, all inline in one `dataviewjs` block. |
| `install.sh` | Copies `obolos.md` into the vault (`make install`). Refuses if the vault copy was edited later; `FORCE=1` overrides. |
| `test/build.js` | Builds a standalone HTML page that runs the dashboard in a browser with stubbed Obsidian/Dataview APIs. |
| `test/screenshot.sh` | Renders that page at phone width (400px) with headless Firefox → `test/out/NAME.png` (git-ignored). |
| `scripts/check_data.py` | Validates every expense file (`make check`). |
| `scripts/compare_data.py` | Proves a bulk data edit didn't change or lose any expense. |
| `ISSUES.md` | Known problems / pending work. |

The vault, `/home/kaneda/Documents/obsidianRemoteVault/expenses/`:

| File | What |
|---|---|
| `YYYY-MM.csv.md` | One file per month of expenses. Data — never copy it into this repo. |
| `config.md` | Budget config in frontmatter, edited by the user and by the dashboard's ⚙ button. Data: lives only in the vault. |
| `obolos.md` | Installed copy of this repo's `obolos.md` (the note the user opens). **Never edit it directly**; edit the repo copy and `make install`. |

Runtime requirements: Obsidian + the **Dataview** plugin (0.5.68 at time of writing) with "Enable JavaScript Queries"
on (`.obsidian/plugins/dataview/data.json` → `enableDataviewJs: true`; already set). No other plugin. Everything is
inline in one `.md` file on purpose: the vault syncs to the phone with an unknown tool that may skip `.js` files.

## Data format

`YYYY-MM.csv.md` is plain CSV despite the extension (so it renders in Obsidian). Header:

```
description,amount,date,category,kind
```

- `date` is the **day of the month** (integer), not a full date.
- `category` is one of: alcoholesto, caprixos, comidout, cucucultura, cuidados, fiestonga, hacendado,
  manutención al empleado, sobrevivir es caro, regalos, transporte, viajes. The list lives in
  `scripts/check_data.py`; the dashboard doesn't validate categories.
- `kind` is the *type* of spending, independent of category:
  - empty → **daily** (day-to-day spending; the trailing comma may be omitted — the user types these on the phone);
  - `fixed` → recurring, known costs: rent (`alquiler`), utilities (luz/gas/agua), internet, cleaning, gym, pool,
    subscriptions (claude, obsidian, hbomax, google one, geforce now), the monthly grocery transfer
    (`dinero del mes para compras`), the writing course;
  - `extra` → lumpy/unexpected: car/moto mechanic, ITV, insurance, buying a vehicle, driving licence, trips (`viajes`),
    furniture/appliances.
  Discretionary purchases (headphones, keyboards…) stay daily on purpose: that's spending the user wants to see.
  The column was added on 2026-10-18 by labelling the whole history with those rules.
- No quoted fields exist; descriptions never contain commas.
- Files must end with a newline (appending a line on the phone otherwise merges it into the last row).
- Data the user still has to fix: see `ISSUES.md` / `make check`.

The data is the user's only record of their spending. When bulk-editing it:

1. Back it up first: `cp -r /home/kaneda/Documents/obsidianRemoteVault/expenses <scratch dir>/expenses-backup`.
2. Edit line by line, keeping the original text of each line (append/replace only what must change). Dry-run first
   and show the user what will change.
3. Verify: `python3 scripts/compare_data.py <backup>` must report 0 differences (it compares description, amount,
   date and category of every row, ignoring `kind`), and `make check` must not report new problems.

Never drop, reorder or "fix" expenses on your own; report suspicious lines to the user instead.

## Budget model (decided with the user — don't change without asking)

```
daily allowance = total_budget − fixed spent − extra spent
```

- `total_budget` comes from `config.md` (default 2000 €). A month can override it:
  ```yaml
  ---
  total_budget: 2000
  months:
    "2026-11":
      total_budget: 2200
  ---
  ```
- There are **no reserves or tops** for fixed/extra (tried and rejected): fixed and extra just reduce what's left for
  daily. Consequence: the allowance moves as fixed/extra expenses are logged.
- Pace (current month): `allowance / days_in_month × today − daily spent`; positive = under pace.
- Per day left: `(allowance − daily spent) / (days_in_month − today)`.
- Projection ("at this pace", only a dotted line on the chart): `daily spent so far / today × days_in_month`.
- Past months count as fully elapsed; future months show "hasn't started yet".

## What the dashboard shows (top to bottom)

- Header: ◂ month ▸, "Today" (when not on the current month), ⚙ budget settings.
- ⚙ panel: two fields, "Every month" (default total) and "<Month> <year>" (that month's own total; empty = use the
  default, shown as placeholder). Save writes both. Live preview of the resulting daily allowance. (A checkbox
  switching one field between default and override was rejected as confusing.)
- **Top card, current month**: big pace number (green/red, labelled "under/over daily budget"), "€/day left for the
  remaining N days" (or "No day-to-day budget left"), the small muted formula line
  `601 € daily = 2000 € total − 567 € fixed − 831 € extra` with "X € left of / over the N € budget" (total −
  everything spent) below it in the same style, then three tiles: daily (X of allowance), fixed, extra.
- **Top card, closed month**: big "total spent" in plain text color, "Budget: N €" below it in the small muted
  formula style, one stacked bar (daily purple / fixed grey / extra orange) with a mark at the budget, and the same
  three tiles. The rest of the page (chart allowance line, by week, ⚙) keeps using that month's budget.
- Fixed and extra tiles are toggle buttons opening a list of that kind for the month (one panel open at a time).
- Chart (hand-written SVG): cumulative **daily** spending from 0 vs the straight allowance line, dotted projection,
  red dashed "today" line, faint dotted lines between Sunday and Monday (x labels at the 1st, each Monday, last day).
  Tap a day (or use ◂ ▸ under the chart) to select it: shaded column, bigger dot, value label, and a highlighted
  header `Viernes 2 · Σ 36,95 €` (Spanish weekday, Σ = that day's daily total) with all of that day's expenses —
  fixed ones faded, extra ones highlighted in orange (they're unexpected).
- By week (Mon–Sun, clipped to the month): all bars share one scale; a bar's track length is that week's allowance
  (partial weeks are shorter); overspend is a separate red segment sticking out to the right on the same scale.
- Daily spending by category (bars only).
- Lines that couldn't be parsed.

### Rejected / removed — don't bring back without asking

- Fixed + extra as a baseline offset under the daily curve (squashes the daily part).
- "↑X% vs usual" category comparisons.
- "X € under/over the budget" headline on closed months (replaced by the total spent).
- Extras fund (yearly accrual) — the user will revisit how to treat extras.
- "At this pace" text in the top card (the chart line stays).
- Per-kind tops / reserved capacity for fixed and extra.
- The Charts plugin (chose plain SVG: simple charts, theme-aware via Obsidian CSS variables, no dependency).

## Implementation notes

- One async `dataviewjs` block. Data is read via `app.vault.getFiles()` + `app.vault.cachedRead()`; config via
  `app.metadataCache.getFileCache(file).frontmatter`; saved via `app.fileManager.processFrontMatter`. If you use any
  other Obsidian/Dataview API, **add a stub for it in `test/build.js`** or the test page will break.
- Parsing is forgiving: bad lines are skipped and listed at the bottom instead of breaking the page.
- UI state lives in `window.__obolos` so it survives Dataview re-running the block (e.g. after the config
  file changes).
- `render()` rebuilds `el.innerHTML` from template strings; clicks are handled by one delegated listener using
  `data-action` / `data-day` / `data-kind` attributes. The `<style>` is attached to `dv.container`, **not** `el`
  (it would be wiped on re-render). Escape user text with `esc()`.
- Colors only through Obsidian CSS variables (`--interactive-accent`, `--text-muted`, `--color-red`, `--color-orange`,
  `--color-orange-rgb`, `--background-secondary`, …) so light/dark themes work automatically.
- Money: `eur(n, decimals)` (es-ES format, real minus sign). Phone width matters: keep labels short, test at 400px.
- Code style: 2-space JS, template-string HTML, short comments only where the reason isn't obvious.

## Workflow for changes

1. Edit `obolos.md`.
2. Render and **look at** the PNGs (light and dark, plus the interactions you touched):
   ```sh
   test/screenshot.sh NAME [HEIGHT] [build.js options]
   # e.g.
   test/screenshot.sh oct 900 --theme dark --today 2026-10-18 --click '[data-day="2"]' --click '[data-action=daynext]'
   test/screenshot.sh sep 400 --month 2026-09
   test/screenshot.sh custom 600 --months '{"2026-10": {"total_budget": 2300}}' --click '[data-action=settings]'
   make preview   # full page, light + dark, real date
   ```
   Options: `--theme`, `--month YYYY-MM`, `--today YYYY-MM-DD` (freezes the date for reproducible numbers),
   `--budget N`, `--months JSON`, `--click SELECTOR` (repeatable, in order). Render errors appear in red at the top
   of the PNG. Cross-check key numbers against the CSVs (awk / a few lines of Python) when changing calculations.
3. `make install` to copy it into the vault. The user then checks it in Obsidian (desktop and phone) — the test
   page approximates Obsidian's styling but isn't Obsidian.

Needs `node`, `firefox` and `python3` (all available on this machine; the scripts use only the standard library).
