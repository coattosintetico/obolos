```dataviewjs
const DIR = "expenses";
const CONFIG_PATH = `${DIR}/config.md`;
const DEFAULTS = { total_budget: 2000 };
const KINDS = ["", "fixed", "extra"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// Survives Dataview re-running the block (e.g. after saving the config), so the viewed month isn't lost.
const state = (window.__obolos ??= { y: null, m: null, day: null, settings: false, panel: null });

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const eur = (n, d = 0) =>
  `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d })} €`;
const sum = (rows) => rows.reduce((s, r) => s + r.amount, 0);
const ymKey = (y, m) => `${y}-${String(m).padStart(2, "0")}`;
const pct = (v, max) => (max > 0 ? Math.min(100, (v / max) * 100) : 0);

// ---------- data ----------
const problems = [];
const data = new Map();
const fileRe = new RegExp(`^${DIR}/\\d{4}-\\d{2}\\.csv\\.md$`);
for (const file of app.vault.getFiles().filter((f) => fileRe.test(f.path))) {
  const ym = file.name.slice(0, 7);
  const rows = [];
  (await app.vault.cachedRead(file))
    .split(/\r?\n/)
    .slice(1)
    .forEach((line, i) => {
      if (!line.trim()) return;
      const f = line.split(",").map((s) => s.trim());
      const [description, amount, day, category, kind = ""] = f;
      const ok =
        f.length >= 4 && f.length <= 5 && description && amount !== "" && Number.isFinite(+amount) &&
        Number.isInteger(+day) && +day >= 1 && +day <= 31 && category && KINDS.includes(kind);
      if (ok) rows.push({ description, amount: +amount, day: +day, category, kind });
      else problems.push(`${ym} line ${i + 2}: ${line}`);
    });
  data.set(ym, rows);
}

// Budget values from `o`, falling back to `base` for anything missing or not a number
const pick = (o, base) =>
  Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, o?.[k] != null && Number.isFinite(+o[k]) ? +o[k] : base[k]]));

function readConfig() {
  const file = app.vault.getAbstractFileByPath(CONFIG_PATH);
  const fm = (file && app.metadataCache.getFileCache(file)?.frontmatter) || {};
  return { defaults: pick(fm, DEFAULTS), months: { ...(fm.months ?? {}) } };
}
let config = readConfig();
// Per-month overrides (`months: {"2026-10": {...}}` in config.md) win over the defaults
const budgetFor = (ym) => pick(config.months[ym], config.defaults);

// `ym` null saves the defaults; `values` null removes that month's override
async function saveConfig(values, ym) {
  let file = app.vault.getAbstractFileByPath(CONFIG_PATH);
  if (!file) file = await app.vault.create(CONFIG_PATH, "---\n---\nBudget settings used by [[obolos]].\n");
  await app.fileManager.processFrontMatter(file, (fm) => {
    if (!ym) return Object.assign(fm, values);
    fm.months = { ...(fm.months ?? {}) };
    if (values) fm.months[ym] = values;
    else delete fm.months[ym];
    if (!Object.keys(fm.months).length) delete fm.months;
  });
  if (!ym) config.defaults = values;
  else if (values) config.months[ym] = values;
  else delete config.months[ym];
}

// ---------- numbers ----------
function stats(y, m) {
  const rows = data.get(ymKey(y, m)) ?? [];
  const days = new Date(y, m, 0).getDate();
  const now = new Date();
  const isCurrent = y === now.getFullYear() && m === now.getMonth() + 1;
  const isPast = y < now.getFullYear() || (y === now.getFullYear() && m < now.getMonth() + 1);
  const elapsed = isCurrent ? now.getDate() : isPast ? days : 0;

  const budget = budgetFor(ymKey(y, m));
  const daily = rows.filter((r) => !r.kind);
  const fixed = rows.filter((r) => r.kind === "fixed");
  const extra = rows.filter((r) => r.kind === "extra");
  const fixedSpent = sum(fixed);
  const extraSpent = sum(extra);
  // Whatever isn't spent on fixed or extra is what's left for day-to-day
  const allowance = budget.total_budget - fixedSpent - extraSpent;
  const rate = Math.max(0, allowance) / days;

  const perDay = Array(days + 1).fill(0);
  daily.forEach((r) => (perDay[Math.min(r.day, days)] += r.amount));
  const cum = [0];
  for (let d = 1; d <= days; d++) cum[d] = cum[d - 1] + perDay[d];
  const end = Math.min(days, Math.max(elapsed, ...daily.map((r) => r.day)));

  const spent = sum(daily);
  const balance = rate * elapsed - spent;
  const remainingDays = days - elapsed;
  const projection = isCurrent && elapsed > 0 ? (cum[elapsed] / elapsed) * days : null;

  const weeks = [];
  for (let d = 1, start = 1; d <= days; d++) {
    if (new Date(y, m - 1, d).getDay() === 0 || d === days) {
      const s = perDay.slice(start, d + 1).reduce((a, b) => a + b, 0);
      weeks.push({ start, end: d, spent: s, allowed: rate * (d - start + 1) });
      start = d + 1;
    }
  }

  const byCat = daily.reduce((acc, r) => ((acc[r.category] = (acc[r.category] ?? 0) + r.amount), acc), {});
  const categories = Object.entries(byCat)
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount);

  return {
    y, m, rows, days, isCurrent, isPast, elapsed, allowance, rate, daily, fixed, extra, perDay, cum, end,
    spent, balance, remainingDays, projection, weeks, categories, total: sum(rows),
    budget, fixedSpent, extraSpent,
  };
}

// ---------- rendering ----------
const el = document.createElement("div");
el.className = "obolos";
dv.container.appendChild(el);

const bar = (value, max) => `<div class="track"><div class="fill${value > max ? " over" : ""}" style="width:${pct(value, max)}%"></div></div>`;

function itemList(rows, withKind = false) {
  if (!rows.length) return `<div class="muted small">Nothing here.</div>`;
  return `<ul class="items">${rows
    .map(
      (r) =>
        `<li${withKind && r.kind ? ` class="${r.kind}"` : ""}><span>${esc(r.description)} <span class="muted small">· ${esc(r.category)}${withKind ? "" : ` · day ${r.day}`}</span>${
          withKind && r.kind ? `<span class="tag ${r.kind}">${r.kind}</span>` : ""
        }</span><span class="num">${eur(r.amount, 2)}</span></li>`,
    )
    .join("")}</ul>`;
}

function chart(s) {
  const W = Math.max(300, Math.min(el.clientWidth || 360, 720));
  const H = 230;
  const P = { l: 46, r: 10, t: 10, b: 24 };
  const maxY = Math.max(s.allowance, s.spent, s.projection ?? 0, 1) * 1.08;
  const x = (d) => P.l + (d / s.days) * (W - P.l - P.r);
  const y = (v) => H - P.b - (v / maxY) * (H - P.t - P.b);
  const step = [25, 50, 100, 200, 250, 500, 1000].find((st) => maxY / st <= 5) ?? 2000;

  let g = "";
  for (let v = 0; v <= maxY; v += step)
    g += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${P.l - 6}" y="${y(v) + 4}" text-anchor="end">${eur(v)}</text>`;
  // Dotted line between Sunday and Monday marks the start of each week
  const mondays = Array.from({ length: s.days }, (_, i) => i + 1).filter(
    (d) => d > 1 && new Date(s.y, s.m - 1, d).getDay() === 1,
  );
  for (const d of mondays) g += `<line x1="${x(d - 0.5)}" x2="${x(d - 0.5)}" y1="${P.t}" y2="${H - P.b}" class="week"/>`;
  for (const d of [1, ...mondays.filter((d) => s.days - d >= 3), s.days])
    g += `<text x="${x(d)}" y="${H - 6}" text-anchor="middle">${d}</text>`;

  g += `<line x1="${x(0)}" y1="${y(0)}" x2="${x(s.days)}" y2="${y(s.allowance)}" class="allow"/>`;
  if (s.isCurrent) g += `<line x1="${x(s.elapsed)}" x2="${x(s.elapsed)}" y1="${P.t}" y2="${H - P.b}" class="today"/>`;
  if (s.projection != null && s.elapsed < s.days)
    g += `<line x1="${x(s.elapsed)}" y1="${y(s.cum[s.elapsed])}" x2="${x(s.days)}" y2="${y(s.projection)}" class="proj"/>`;

  if (s.end > 0) {
    const w = x(1) - x(0);
    const sel = state.day && state.day <= s.end ? state.day : null;
    if (sel) g += `<rect x="${x(sel) - w / 2}" y="${P.t}" width="${w}" height="${H - P.t - P.b}" class="selband"/>`;
    const pts = [[0, 0], ...Array.from({ length: s.end }, (_, i) => [i + 1, s.cum[i + 1]])];
    const line = pts.map(([d, v], i) => `${i ? "L" : "M"}${x(d).toFixed(1)},${y(v).toFixed(1)}`).join("");
    g += `<path d="${line}L${x(s.end)},${y(0)}Z" class="area"/><path d="${line}" class="actual"/>`;
    for (let d = 1; d <= s.end; d++)
      if (s.perDay[d] > 0 || d === state.day)
        g += `<circle cx="${x(d)}" cy="${y(s.cum[d])}" r="${d === sel ? 6.5 : 3.5}" class="dot${d === sel ? " sel" : ""}"/>`;
    if (sel) {
      const lx = Math.min(Math.max(x(sel), P.l + 28), W - P.r - 28);
      g += `<text x="${lx}" y="${Math.max(y(s.cum[sel]) - 12, P.t + 10)}" text-anchor="middle" class="sellabel">${eur(s.perDay[sel], 2)}</text>`;
    }
    for (let d = 1; d <= s.end; d++)
      g += `<rect x="${x(d) - w / 2}" y="0" width="${w}" height="${H}" class="hit" data-day="${d}"/>`;
  }
  const legend = `<div class="legend small muted"><span><i class="k-actual"></i>spent</span><span><i class="k-allow"></i>allowance</span>${
    s.projection != null ? `<span><i class="k-proj"></i>at this pace</span>` : ""
  }</div>`;
  return `${legend}<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Cumulative day-to-day spending">${g}</svg>`;
}

