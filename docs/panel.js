import * as E from './engine.js';
import { drawChart } from './charts.js';
import { readWorkbook } from './xlsx.js';
import { setupChat } from './chatui.js';
import { readPage, onScanRequest } from './page.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const isSite = document.body.classList.contains('site');
let chat = null; // set at the end; null where chat is not available
let ds = null, found = [], q = {}, tables = [], sort = null, flagged = new Set();

/* ---------- getting data in ---------- */

const say = (text) => { $('message').textContent = text ?? ''; $('message').hidden = !text; };

function load(grid, source) {
  try { ds = E.buildDataset(grid, source); } catch (e) { say(e.message); return false; }
  say();
  found = E.findings(ds); sort = null; flagged = new Set();
  q = found.find((f) => f.q)?.q ?? { measure: E.mainMeasure(ds)?.name ?? null, by: (E.groups(ds)[0] ?? E.datesOf(ds)[0])?.name ?? null };
  if (!q.by && !q.kind && q.measure && ds.rowCount > 1) q = { measure: q.measure, kind: 'spread' };
  $('ask').value = '';
  chat?.reset();
  renderAll();
  return true;
}

async function scan() {
  let result;
  try { result = await readPage(); } catch (e) { say(e.message); return; }
  if (!result?.tables.length) { say('No tables found on this page. If the data is in a file, use Open file.'); return; }
  showTables(result.tables.map((t, i) => ({ ...t, title: t.title || `${result.page || 'Table'} (${i + 1})` })));
}

function showTables(list) {
  tables = list;
  $('tables').replaceChildren(...tables.map((t, i) => el('option', { value: i, textContent: `${t.title} (${E.fmt(t.rows.length)} rows)` })));
  const first = tables.findIndex((t) => load(t.rows, t.title));
  if (first >= 0) $('tables').value = first;
  $('tables').hidden = tables.length < 2;
}

async function readFile(file) {
  if (!file) return;
  try {
    const magic = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const packed = (magic[0] === 0x50 && magic[1] === 0x4b) || (magic[0] === 0xd0 && magic[1] === 0xcf);
    if (packed || /\.xls[xm]?$/i.test(file.name)) {
      say('Opening the workbook…');
      const sheets = await readWorkbook(await file.arrayBuffer());
      if (!sheets.length) { say('None of the sheets in this workbook have a table to read.'); return; }
      showTables(sheets.map((t) => ({ ...t, title: sheets.length > 1 ? `${file.name}: ${t.title}` : file.name })));
      reveal();
      return;
    }
    if (/\.pdf$/i.test(file.name)) { say('Sift cannot read PDFs. It opens Excel, CSV, TSV and JSON files.'); return; }
    $('tables').hidden = true;
    if (load(E.parseText(await file.text()), file.name)) reveal();
  } catch (e) { say(e.message); }
}

if ($('scan')) $('scan').onclick = scan;
onScanRequest(scan);
$('open').onclick = () => $('file').click();
$('file').onchange = (e) => { readFile(e.target.files[0]); e.target.value = ''; };
$('tables').onchange = (e) => { const t = tables[e.target.value]; load(t.rows, t.title); };
$('sample').onclick = async () => { $('tables').hidden = true; load(E.parseText(await (await fetch('sample.csv')).text()), 'Sample sales data'); };
function loadText(text) {
  if (!text.trim()) { say('Type or paste some numbers first.'); $('paste').focus(); return; }
  $('tables').hidden = true;
  try { if (load(E.parseLoose(text), 'Your data')) reveal(); } catch (e) { say(e.message); }
}
const reveal = () => { if (isSite) $('work').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
$('analyze').onclick = () => loadText($('paste').value);
document.addEventListener('paste', (e) => {
  const text = e.clipboardData.getData('text');
  if (e.target === $('ask') || !/[\n]/.test(text.trim())) return;
  e.preventDefault(); if (e.target === $('paste')) $('paste').value = text;
  loadText(text);
});
let depth = 0;
const hasFile = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', (e) => { if (hasFile(e)) { depth++; $('drop').hidden = false; } });
addEventListener('dragleave', (e) => { if (hasFile(e) && --depth <= 0) { depth = 0; $('drop').hidden = true; } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); depth = 0; $('drop').hidden = true; readFile(e.dataTransfer.files[0]); });

/* ---------- drawing the panel ---------- */

