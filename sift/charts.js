import { fmt, fmtDate, niceTicks } from './engine.js';

const NS = 'http://www.w3.org/2000/svg';
const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const s = (tag, attrs = {}, text) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text !== undefined) n.textContent = text; return n; };
let tip;
const live = new Map(); // chart box -> redraw, so several charts can share the panel

function showTip(x, y, value, label) {
  tip.replaceChildren(h('b', { textContent: value }), h('span', { textContent: label }));
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = `${Math.max(6, Math.min(innerWidth - r.width - 6, x + 12))}px`;
  tip.style.top = `${y - r.height - 10 < 6 ? y + 16 : y - r.height - 10}px`;
}
const hideTip = () => { tip.hidden = true; };
function hover(node, value, label) {
  node.addEventListener('pointermove', (e) => showTip(e.clientX, e.clientY, value, label));
  node.addEventListener('pointerleave', hideTip);
  node.addEventListener('focus', () => { const b = node.getBoundingClientRect(); showTip(b.left + b.width / 2, b.top, value, label); });
  node.addEventListener('blur', hideTip);
}

export function drawChart(box, tipNode, r, answer, ds) {
  tip = tipNode; hideTip();
  box.replaceChildren(h('h3', { textContent: r.title }));
  live.delete(box);
  if (r.kind === 'stat') {
    if (r.value !== null) box.append(h('div', { className: 'hero', textContent: fmt(r.value, r.unit, true) }), h('p', { className: 'answer', textContent: `${Math.abs(r.value) >= 10000 ? `Exactly ${fmt(r.value, r.unit)}, from` : 'From'} ${fmt(r.n)} ${r.n === 1 ? 'row' : 'rows'}.` }));
    else box.append(h('p', { className: 'answer', textContent: answer }));
    return;
  }
  box.append(h('p', { className: 'answer', textContent: answer }));
  const count = (r.items ?? r.bins ?? r.points ?? []).length;
  if (!count) return;
  const plot = h('div');
  box.append(plot);
  const draw = { bar, line, spread, scatter }[r.kind];
  const redraw = () => { if (plot.clientWidth) { plot.replaceChildren(); draw(plot, r, ds); } };
  live.set(box, redraw);
  redraw();
  if (r.hidden) box.append(h('p', { className: 'more quiet', textContent: `${fmt(r.hidden)} more not shown.` }));
  const table = asTable(r), wrap = h('div', { className: 'scroll', hidden: true, tabIndex: 0 }, table);
  const btn = h('button', { className: 'toggle', type: 'button', textContent: 'Show as table', onclick: () => {
    wrap.hidden = !wrap.hidden; plot.hidden = !wrap.hidden; btn.textContent = wrap.hidden ? 'Show as table' : 'Show as chart'; if (wrap.hidden) redraw();
  } });
  box.append(wrap, btn);
}
let lastWidth = innerWidth;
addEventListener('resize', () => { if (innerWidth !== lastWidth) { lastWidth = innerWidth; for (const [box, redraw] of live) box.isConnected ? redraw() : live.delete(box); } });

function asTable(r) {
  const [head, rows] = r.kind === 'spread' ? [['Range', 'Rows'], r.bins.map((b) => [`${fmt(b.from, r.unit)} to ${fmt(b.to, r.unit)}`, fmt(b.value)])]
    : r.kind === 'scatter' ? [[r.x.name, r.y.name], r.points.slice(0, 500).map((p) => [fmt(p.x, r.x), fmt(p.y, r.y)])]
    : [['', 'Value'], r.items.map((d) => [d.label, fmt(d.value, r.unit)])];
  const line = (cells, tag) => h('tr', {}, ...cells.map((c, i) => h(tag, { textContent: c, className: i ? 'num' : '' })));
  return h('table', {}, h('thead', {}, line(head, 'th')), h('tbody', {}, ...rows.map((c) => line(c, 'td'))));
}

