#!/usr/bin/env node
// Builds a standalone HTML page that runs obolos.md's dataviewjs block in a normal browser, against the real
// expense CSVs, with stubbed Obsidian (`app`) and Dataview (`dv`) objects and Obsidian-like theme variables.
//
// Usage:
//   node build.js --out page.html [options]
//
// Options:
//   --vault DIR         Obsidian vault root (default: /home/kaneda/Documents/obsidianRemoteVault)
//   --dashboard FILE    dashboard source (default: ../obolos.md, i.e. the repo copy)
//   --theme light|dark  (default: light)
//   --month YYYY-MM     month shown on load (default: the current one, per --today)
//   --today YYYY-MM-DD  pretend today is this date (default: the real date)
//   --budget N          total_budget in the stubbed config.md (default: 2000)
//   --months JSON       per-month overrides in the stubbed config.md, e.g. '{"2026-10": {"total_budget": 2300}}'
//   --click SELECTOR    click this element after rendering; repeatable, applied in order. Examples:
//                       '[data-day="2"]'  '[data-action=daynext]'  '[data-kind=extra]'  '[data-action=settings]'
//
// Render errors are shown in red at the top of the page.
const fs = require("fs");
const path = require("path");

const opts = { vault: "/home/kaneda/Documents/obsidianRemoteVault", dashboard: path.join(__dirname, "../obolos.md"), theme: "light", budget: "2000", click: [] };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) {
  const key = argv[i].replace(/^--/, "");
  if (!(key in opts) && !["out", "month", "today", "months"].includes(key)) throw new Error(`Unknown option ${argv[i]}`);
  if (key === "click") opts.click.push(argv[i + 1]);
  else opts[key] = argv[i + 1];
}
if (!opts.out) throw new Error("--out is required");

const md = fs.readFileSync(opts.dashboard, "utf8");
const code = md.match(/```dataviewjs\n([\s\S]*?)```/)[1];
const expensesDir = path.join(opts.vault, "expenses");
const files = fs
  .readdirSync(expensesDir)
  .filter((n) => /^\d{4}-\d{2}\.csv\.md$/.test(n))
  .map((name) => ({ name, path: `expenses/${name}`, text: fs.readFileSync(path.join(expensesDir, name), "utf8") }));

const frontmatter = { total_budget: Number(opts.budget), ...(opts.months ? { months: JSON.parse(opts.months) } : {}) };
const initialState = opts.month
  ? `window.__obolos = { y: ${+opts.month.slice(0, 4)}, m: ${+opts.month.slice(5, 7)}, day: null, settings: false, panel: null };`
  : "";
// Freeze "now" so screenshots are reproducible; noon avoids timezone edge cases
const fakeToday = opts.today
  ? `{ const Real = Date; const t = new Real(${+opts.today.slice(0, 4)}, ${+opts.today.slice(5, 7) - 1}, ${+opts.today.slice(8, 10)}, 12).getTime();
      window.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; }`
  : "";

// Approximations of Obsidian's default theme variables used by the dashboard
const vars = {
  light: `--background-primary:#fff;--background-secondary:#f4f4f6;--background-modifier-border:#e0e0e4;--text-normal:#222;--text-muted:#6b6b75;--text-faint:#a0a0aa;--interactive-accent:#7b5cd6;--color-green:#2e9d5b;--color-red:#d04545;--color-orange:#d9822b;--color-orange-rgb:217,130,43;`,
  dark: `--background-primary:#1e1e1e;--background-secondary:#262629;--background-modifier-border:#3a3a40;--text-normal:#ddd;--text-muted:#9a9aa5;--text-faint:#666;--interactive-accent:#8f74e6;--color-green:#4cc27e;--color-red:#ec6a6a;--color-orange:#e9973f;--color-orange-rgb:233,151,63;`,
}[opts.theme];

const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>:root{${vars}} body{margin:0;padding:12px;background:var(--background-primary);color:var(--text-normal);font:15px system-ui,sans-serif}
button{background:var(--background-modifier-border);color:var(--text-normal);border:0;border-radius:6px}
input{background:var(--background-primary);color:var(--text-normal);border:1px solid var(--background-modifier-border)}</style>
<div id="root"></div>
<script>
${fakeToday}
const FILES = ${JSON.stringify(files)};
const FM = ${JSON.stringify(frontmatter)};
window.app = {
  vault: {
    getFiles: () => FILES,
    cachedRead: async (f) => f.text,
    getAbstractFileByPath: (p) => (p === "expenses/config.md" ? { path: p } : null),
    create: async (p) => ({ path: p }),
  },
  metadataCache: { getFileCache: () => ({ frontmatter: FM }) },
  fileManager: { processFrontMatter: async (f, fn) => fn(FM) },
};
${initialState}
window.dv = { container: document.getElementById("root") };
const showError = (m) => document.body.insertAdjacentHTML("afterbegin", "<pre style='color:red;white-space:pre-wrap'>" + m + "</pre>");
window.onerror = (m) => showError(m);
(async () => {
${code}
})()
  .then(() => {
    for (const sel of ${JSON.stringify(opts.click)}) {
      const target = document.querySelector(sel);
      if (!target) throw new Error("--click: nothing matches " + sel);
      target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    }
  })
  .catch((e) => showError(e.stack));
</script>`;
fs.writeFileSync(opts.out, html);