const ICONS = { up: 'M3 13l5-5 3 3 6-7M12 4h5v5', down: 'M3 5l5 5 3-3 6 7M12 14h5V9', flat: 'M3 10h14M13 6l4 4-4 4', top: 'M4 17V9M10 17V3M16 17v-5', link: 'M4 16L16 4M4 9v.01M9 5v.01M11 15v.01M15 11v.01', odd: 'M4 15h.01M7 14h.01M10 15h.01M13 14h.01M16 4h.01', gap: 'M3 5h14M3 10h4M13 10h4M3 15h14' };
function icon(kind) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('aria-hidden', 'true');
  for (const [k, v] of Object.entries({ d: ICONS[kind], fill: 'none', stroke: 'currentColor', 'stroke-width': kind === 'odd' ? 3 : 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) p.setAttribute(k, v);
  s.append(p); return s;
}

function renderAll() {
  $('start').hidden = !isSite; $('work').hidden = false;
  $('name').textContent = ds.source;
  $('shape').textContent = `${E.fmt(ds.rowCount)} ${ds.rowCount === 1 ? 'row' : 'rows'}, ${ds.columns.length} ${ds.columns.length === 1 ? 'column' : 'columns'}`;
  $('notes').replaceChildren(...ds.notes.map((t) => el('li', { textContent: t })));
  $('findings').replaceChildren(...(found.length ? found : [{ kind: 'flat', text: 'Nothing unusual jumps out.', detail: 'Ask a question below to dig in.' }]).map((f) => {
    const body = el('span', {}, el('b', { textContent: f.text }), el('small', { textContent: f.detail }));
    const box = el(f.q ? 'button' : 'div', { className: f.q ? '' : 'plain' }, icon(f.kind), body);
    if (f.q) box.onclick = () => { q = { ...f.q }; flagged = new Set(f.rows ?? []); renderQuery(); renderRows(); $('chart').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
    f.node = box;
    return el('li', {}, box);
  }));
  const ideas = E.suggestions(ds);
  $('ask').placeholder = ideas[0] ?? 'how many rows';
  $('chips').replaceChildren(...ideas.map((t) => el('button', { type: 'button', textContent: t, onclick: () => { $('ask').value = t; runAsk(); } })));

  const opt = (value, textContent) => el('option', { value, textContent });
  $('agg').replaceChildren(...Object.entries(E.AGG).filter(([k]) => k !== 'count').map(([k, a]) => opt(k, a.label)), opt('spread', 'Spread'));
  $('measure').replaceChildren(...E.numbers(ds).map((c) => opt(c.name, c.name)), opt('', 'Number of rows'));
  $('by').replaceChildren(opt('', 'Everything'), ...[...E.datesOf(ds), ...E.groups(ds)].map((c) => opt(c.name, c.name)));
  $('filter').replaceChildren(opt('', 'All rows'), ...E.groups(ds).filter((c) => c.distinct <= 60).map((c) =>
    el('optgroup', { label: c.name }, ...[...new Set(c.values)].filter((v) => v !== null).sort().map((v) => opt(JSON.stringify([c.name, v]), v)))));

  $('columns').replaceChildren(...ds.columns.map((c) => {
    const kind = { number: 'Number', date: 'Date', category: 'Category', label: 'Name', text: 'Text', id: 'Identifier', empty: 'Empty' }[c.type];
    let info = `${E.fmt(c.distinct)} different ${c.distinct === 1 ? 'value' : 'values'}`;
    if (c.type === 'number') { const s = E.stats(c); info = `Average ${E.fmt(s.mean, c)}, from ${E.fmt(s.min, c)} to ${E.fmt(s.max, c)}`; }
    if (c.type === 'date') { const s = E.stats(c), b = c.yearly ? 'year' : 'day'; info = `${E.fmtDate(s.min, b)} to ${E.fmtDate(s.max, b)}`; }
    if (c.missing) info += `. ${E.fmt(c.missing)} blank`;
    return el('div', { className: 'column' }, el('b', { textContent: c.name }), el('span', { textContent: kind }), el('span', { textContent: info }));
  }));
  renderQuery(); renderRows(); if (!isSite) scrollTo(0, 0);
}

function renderQuery() {
  const m = q.measure ? E.col(ds, q.measure) : null;
  $('measure').value = q.measure ?? '';
  $('agg').value = q.kind === 'spread' ? 'spread' : m ? q.agg ?? E.defaultAgg(m) : 'sum';
  $('agg').disabled = !m;
  $('by').value = q.by ?? '';
  $('by').disabled = q.kind === 'spread';
  const f = q.filter ? JSON.stringify([q.filter.col, q.filter.value]) : '';
  if (f && ![...$('filter').options].some((o) => o.value === f)) $('filter').append(el('option', { value: f, textContent: q.filter.value }));
  $('filter').value = f;
  for (const x of found) x.node?.setAttribute?.('aria-pressed', x.q && JSON.stringify(x.q) === JSON.stringify(q));
  const r = E.runQuery(ds, q);
  drawChart($('chart'), $('tip'), r, E.headline(r), ds);
}

function fromControls() {
  const agg = $('agg').value, measure = $('measure').value || null, f = $('filter').value;
  const filter = f ? (([c, value]) => ({ col: c, value }))(JSON.parse(f)) : null;
  q = measure && agg === 'spread' ? { measure, kind: 'spread', filter } : { measure, agg: measure ? agg : undefined, by: $('by').value || null, filter, order: q.order, limit: q.limit };
  flagged = new Set(); renderQuery(); renderRows();
}
$('measure').onchange = () => {
  const c = E.col(ds, $('measure').value);
  if (c && $('agg').value !== 'spread') $('agg').value = E.defaultAgg(c);
  fromControls();
};
for (const id of ['agg', 'by', 'filter']) $(id).onchange = fromControls;

function runAsk() {
  const text = $('ask').value.trim();
  if (!text) return;
  const next = E.ask(ds, text);
  if (!next) { $('chart').replaceChildren(el('h3', { textContent: 'I could not match that to your columns.' }), el('p', { className: 'answer', textContent: `Use a column name in the question, such as: ${E.suggestions(ds)[0] ?? ds.columns[0].name}.` }),
    ...(chat ? [el('button', { type: 'button', textContent: 'Ask Claude instead', onclick: () => chat.offer(text) })] : [])); return; }
  q = next; flagged = new Set(); renderQuery(); renderRows();
}
$('askform').onsubmit = (e) => { e.preventDefault(); runAsk(); };

function visibleRows() {
  let idx = E.filterRows(ds, q.filter);
  if (sort) {
    const c = E.col(ds, sort.name), s = sort.desc ? -1 : 1;
    idx.sort((a, b) => { const x = c.values[a], y = c.values[b]; return x === null ? (y === null ? 0 : 1) : y === null ? -1 : s * (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })); });
  } else if (flagged.size) idx = [...idx.filter((i) => flagged.has(i)), ...idx.filter((i) => !flagged.has(i))];
  return idx;
}
function renderRows() {
  const idx = visibleRows(), show = idx.slice(0, 200);
  $('rowcount').textContent = `${idx.length > show.length ? `First ${show.length} of ` : ''}${E.fmt(idx.length)} rows${q.filter ? ` where ${q.filter.col} is ${q.filter.value}` : ''}${flagged.size ? '. Unusual values are highlighted first' : ''}.`;
  const head = el('tr', {}, ...ds.columns.map((c) => {
    const on = sort?.name === c.name;
    const th = el('th', { className: c.type === 'number' ? 'num' : '', scope: 'col' }, el('button', { textContent: c.name + (on ? (sort.desc ? ' ↓' : ' ↑') : ''), onclick: () => { sort = { name: c.name, desc: on ? !sort.desc : c.type === 'number' }; renderRows(); } }));
    if (on) th.ariaSort = sort.desc ? 'descending' : 'ascending';
    return th;
  }));
  $('rows').replaceChildren(el('table', {}, el('thead', {}, head), el('tbody', {}, ...show.map((i) => el('tr', { className: flagged.has(i) ? 'odd' : '' }, ...ds.columns.map((c) => el('td', { className: c.type === 'number' ? 'num' : '', textContent: c.raw[i], title: c.raw[i].length > 30 ? c.raw[i] : '' })))))));
}

$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(E.summaryText(ds, found)); $('copy').textContent = 'Copied'; }
  catch { $('copy').textContent = 'Could not copy'; }
  setTimeout(() => { $('copy').textContent = 'Copy summary'; }, 1600);
};
if ($('csv')) $('csv').onclick = () => {
  const url = URL.createObjectURL(new Blob(['\ufeff', E.toCSV(ds, visibleRows())], { type: 'text/csv' }));
  el('a', { href: url, download: `${ds.source.replace(/\.(xls[xm]?|csv|tsv|txt|json)\b/i, '').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'data'}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};

chat = setupChat($, el, () => ({ ds, found }));
if (isSite) $('sample').click();