function dayDetail(s) {
  if (!s.end) return "";
  const d = state.day && state.day <= s.end ? state.day : null;
  const nav = (action, label, arrow, disabled) =>
    `<button data-action="${action}" aria-label="${label}"${disabled ? " disabled" : ""}>${arrow}</button>`;
  const prev = nav("dayprev", "Previous day", "◂", d === 1);
  const next = nav("daynext", "Next day", "▸", d === s.end);
  if (!d) return `<div class="daynav">${prev}<span class="muted small">Tap the chart or browse the days</span>${next}</div>`;
  const rows = s.rows.filter((r) => r.day === d);
  const weekday = new Date(s.y, s.m - 1, d).toLocaleDateString("es-ES", { weekday: "long" });
  return `<div class="daydetail"><div class="daynav">${prev}<div class="dayname"><b>${weekday[0].toUpperCase() + weekday.slice(1)} ${d}</b><span class="num">Σ ${eur(s.perDay[d], 2)}</span></div>${next}</div>${itemList(rows, true)}</div>`;
}

// Daily (against its allowance) / fixed / extra; the fixed and extra tiles toggle a list of that kind
function kindTiles(s) {
  const parts = [
    { k: "daily", v: s.spent, of: s.allowance },
    { k: "fixed", v: s.fixedSpent },
    { k: "extra", v: s.extraSpent },
  ];
  const tile = (p) => {
    if (p.k === "daily") return `<div class="tile"><div class="v${p.v > p.of ? " over" : ""}"><i class="sw daily"></i>${eur(p.v)}</div><div class="k">of ${eur(p.of)} daily</div></div>`;
    const open = state.panel === p.k;
    return `<button class="tile toggle ${p.k}${open ? " on" : ""}" data-action="panel" data-kind="${p.k}" aria-expanded="${open}">
      <div class="v"><i class="sw ${p.k}"></i>${eur(p.v)}</div><div class="k">${p.k} ${open ? "▴" : "▾"}</div></button>`;
  };
  const rows = state.panel === "fixed" ? s.fixed : state.panel === "extra" ? s.extra : null;
  const panel = rows
    ? `<div class="kind-panel ${state.panel}"><h4>${state.panel === "fixed" ? "Fixed" : "Extras"} this month</h4>${itemList([...rows].sort((a, b) => a.day - b.day))}</div>`
    : "";
  return { parts, html: `<div class="tiles">${parts.map(tile).join("")}</div>${panel}` };
}