function bar(box, r) {
  const vals = r.items.map((d) => d.value), lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), span = hi - lo || 1;
  const zero = (-lo / span) * 100;
  const texts = r.items.map((d) => fmt(d.value, r.unit, true));
  const width = Math.max(...texts.map((t) => t.length));
  r.items.forEach((d, i) => {
    const fill = h('div', { className: 'fill' }), w = (Math.abs(d.value) / span) * 100;
    fill.style.left = `${d.value < 0 ? zero - w : zero}%`; fill.style.width = `${w}%`;
    fill.style.borderRadius = d.value < 0 ? '4px 0 0 4px' : '0 4px 4px 0';
    const value = h('span', { className: 'value', textContent: texts[i] });
    value.style.minWidth = `${width}ch`;
    const row = h('div', { className: 'bar', tabIndex: 0 }, h('span', { className: 'label', textContent: d.label }), h('div', { className: 'track' }, fill), value);
    hover(row, fmt(d.value, r.unit), `${d.label}${r.total ? `, ${Math.round((d.value / r.total) * 100)}% of total` : ''}`);
    box.append(row);
  });
}

function frame(box, height, ticks, unit, label) {
  const W = box.clientWidth, texts = ticks.map((t) => fmt(t, unit, true));
  const m = { l: Math.max(...texts.map((t) => t.length)) * 7 + 10, r: 10, t: 10, b: 26 };
  const svg = s('svg', { viewBox: `0 0 ${W} ${height}`, height, role: 'img', 'aria-label': label });
  const lo = ticks[0], hi = ticks.at(-1);
  const y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (height - m.t - m.b);
  ticks.forEach((t, i) => svg.append(s('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), class: i ? 'gridline' : 'axis' }), s('text', { x: m.l - 8, y: y(t) + 4, 'text-anchor': 'end' }, texts[i])));
  box.append(svg);
  return { svg, W, m, y, height };
}

function line(box, r) {
  const d = r.items, vals = d.map((p) => p.value), lo = Math.min(...vals), hi = Math.max(...vals);
  const f = frame(box, 210, niceTicks(lo < 0 || lo > hi * 0.6 && r.agg !== 'sum' && r.agg !== 'count' ? lo : 0, hi, 4), r.unit, r.title);
  const t0 = d[0].key, t1 = d.at(-1).key, x = (t) => (t1 === t0 ? (f.m.l + f.W - f.m.r) / 2 : f.m.l + 6 + ((t - t0) / (t1 - t0)) * (f.W - f.m.l - f.m.r - 12));
  const path = d.map((p, i) => `${i ? 'L' : 'M'}${x(p.key)},${f.y(p.value)}`).join('');
  const base = f.height - f.m.b;
  f.svg.append(s('path', { class: 'area', d: `${path}L${x(t1)},${base}L${x(t0)},${base}Z` }), s('path', { class: 'line', d: path }));
  const marks = d.length < 3 ? d.map((_, i) => i) : [0, Math.floor((d.length - 1) / 2), d.length - 1];
  for (const i of marks) f.svg.append(s('text', { x: x(d[i].key), y: f.height - 6, 'text-anchor': d.length === 1 ? 'middle' : i === 0 ? 'start' : i === d.length - 1 ? 'end' : 'middle' }, r.bucket === 'day' && d.length > 1 ? fmtDate(d[i].key).replace(/, \d{4}$/, '') : d[i].label));
  f.svg.append(s('circle', { class: 'dot', r: 5, cx: x(t1), cy: f.y(vals.at(-1)) }));
  const hair = s('line', { class: 'hair', y1: f.m.t, y2: base, visibility: 'hidden' }), dot = s('circle', { class: 'dot', r: 5, visibility: 'hidden' });
  f.svg.append(hair, dot);
  let at = d.length - 1;
  const pick = (i) => {
    at = i; const px = x(d[i].key), py = f.y(d[i].value), b = f.svg.getBoundingClientRect();
    hair.setAttribute('x1', px); hair.setAttribute('x2', px); dot.setAttribute('cx', px); dot.setAttribute('cy', py);
    hair.setAttribute('visibility', 'visible'); dot.setAttribute('visibility', 'visible');
    showTip(b.left + px, b.top + py, fmt(d[i].value, r.unit), d[i].label);
  };
  const off = () => { hideTip(); hair.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); };
  f.svg.addEventListener('pointermove', (e) => { const px = e.clientX - f.svg.getBoundingClientRect().left; pick(d.reduce((b, p, i) => (Math.abs(x(p.key) - px) < Math.abs(x(d[b].key) - px) ? i : b), 0)); });
  f.svg.addEventListener('pointerleave', off);
  f.svg.setAttribute('tabindex', 0);
  f.svg.addEventListener('focus', () => { if (f.svg.matches(':focus-visible')) pick(at); }); f.svg.addEventListener('blur', off);
  f.svg.addEventListener('keydown', (e) => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); pick(Math.max(0, Math.min(d.length - 1, at + k))); } });
}