// Closed month: how the whole month landed against the total budget, split by kind
function closedHero(s) {
  const total = s.budget.total_budget;
  const diff = total - s.total;
  const { parts, html } = kindTiles(s);
  const max = Math.max(s.total, total);
  return `<div class="card hero ${diff >= 0 ? "good" : "bad"}">
    <div class="big">${diff >= 0 ? "+" : ""}${eur(diff)}</div>
    <div class="label">${diff >= 0 ? "under" : "over"} the ${eur(total)} budget</div>
    <div class="sub">${eur(s.total)} spent in total</div>
    <div class="stack">${parts.map((p) => `<div class="seg ${p.k}" style="width:${(p.v / max) * 100}%"></div>`).join("")}
      <div class="budgetmark" style="left:${(total / max) * 100}%"></div></div>
    ${html}
  </div>`;
}

function hero(s) {
  if (!s.isCurrent && !s.isPast) return `<div class="card hero"><div class="muted">This month hasn't started yet.</div></div>`;
  if (s.isPast) return closedHero(s);
  const good = s.balance >= 0;
  const label = good ? "under daily budget" : "over daily budget";
  const left = s.allowance - s.spent;
  const monthLeft = s.budget.total_budget - s.total; // same as `left`: fixed and extra are already out of the allowance
  const total = `${monthLeft >= 0 ? `${eur(monthLeft, 2)} left of` : `${eur(-monthLeft, 2)} over`} the ${eur(s.budget.total_budget)} budget`;
  const perDay =
    left <= 0
      ? `<b>No day-to-day budget left</b>`
      : s.remainingDays > 0
        ? `<b>${eur(left / s.remainingDays, 2)}</b>/day left for the remaining ${s.remainingDays} days`
        : "Last day of the month!";
  const formula = `${eur(s.allowance)} daily = ${eur(s.budget.total_budget)} total − ${eur(s.fixedSpent)} fixed − ${eur(s.extraSpent)} extra`;
  return `<div class="card hero ${good ? "good" : "bad"}">
    <div class="big">${good ? "+" : ""}${eur(s.balance)}</div>
    <div class="label">${label}</div>
    <div class="sub">${perDay}</div>
    <div class="muted small formula">${formula}${ymKey(s.y, s.m) in config.months ? " · custom budget this month" : ""}<br>${total}</div>
    ${kindTiles(s).html}
  </div>`;
}

function weeks(s, m) {
  // One scale for all weeks: track length = that week's allowance, overspend sticks out to the right
  const max = Math.max(...s.weeks.map((w) => Math.max(w.spent, w.allowed)));
  const w100 = (v) => `${(v / max) * 100}%`;
  return `<div class="card"><h4>By week</h4>${s.weeks
    .map((w) => {
      const cls = s.isCurrent && w.start <= s.elapsed && s.elapsed <= w.end ? "cur" : s.isCurrent && w.start > s.elapsed ? "future" : "";
      return `<div class="row ${cls}"><span>${w.start}–${w.end} ${MONTHS[m - 1].slice(0, 3)}</span><span class="num">${eur(w.spent)} / ${eur(w.allowed)}</span><div class="wbar"><div class="track" style="width:${w100(w.allowed)}"><div class="fill" style="width:${pct(w.spent, w.allowed)}%"></div></div>${
        w.spent > w.allowed ? `<div class="overflow" style="width:${w100(w.spent - w.allowed)}"></div>` : ""
      }</div></div>`;
    })
    .join("")}</div>`;
}

function categories(s) {
  if (!s.categories.length) return "";
  const max = s.categories[0].amount;
  return `<div class="card"><h4>Day-to-day by category</h4>${s.categories
    .map((c) => `<div class="row"><span>${esc(c.name)}</span><span class="num">${eur(c.amount)}</span>${bar(c.amount, max)}</div>`)
    .join("")}</div>`;
}