function spread(box, r) {
  const f = frame(box, 210, niceTicks(0, Math.max(...r.bins.map((b) => b.value)), 4).filter(Number.isInteger), {}, r.title);
  const lo = r.bins[0].from, hi = r.bins.at(-1).to, x = (v) => f.m.l + ((v - lo) / (hi - lo)) * (f.W - f.m.l - f.m.r), base = f.height - f.m.b;
  for (const b of r.bins) {
    const slot = x(b.to) - x(b.from) - 2, w = Math.max(1, slot), x0 = x(b.from) + 1, top = f.y(b.value), c = Math.min(4, w / 2, base - top);
    const g = s('g', { tabindex: 0 });
    g.append(s('rect', { x: x0, y: f.m.t, width: w, height: base - f.m.t, fill: 'transparent' }));
    if (b.value) g.append(s('path', { class: 'mark', d: `M${x0},${base}V${top + c}Q${x0},${top} ${x0 + c},${top}H${x0 + w - c}Q${x0 + w},${top} ${x0 + w},${top + c}V${base}Z` }));
    hover(g, `${fmt(b.value)} ${b.value === 1 ? 'row' : 'rows'}`, `${fmt(b.from, r.unit)} to ${fmt(b.to, r.unit)}`);
    f.svg.append(g);
  }
  f.svg.append(s('text', { x: f.m.l, y: f.height - 6 }, fmt(lo, r.unit, true)), s('text', { x: f.W - f.m.r, y: f.height - 6, 'text-anchor': 'end' }, fmt(hi, r.unit, true)));
  const mx = x(r.median), right = mx > f.W / 2;
  f.svg.append(s('line', { class: 'ref', x1: mx, x2: mx, y1: f.m.t, y2: base, 'pointer-events': 'none' }), s('text', { x: mx + (right ? -6 : 6), y: 8, 'text-anchor': right ? 'end' : 'start' }, `Median ${fmt(r.median, r.unit, true)}`));
}

function scatter(box, r) {
  const step = Math.ceil(r.points.length / 2000), pts = r.points.filter((_, i) => i % step === 0);
  const range = (k) => pts.reduce(([a, b], p) => [Math.min(a, p[k]), Math.max(b, p[k])], [Infinity, -Infinity]);
  const f = frame(box, 260, niceTicks(...range('y'), 4), r.y, r.title);
  const tx = niceTicks(...range('x'), 4), x = (v) => f.m.l + 6 + ((v - tx[0]) / (tx.at(-1) - tx[0])) * (f.W - f.m.l - f.m.r - 12);
  for (const p of pts) f.svg.append(s('circle', { cx: x(p.x), cy: f.y(p.y), r: 4, class: 'mark', 'fill-opacity': pts.length > 60 ? 0.45 : 0.8 }));
  f.svg.append(s('text', { x: f.m.l, y: f.height - 6 }, fmt(tx[0], r.x, true)), s('text', { x: f.W - f.m.r, y: f.height - 6, 'text-anchor': 'end' }, `${r.x.name}, up to ${fmt(tx.at(-1), r.x, true)}`));
  const dot = s('circle', { class: 'dot', r: 6, visibility: 'hidden' }); f.svg.append(dot);
  f.svg.addEventListener('pointermove', (e) => {
    const b = f.svg.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top, dist = (p) => (x(p.x) - px) ** 2 + (f.y(p.y) - py) ** 2;
    const p = pts.reduce((a, c) => (dist(c) < dist(a) ? c : a));
    dot.setAttribute('cx', x(p.x)); dot.setAttribute('cy', f.y(p.y)); dot.setAttribute('visibility', 'visible');
    showTip(b.left + x(p.x), b.top + f.y(p.y), `${fmt(p.y, r.y)} ${r.y.name}`, `${fmt(p.x, r.x)} ${r.x.name}, row ${p.row + 1}`);
  });
  f.svg.addEventListener('pointerleave', () => { hideTip(); dot.setAttribute('visibility', 'hidden'); });
}