// Two fields per value: the default for every month, and this month's own (empty = use the default)
function settings() {
  if (!state.settings) return "";
  const own = config.months[ymKey(state.y, state.m)] ?? {};
  const input = (name, value, placeholder = "") =>
    `<input type="number" inputmode="decimal" step="10" name="${name}" value="${value ?? ""}" placeholder="${placeholder}">`;
  return `<div class="card settings">
    <h4>Total budget</h4>
    <label>Every month${input("default.total_budget", config.defaults.total_budget)}</label>
    <label>${MONTHS[state.m - 1]} ${state.y}${input("month.total_budget", own.total_budget, config.defaults.total_budget)}</label>
    <div class="muted small">Leave ${MONTHS[state.m - 1]} empty to use the default.</div>
    <div class="muted small">Day-to-day this month: <b data-derived></b></div>
    <div class="buttons"><button data-action="cancel">Cancel</button><button class="mod-cta" data-action="save">Save</button></div>
  </div>`;
}

// { defaults, month } from the form; month is null when all its fields are empty; NaN marks an invalid value
function readSettingsForm() {
  const val = (name) => el.querySelector(`input[name="${name}"]`).value.trim();
  const num = (v) => (v === "" || +v < 0 ? NaN : +v);
  const defaults = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, num(val(`default.${k}`))]));
  const month = Object.fromEntries(Object.keys(DEFAULTS).filter((k) => val(`month.${k}`) !== "").map((k) => [k, num(val(`month.${k}`))]));
  return { defaults, month: Object.keys(month).length ? month : null };
}

function updateDerived() {
  const out = el.querySelector("[data-derived]");
  if (!out) return;
  const f = readSettingsForm();
  const c = { ...f.defaults, ...f.month };
  const allowance = c.total_budget - shown.fixedSpent - shown.extraSpent;
  if (!Number.isFinite(allowance)) return void (out.textContent = "—");
  out.textContent = `${eur(allowance)} (~${eur(allowance / shown.days, 1)}/day)`;
}

let lastDay = 0; // last browsable day of the month on screen
let shown = null; // stats of the month on screen

function render() {
  const now = new Date();
  if (state.y == null) [state.y, state.m] = [now.getFullYear(), now.getMonth() + 1];
  const { y, m } = state;
  const s = stats(y, m);
  lastDay = s.end;
  shown = s;
  const missing = !data.has(ymKey(y, m));
  el.innerHTML = `
    <div class="head">
      <button data-action="prev" aria-label="Previous month">◂</button>
      <div class="title">${MONTHS[m - 1]} ${y}</div>
      <button data-action="next" aria-label="Next month">▸</button>
      ${s.isCurrent ? "" : `<button data-action="today">Today</button>`}
      <button data-action="settings" aria-label="Budget settings">⚙</button>
    </div>
    ${settings()}
    ${missing ? `<div class="card muted">No file <code>${ymKey(y, m)}.csv.md</code> yet.</div>` : ""}
    ${hero(s)}
    <div class="card chart">${chart(s)}${dayDetail(s)}</div>
    ${weeks(s, m)}
    ${categories(s)}
    ${problems.length ? `<div class="card"><details><summary>⚠ ${problems.length} line(s) skipped</summary><ul class="items">${problems.map((p) => `<li class="small">${esc(p)}</li>`).join("")}</ul></details></div>` : ""}
  `;
  updateDerived();
}

el.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-action], [data-day]");
  if (!t) return;
  if (t.dataset.day) {
    state.day = state.day === +t.dataset.day ? null : +t.dataset.day;
    return render();
  }
  const shift = (n) => {
    const d = new Date(state.y, state.m - 1 + n, 1);
    [state.y, state.m, state.day] = [d.getFullYear(), d.getMonth() + 1, null];
  };
  switch (t.dataset.action) {
    case "prev": shift(-1); break;
    case "next": shift(1); break;
    case "today": [state.y, state.day] = [null, null]; break;
    case "dayprev": state.day = state.day ? Math.max(1, state.day - 1) : lastDay; break;
    case "daynext": state.day = state.day ? Math.min(lastDay, state.day + 1) : 1; break;
    case "settings": state.settings = !state.settings; break;
    case "panel": state.panel = state.panel === t.dataset.kind ? null : t.dataset.kind; break;
    case "cancel": state.settings = false; break;
    case "save": {
      const { defaults, month } = readSettingsForm();
      if ([...Object.values(defaults), ...Object.values(month ?? {})].some((v) => !Number.isFinite(v))) return;
      const ym = ymKey(state.y, state.m);
      state.settings = false;
      if (Object.keys(DEFAULTS).some((k) => defaults[k] !== config.defaults[k])) await saveConfig(defaults, null);
      if (month || ym in config.months) await saveConfig(month, ym);
      break;
    }
  }
  render();
});
el.addEventListener("input", updateDerived);

const style = document.createElement("style");
style.textContent = `
.obolos { max-width: 720px; margin: 0 auto; font-variant-numeric: tabular-nums; }
.obolos .card { background: var(--background-secondary); border-radius: 12px; padding: 12px 14px; margin: 10px 0; }
.obolos .head { display: flex; align-items: center; gap: 6px; }
.obolos .head .title { flex: 1; text-align: center; font-weight: 600; font-size: 1.15em; }
.obolos button { padding: 4px 12px; }
.obolos .hero { text-align: center; }
.obolos .big { font-size: 2.6em; font-weight: 700; line-height: 1.1; }
.obolos .good .big { color: var(--color-green); }
.obolos .bad .big { color: var(--color-red); }
.obolos .label { color: var(--text-muted); }
.obolos .sub { margin: 8px 0 12px; }
.obolos .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; border-top: 1px solid var(--background-modifier-border); padding-top: 10px; }
.obolos .tile .v { font-weight: 600; }
.obolos .tile .v.over { color: var(--color-red); }
.obolos .formula { margin: -4px 0 12px; }
.obolos button.tile { display: block; width: 100%; height: auto; margin: 0; padding: 4px 2px; font: inherit; color: inherit; background: transparent;
  box-shadow: none; border: 1px solid var(--background-modifier-border); border-radius: 8px; cursor: pointer; }
.obolos button.tile.extra { border-color: rgba(var(--color-orange-rgb), 0.5); }
.obolos button.tile.fixed { border-color: var(--text-faint); }
.obolos button.tile.extra.on { background: rgba(var(--color-orange-rgb), 0.15); border-color: var(--color-orange); }
.obolos button.tile.fixed.on { background: var(--background-modifier-border); border-color: var(--text-muted); }
.obolos .kind-panel { text-align: left; margin-top: 12px; padding: 10px 12px; border-radius: 8px; }
.obolos .kind-panel.extra { border-left: 3px solid var(--color-orange); background: rgba(var(--color-orange-rgb), 0.08); }
.obolos .kind-panel.fixed { border-left: 3px solid var(--text-faint); background: var(--background-primary); }
.obolos .stack { position: relative; display: flex; height: 12px; border-radius: 6px; overflow: visible; margin: 0 0 12px; background: var(--background-modifier-border); }
.obolos .seg { height: 100%; }
.obolos .seg:first-child { border-radius: 6px 0 0 6px; }
.obolos .seg:nth-last-child(2) { border-radius: 0 6px 6px 0; }
.obolos .seg.daily, .obolos .sw.daily { background: var(--interactive-accent); }
.obolos .seg.fixed, .obolos .sw.fixed { background: var(--text-faint); }
.obolos .seg.extra, .obolos .sw.extra { background: var(--color-orange); }
.obolos .budgetmark { position: absolute; top: -4px; bottom: -4px; width: 2px; margin-left: -1px; background: var(--text-normal); }
.obolos .sw { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 5px; }
.obolos .tile .k, .obolos h4 { color: var(--text-muted); font-size: 0.8em; }
.obolos h4 { margin: 0 0 4px; text-transform: uppercase; letter-spacing: 0.05em; }
.obolos .row { display: grid; grid-template-columns: 1fr auto; gap: 3px 8px; margin: 8px 0; align-items: baseline; }
.obolos .row .track { grid-column: 1 / -1; }
.obolos .row.cur { font-weight: 600; }
.obolos .row.future { opacity: 0.45; }
.obolos .track { height: 8px; border-radius: 4px; background: var(--background-modifier-border); overflow: hidden; margin-top: 4px; }
.obolos .fill { height: 100%; border-radius: 4px; background: var(--interactive-accent); }
.obolos .fill.over { background: var(--color-red); }
.obolos .wbar { grid-column: 1 / -1; display: flex; gap: 2px; margin-top: 4px; }
.obolos .wbar .track { margin-top: 0; flex: none; }
.obolos .wbar .overflow { flex: none; height: 8px; border-radius: 4px; background: var(--color-red); }
.obolos .muted { color: var(--text-muted); }
.obolos .small { font-size: 0.85em; }
.obolos .num { white-space: nowrap; }
.obolos .tag { font-size: 0.75em; padding: 1px 6px; border-radius: 8px; background: var(--background-modifier-border); margin-left: 6px; white-space: nowrap; }
.obolos ul.items { list-style: none; padding: 0; margin: 6px 0 0; }
.obolos ul.items li.fixed { opacity: 0.5; }
.obolos ul.items li.extra { border-left: 3px solid var(--color-orange); padding-left: 8px; background: rgba(var(--color-orange-rgb), 0.08); }
.obolos .tag.extra { color: var(--color-orange); background: rgba(var(--color-orange-rgb), 0.15); }
.obolos ul.items li { display: flex; justify-content: space-between; gap: 8px; padding: 4px 0; border-bottom: 1px solid var(--background-modifier-border); }
.obolos details summary { cursor: pointer; display: flex; justify-content: space-between; gap: 8px; }
.obolos .chart { padding: 8px; }
.obolos svg { display: block; touch-action: manipulation; }
.obolos svg text { fill: var(--text-muted); font-size: 11px; }
.obolos svg .grid { stroke: var(--background-modifier-border); }
.obolos svg .allow { stroke: var(--text-muted); stroke-width: 1.5; stroke-dasharray: 5 4; }
.obolos svg .today { stroke: var(--color-red); opacity: 0.5; stroke-dasharray: 4 3; }
.obolos svg .week { stroke: var(--text-faint); stroke-dasharray: 1 3; }
.obolos svg .proj { stroke: var(--interactive-accent); stroke-width: 1.5; stroke-dasharray: 3 4; opacity: 0.7; }
.obolos svg .actual { fill: none; stroke: var(--interactive-accent); stroke-width: 2.5; stroke-linejoin: round; }
.obolos svg .area { fill: var(--interactive-accent); opacity: 0.12; }
.obolos svg .dot { fill: var(--interactive-accent); }
.obolos svg .dot.sel { stroke: var(--background-primary); stroke-width: 2; }
.obolos svg .hit { fill: transparent; cursor: pointer; }
.obolos .legend { display: flex; gap: 14px; justify-content: flex-end; padding: 0 6px 4px; }
.obolos .legend i { display: inline-block; width: 16px; margin-right: 5px; vertical-align: middle; border-top: 2.5px solid var(--interactive-accent); }
.obolos .legend i.k-allow { border-top: 1.5px dashed var(--text-muted); }
.obolos .legend i.k-proj { border-top: 1.5px dotted var(--interactive-accent); }
.obolos svg .selband { fill: var(--interactive-accent); opacity: 0.15; }
.obolos svg .sellabel { fill: var(--text-normal); font-size: 12px; font-weight: 700; }
.obolos .daydetail { padding: 4px 6px 0; }
.obolos .daynav { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 6px 0; }
.obolos .daydetail .daynav { padding: 0; }
.obolos .daynav button { padding: 8px 14px; }
.obolos .dayname { flex: 1; display: flex; justify-content: space-between; align-items: baseline; padding: 8px 12px; border-radius: 8px;
  background: color-mix(in srgb, var(--interactive-accent) 18%, transparent); border-left: 3px solid var(--interactive-accent); }
.obolos .settings label { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: 6px 0; }
.obolos .settings input { width: 110px; flex: none; text-align: right; }
.obolos .settings input::placeholder { color: var(--text-faint); }
.obolos .buttons { display: flex; justify-content: flex-end; gap: 8px; margin-top: 10px; }
`;
dv.container.prepend(style);
render();
```
