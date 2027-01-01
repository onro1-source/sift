// Sift's analysis engine. Pure functions: no DOM, no network.

const MISSING = new Set(['', '-', '–', '—', 'n/a', 'na', 'null', 'nan', '#n/a', 'undefined']);
const clean = (v) => String(v ?? '').replace(/\u00a0|\u202f/g, ' ').replace(/\s+/g, ' ').trim();
const isMissing = (s) => MISSING.has(s.toLowerCase());
const stripNotes = (s) => s.replace(/\s*\[[\w\s]{1,8}\]/g, '').trim();

/* ---------- reading files ---------- */

export function parseDelimited(text) {
  text = text.replace(/^\ufeff/, '');
  const head = text.slice(0, 20000).replace(/"(?:[^"]|"")*"/g, '').split(/\r?\n/).filter(Boolean).slice(0, 10);
  let delim = ',', best = 0;
  for (const d of ['\t', ';', ',', '|']) {
    const counts = head.map((l) => l.split(d).length - 1);
    const score = Math.min(...counts) * 100 + counts.reduce((a, b) => a + b, 0) / (counts.length || 1);
    if (score > best) { best = score; delim = d; }
  }
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export function parseJSON(text) {
  let data = JSON.parse(text);
  if (!Array.isArray(data) && data && typeof data === 'object')
    data = Object.values(data).find((v) => Array.isArray(v) && v.length) ?? [data];
  if (!Array.isArray(data)) throw new Error('No list of records found in this JSON.');
  if (Array.isArray(data[0])) return data;
  const keys = [], seen = new Set();
  const flat = data.map((rec) => {
    const out = new Map();
    for (const [k, v] of Object.entries(rec !== null && typeof rec === 'object' ? rec : { value: rec })) {
      if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k2, v2] of Object.entries(v)) out.set(`${k}.${k2}`, v2);
      else out.set(k, v);
    }
    for (const k of out.keys()) if (!seen.has(k)) { seen.add(k); keys.push(k); }
    return out;
  });
  const str = (v) => (v && typeof v === 'object' ? JSON.stringify(v) : v ?? '');
  return [keys, ...flat.map((m) => keys.map((k) => str(m.get(k))))];
}

export function parseText(text) {
  if (/^\s*[[{]/.test(text)) { try { return parseJSON(text); } catch { /* maybe it is delimited after all */ } }
  return parseDelimited(text);
}

// For typed input: a bare list of numbers on one line is one column, not one row.
export function parseLoose(text) {
  // "1,200 3,400" uses commas inside numbers; "12,45,780", with no spaces, uses them between numbers.
  const parts = text.trim().split(/\s/.test(text.trim()) ? /[\s;]+|,(?!\d{3}(?!\d))\s*/ : /[,;]/).filter(Boolean);
  if (!/\n/.test(text.trim()) && parts.length > 1 && parts.every((t) => parseNumber(t) !== null)) return [['Number'], ...parts.map((t) => [t])];
  const rows = parseText(text);
  return rows.every((r) => r.length === 1 && (!r[0].trim() || parseNumber(r[0].trim()) !== null)) ? [['Number'], ...rows] : rows;
}

/* ---------- reading values ---------- */

export function parseNumber(raw, european = false) {
  let s = stripNotes(raw).replace(/\u2212/g, '-');
  let sign = 1;
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1); }
  s = s.replace(/^(-?)\s*(?:US\$|[$€£¥₹]|USD|EUR|GBP)\s*/i, '$1').replace(/\s*(?:[$€£¥₹%]|USD|EUR|GBP)$/i, '');
  let mult = 1;
  const suffix = s.match(/^(.*\d)\s?(k|m|b|bn|million|billion|trillion)$/i);
  if (suffix) { s = suffix[1]; mult = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[suffix[2][0].toLowerCase()]; }
  s = s.replace(/(\d)[ '’](?=\d{3}(\D|$))/g, '$1');
  if (european) s = s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  else if (/^[-+]?\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
  return sign * mult * Number(s);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMERIC_DATE = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?:[ T,].*)?$/;

function utc(y, m, d) {
  const t = Date.UTC(y, m - 1, d), x = new Date(t);
  return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? t : null;
}
export function parseDate(raw, dayFirst = false) {
  const s = stripNotes(raw);
  let m;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/))) return utc(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{4})-(\d{2})$/))) return utc(+m[1], +m[2], 1);
  if ((m = s.match(NUMERIC_DATE))) {
    const y = m[4].length === 2 ? 2000 + +m[4] - (+m[4] > 69 ? 100 : 0) : +m[4];
    return dayFirst ? utc(y, +m[3], +m[1]) : utc(y, +m[1], +m[3]);
  }
  const month = (w) => MONTHS.indexOf(w.slice(0, 3).toLowerCase()) + 1;
  const W = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
  if ((m = s.match(new RegExp(`^${W}[ -](\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})\\b`, 'i')))) return utc(+m[3], month(m[1]), +m[2]);
  if ((m = s.match(new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?[ -]${W}[ ,-]+(\\d{4})\\b`, 'i')))) return utc(+m[3], month(m[2]), +m[1]);
  if ((m = s.match(new RegExp(`^${W}[ -](\\d{4})$`, 'i')))) return utc(+m[2], month(m[1]), 1);
  return null;
}

/* ---------- building a dataset ---------- */

const ID_NAME = /(^|[\s_-])id$|[a-z]I[dD]$|^(#|no\.?|rank|index)$|\b(zip|postal|postcode|phone|sku)\b|[\s_]code$|^code$/i;
const RATE_NAME = /(rate|price|average|avg|mean|score|ratio|percent|pct|%|\bage\b|temp|rating|per |margin|density|median|share|speed|height|weight|index|\bdays\b|duration|latency)/i;

function profile(name, raw) {
  const filled = raw.filter((s) => !isMissing(s));
  const n = filled.length, distinct = new Set(filled).size;
  const col = { name, raw, n, distinct, missing: raw.length - n, notes: [] };
  const keep = (type, values, extra) => {
    col.type = type; col.values = values;
    Object.assign(col, extra);
    const unread = values.reduce((c, v, i) => c + (v === null && !isMissing(raw[i]) ? 1 : 0), 0);
    if (unread) { col.missing += unread; col.n -= unread; col.notes.push(`${unread} ${unread === 1 ? 'value' : 'values'} in ${name} could not be read as a ${type} and ${unread === 1 ? 'is' : 'are'} left out.`); }
    return col;
  };
  if (!n) return keep('empty', raw.map(() => null));
  const enough = (vals) => vals.filter((v) => v !== null).length >= n * 0.85;
  const read = (fn) => raw.map((s) => (isMissing(s) ? null : fn(s)));

  // Dates. Slash dates are read day-first or month-first for the whole column.
  const parts = filled.map((s) => stripNotes(s).match(NUMERIC_DATE)).filter(Boolean);
  const firstBig = parts.some((m) => +m[1] > 12), secondBig = parts.some((m) => +m[3] > 12);
  const dayFirst = firstBig || (!secondBig && parts[0]?.[2] === '.');
  const dates = read((s) => parseDate(s, dayFirst));
  if (enough(dates)) {
    keep('date', dates);
    if (parts.length && !firstBig && !secondBig)
      col.notes.push(`Dates in ${name} could be read two ways. Sift read them ${dayFirst ? 'day' : 'month'} first.`);
    return col;
  }
  if (/year|^yr$|^fy$/i.test(name)) {
    const years = read((s) => (/^(1[6-9]|20|21)\d\d$/.test(stripNotes(s)) ? utc(+stripNotes(s), 1, 1) : null));
    if (enough(years)) return keep('date', years, { yearly: true });
  }

  const euro = filled.some((s) => /\d,\d{1,2}(\D*)$|\d\.\d{3}\.\d{3}/.test(s)) && !filled.some((s) => /\d\.\d{1,2}(\D*)$|,\d{3}\./.test(s));
  const nums = read((s) => parseNumber(s, euro));
  const leadingZero = filled.some((s) => /^0\d+$/.test(s));
  if (enough(nums) && !leadingZero) {
    const got = nums.filter((v) => v !== null), whole = got.every(Number.isInteger);
    const counter = whole && got.length > 4 && got.every((v, i) => i === 0 || v === got[i - 1] + 1);
    if (whole && (ID_NAME.test(name) || (counter && got[0] <= 1))) return keep('id', raw.map((s) => (isMissing(s) ? null : s)));
    const share = (re) => filled.filter((s) => re.test(s)).length > n / 2;
    const cur = filled.map((s) => s.match(/[$€£¥₹]/)?.[0]).find(Boolean);
    const percent = share(/%$/) || /%|percent|\bpct\b/i.test(name);
    return keep('number', nums, {
      prefix: cur && share(/[$€£¥₹]/) ? cur : '', suffix: percent ? '%' : '',
      decimals: whole ? 0 : 2, rate: percent || RATE_NAME.test(name),
    });
  }
  const text = raw.map((s) => (isMissing(s) ? null : stripNotes(s) || s));
  const avgLen = filled.reduce((a, s) => a + s.length, 0) / n;
  if (ID_NAME.test(name) && distinct > n * 0.5) return keep('id', text);
  if (avgLen > 45) return keep('text', text);
  return keep(distinct <= Math.max(12, n * 0.5) && distinct < n ? 'category' : 'label', text);
}

export function buildDataset(grid, source = 'Pasted data') {
  let rows = grid.map((r) => r.map(clean)).filter((r) => r.some((c) => c !== ''));
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
  while (width > 2 && rows.length > 2 && rows[0].filter(Boolean).length === 1) rows.shift(); // title lines
  if (!rows.length || !width) throw new Error('There is no data here to read.');
  rows = rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''));
  const valueLike = (s) => parseNumber(s) !== null && !/^(19|20)\d\d$/.test(s) || parseDate(s) !== null;
  const first = rows[0].filter(Boolean);
  const hasHeader = first.filter(valueLike).length < Math.max(1, first.length * 0.4);
  const header = hasHeader ? rows.shift() : rows[0].map(() => '');
  if (!rows.length) throw new Error('This table has headings but no rows.');
  rows = rows.filter((r) => r.join('\u0001') !== header.join('\u0001')); // repeated headings

  const notes = [];
  const last = rows.at(-1);
  if (rows.length > 3 && /^(grand |sub)?totals?:?$/i.test(last.find(Boolean) ?? '')) {
    rows.pop();
    notes.push('The last row is a total, so it is left out to avoid counting everything twice.');
  }
  const used = new Map();
  const columns = header.map((h, i) => {
    const values = rows.map((r) => r[i]);
    if (!h && values.every((v) => !v)) return null;
    let name = stripNotes(h) || `Column ${i + 1}`;
    const k = used.get(name) ?? 0; used.set(name, k + 1);
    if (k) name += ` (${k + 1})`;
    return profile(name, values);
  }).filter(Boolean);
  for (const c of columns) notes.push(...c.notes);
  const seen = new Set(rows.map((r) => r.join('\u0001')));
  return { source, columns, rowCount: rows.length, duplicates: rows.length - seen.size, notes };
}

export const col = (ds, name) => ds.columns.find((c) => c.name === name);
export const numbers = (ds) => ds.columns.filter((c) => c.type === 'number');
export const groups = (ds) => ds.columns.filter((c) => c.type === 'category' || c.type === 'label');
export const datesOf = (ds) => ds.columns.filter((c) => c.type === 'date');

/* ---------- statistics ---------- */

const sum = (a) => a.reduce((x, y) => x + y, 0);
const mean = (a) => sum(a) / a.length;
export function quantile(sorted, q) {
  const p = (sorted.length - 1) * q, lo = Math.floor(p);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (p - lo);
}
const sorted = (a) => [...a].sort((x, y) => x - y);
const reduceMax = (a) => a.reduce((x, y) => Math.max(x, y), -Infinity);
const reduceMin = (a) => a.reduce((x, y) => Math.min(x, y), Infinity);
export const AGG = {
  sum: { label: 'Total', fn: sum }, avg: { label: 'Average', fn: mean },
  median: { label: 'Median', fn: (a) => quantile(sorted(a), 0.5) },
  max: { label: 'Highest', fn: reduceMax }, min: { label: 'Lowest', fn: reduceMin },
  count: { label: 'Count', fn: (a) => a.length },
};
export const defaultAgg = (c) => (c.rate ? 'avg' : 'sum');

export function stats(c) {
  const v = sorted(c.values.filter((x) => x !== null));
  if (!v.length) return null;
  return { n: v.length, sum: sum(v), mean: mean(v), median: quantile(v, 0.5), min: v[0], max: v.at(-1), q1: quantile(v, 0.25), q3: quantile(v, 0.75) };
}
export function correlation(a, b) {
  const pts = a.map((x, i) => [x, b[i]]).filter(([x, y]) => x !== null && y !== null);
  if (pts.length < 10) return null;
  const mx = mean(pts.map((p) => p[0])), my = mean(pts.map((p) => p[1]));
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  return sxx && syy ? { r: sxy / Math.sqrt(sxx * syy), n: pts.length } : null;
}

/* ---------- formatting ---------- */

export function fmt(v, c = {}, compact = false) {
  if (v === null || v === undefined || Number.isNaN(v)) return '–';
  const abs = Math.abs(v);
  const o = compact && abs >= 10000 ? { notation: 'compact', maximumFractionDigits: 1 }
    
    : { minimumFractionDigits: c.prefix && !Number.isInteger(v) && abs < 1000 && abs >= 1 ? 2 : 0, maximumFractionDigits: abs >= 1000 || Number.isInteger(v) ? 0 : abs >= 1 ? 2 : 4 };
  return `${v < 0 ? '-' : ''}${c.prefix ?? ''}${new Intl.NumberFormat('en-US', o).format(abs)}${c.suffix ?? ''}`;
}
export function fmtDate(t, bucket = 'day') {
  const o = { day: { day: 'numeric', month: 'short', year: 'numeric' }, month: { month: 'short', year: 'numeric' }, year: { year: 'numeric' } }[bucket];
  return new Intl.DateTimeFormat('en-US', { ...o, timeZone: 'UTC' }).format(t);
}

/* ---------- queries ---------- */

// q: { measure|null, agg, by|null, kind, order, limit, filter:{col,value}|null, bucket, y }
// where: [{ col, op, values: [string] }], all of which must hold. Used by the chat.
export const OPS = { equals: 'is', not_equals: 'is not', contains: 'contains', greater: 'is above', at_least: 'is at least', less: 'is below', at_most: 'is at most' };
function tester(ds, { col: name, op, values }) {
  const c = col(ds, name), ordered = c.type === 'number' || c.type === 'date';
  const read = (v) => (c.type === 'number' ? parseNumber(v) : c.type === 'date' ? parseDate(v) ?? (/^\d{4}$/.test(v) ? utc(+v, 1, 1) : null) : v.toLowerCase());
  if (op === 'contains') { const want = values.map((v) => v.toLowerCase()); return (i) => want.some((w) => c.raw[i].toLowerCase().includes(w)); }
  const want = values.map((v) => read(clean(v)));
  if (want.includes(null)) throw new Error(`"${values[want.indexOf(null)]}" is not a ${c.type}, which ${name} needs.`);
  const at = (i) => (c.values[i] === null || ordered ? c.values[i] : String(c.values[i]).toLowerCase());
  if (op === 'equals') return (i) => want.includes(at(i));
  if (op === 'not_equals') return (i) => at(i) !== null && !want.includes(at(i));
  if (!ordered) throw new Error(`${name} holds text, so it cannot be compared as larger or smaller.`);
  const w = want[0], cmp = { greater: (v) => v > w, at_least: (v) => v >= w, less: (v) => v < w, at_most: (v) => v <= w }[op];
  return (i) => at(i) !== null && cmp(at(i));
}
export function filterRows(ds, filter, where = []) {
  let idx = Array.from({ length: ds.rowCount }, (_, i) => i);
  const c = filter && col(ds, filter.col);
  if (c) idx = idx.filter((i) => c.values[i] === filter.value);
  for (const w of where) idx = idx.filter(tester(ds, w));
  return idx;
}
export const describeWhere = (filter, where = []) => {
  const parts = [...(filter ? [`${filter.col} is ${filter.value}`] : []), ...where.map((w) => `${w.col} ${OPS[w.op]} ${w.values.join(' or ')}`)];
  return parts.length ? ` where ${parts.join(' and ')}` : '';
};
export function bucketFor(c, idx) {
  if (c.yearly) return 'year';
  const t = idx.map((i) => c.values[i]).filter((v) => v !== null);
  const days = (reduceMax(t) - reduceMin(t)) / 864e5;
  return days <= 62 ? 'day' : days <= 366 * 5 ? 'month' : 'year';
}
const floorTo = (t, b) => { const d = new Date(t); return b === 'day' ? t : Date.UTC(d.getUTCFullYear(), b === 'month' ? d.getUTCMonth() : 0, 1); };
const lower = (s) => (/^[A-Z]{2,}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

export function runQuery(ds, q) {
  const idx = filterRows(ds, q.filter, q.where);
  const m = q.measure ? col(ds, q.measure) : null;
  const by = q.by ? col(ds, q.by) : null;
  const agg = m ? q.agg ?? defaultAgg(m) : 'count';
  const unit = agg === 'count' ? {} : m;
  const where = describeWhere(q.filter, q.where);
  const val = (i) => (m ? m.values[i] : 1);

  if (q.kind === 'scatter') {
    const y = col(ds, q.y);
    const points = idx.filter((i) => m.values[i] !== null && y.values[i] !== null).map((i) => ({ x: m.values[i], y: y.values[i], row: i }));
    return { kind: 'scatter', title: `${y.name} against ${lower(m.name)}${where}`, points, x: m, y };
  }
  if (q.kind === 'spread') {
    const v = sorted(idx.map(val).filter((x) => x !== null));
    if (!v.length) return { kind: 'none', title: m.name };
    const ticks = niceTicks(v[0], v.at(-1), 10), step = ticks[1] - ticks[0];
    const bins = ticks.slice(0, -1).map((a) => ({ from: a, to: a + step, value: 0 }));
    for (const x of v) bins[Math.min(bins.length - 1, Math.max(0, Math.floor((x - ticks[0]) / step + 1e-9)))].value++;
    return { kind: 'spread', title: `Spread of ${lower(m.name)}${where}`, bins, unit: m, median: quantile(v, 0.5), n: v.length };
  }

  const name = m ? `${AGG[agg].label} ${lower(m.name)}` : 'Number of rows';
  if (!by) {
    const v = idx.map(val).filter((x) => x !== null);
    return { kind: 'stat', title: name + where, value: v.length || agg === 'count' ? AGG[agg].fn(v) : null, unit, n: v.length };
  }
  const isDate = by.type === 'date';
  if (isDate && !idx.some((i) => by.values[i] !== null)) return { kind: 'line', title: name + where, items: [], unit, agg };
  const bucket = isDate ? q.bucket ?? bucketFor(by, idx) : null;
  const map = new Map();
  for (const i of idx) {
    let k = by.values[i]; const v = val(i);
    if (k === null || v === null) continue;
    if (isDate) k = floorTo(k, bucket);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(v);
  }
  const items = [...map].map(([key, v]) => ({ key, label: isDate ? fmtDate(key, bucket) : String(key), value: AGG[agg].fn(v), n: v.length }));
  const single = items.every((d) => d.n === 1) && m && agg !== 'count';
  const base = single ? m.name : name;
  if (isDate) {
    items.sort((a, b) => a.key - b.key);
    return { kind: 'line', title: `${base} by ${bucket}${where}`, items, unit, bucket, agg };
  }
  items.sort((a, b) => (q.order === 'asc' ? a.value - b.value : b.value - a.value));
  const total = agg === 'sum' || agg === 'count' ? sum(items.map((d) => d.value)) : null;
  const allPositive = items.every((d) => d.value >= 0);
  const limit = q.limit ?? 10;
  return { kind: 'bar', title: `${base} by ${lower(by.name)}${where}`, items: items.slice(0, limit), hidden: Math.max(0, items.length - limit), groupCount: items.length, total: allPositive ? total : null, unit, agg, single, order: q.order };
}

export function niceTicks(lo, hi, count = 5) {
  if (lo === hi) { const d = Math.abs(lo) * 0.1 || 1; lo -= d; hi += d; }
  const rough = (hi - lo) / count, p = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= rough * 0.999);
  const out = [], start = Math.floor(lo / step + 1e-9), end = Math.ceil(hi / step - 1e-9);
  for (let i = start; i <= end; i++) out.push(Number((i * step).toPrecision(12)));
  return out;
}

/* ---------- a one-line answer for a result ---------- */

export function headline(r) {
  const pct = (x) => `${Math.round(x * 100)}%`;
  if (r.kind === 'stat') return r.value === null ? 'No values match.' : null;
  if (r.kind === 'bar') {
    if (!r.items.length) return 'No values match.';
    const a = r.items[0], tied = r.items[1]?.value === a.value;
    if (tied) return `${a.label} and ${r.items[1].label} tie at ${fmt(a.value, r.unit)}.`;
    const share = r.total ? `, ${pct(a.value / r.total)} of the total` : '';
    return `${a.label} is ${r.order === 'asc' ? 'lowest' : 'highest'} at ${fmt(a.value, r.unit)}${share}.`;
  }
  if (r.kind === 'line') {
    if (!r.items.length) return 'No values match.';
    const top = r.items.reduce((a, b) => (b.value > a.value ? b : a));
    return `The peak was ${fmt(top.value, r.unit)} in ${top.label}.`.replace(' in ', r.bucket === 'day' ? ' on ' : ' in ');
  }
  if (r.kind === 'spread') return `Half of the values are at or below ${fmt(r.median, r.unit)}.`;
  if (r.kind === 'scatter') {
    const c = correlation(r.points.map((p) => p.x), r.points.map((p) => p.y));
    return c ? `Correlation is ${c.r.toFixed(2)} across ${fmt(c.n)} rows.` : 'There are too few rows to measure a relationship.';
  }
  return 'No values match.';
}

/* ---------- automatic findings ---------- */

export function mainMeasure(ds) {
  const n = numbers(ds);
  return n.find((c) => /revenue|sales|amount|total|profit|spend|cost|population|value/i.test(c.name) && !c.rate) ?? n.find((c) => !c.rate) ?? n[0] ?? null;
}

// A first or last month that only covers some days would look like a fake drop.
function trimPartial(items, c, bucket) {
  if (bucket !== 'month' || items.length < 4) return { items, trimmed: false };
  const range = new Map();
  for (const t of c.values) if (t !== null) {
    const k = floorTo(t, 'month'), d = new Date(t).getUTCDate(), r = range.get(k) ?? [31, 1];
    range.set(k, [Math.min(r[0], d), Math.max(r[1], d)]);
  }
  const mid = items.slice(1, -1).map((d) => range.get(d.key));
  const out = [...items];
  if (range.get(items.at(-1).key)[1] < quantile(sorted(mid.map((r) => r[1])), 0.5) - 4) out.pop();
  if (range.get(items[0].key)[0] > quantile(sorted(mid.map((r) => r[0])), 0.5) + 4) out.shift();
  return { items: out, trimmed: out.length < items.length };
}

export function findings(ds) {
  const out = [], nums = numbers(ds), main = mainMeasure(ds);
  const measures = main ? [main, ...nums.filter((c) => c !== main)].slice(0, 3) : [];
  const idx = filterRows(ds, null);

  for (const d of datesOf(ds).slice(0, 1)) {
    for (const m of measures.length ? measures.slice(0, 2) : [null]) {
      const q = { measure: m?.name ?? null, by: d.name };
      const r = runQuery(ds, q);
      const { items, trimmed } = trimPartial(r.items, d, r.bucket);
      if (items.length < 4) continue;
      const fit = correlationLine(items.map((p, i) => [i, p.value]));
      const start = fit.a, end = fit.a + fit.b * (items.length - 1);
      const change = start > 0 ? end / start - 1 : null;
      if (change !== null && fit.r2 >= 0.3 && Math.abs(change) >= 0.05) {
        out.push({ kind: change > 0 ? 'up' : 'down', score: 90 + fit.r2 * 10 + (m === main ? 10 : 0), q,
          text: `${r.title.replace(/ by \w+$/, '')} ${change > 0 ? 'rose' : 'fell'} about ${Math.round(Math.abs(change) * 100)}% from ${items[0].label} to ${items.at(-1).label}.`,
          detail: `Based on the trend line by ${r.bucket}${trimmed ? ', leaving out incomplete months' : ''}.` });
      } else {
        const top = items.reduce((a, b) => (b.value > a.value ? b : a));
        out.push({ kind: 'flat', score: 55, q, text: `${r.title.replace(/ by \w+$/, '')} shows no steady trend. It peaked ${r.bucket === 'day' ? 'on' : 'in'} ${top.label}.`, detail: `${fmt(top.value, r.unit)} at the peak.` });
      }
    }
  }

  const leaders = [];
  for (const g of groups(ds)) for (const m of measures.length ? measures : [null]) {
    const q = { measure: m?.name ?? null, by: g.name };
    const r = runQuery(ds, { ...q, limit: Infinity });
    if (r.items.length < 2) continue;
    const a = r.items[0], b = r.items.at(-1);
    if (r.total) {
      const share = a.value / r.total, lift = share * r.items.length;
      if (lift < 1.2) continue;
      leaders.push({ kind: 'top', score: 60 + Math.min(20, lift * 3) + (g.type === 'category' ? 8 : 0) + (m === main ? 6 : 0), q,
        text: `${a.label} accounts for ${Math.round(share * 100)}% of ${m ? lower(m.name) : 'rows'}, the most of ${r.items.length} ${lower(g.name)} values.`,
        detail: `${fmt(a.value, r.unit)} of ${fmt(r.total, r.unit)}.` });
    } else if (r.agg === 'avg' && (r.single || r.items.every((d) => d.n >= 3)) && b.value > 0 && a.value / b.value >= 1.15) {
      leaders.push({ kind: 'top', score: 58 + Math.min(12, a.value / b.value), q,
        text: `${a.label} has the highest ${r.single ? '' : 'average '}${lower(m.name)}, and ${b.label} the lowest.`,
        detail: `${fmt(a.value, r.unit)} against ${fmt(b.value, r.unit)}.` });
    }
  }
  out.push(...leaders.sort((a, b) => b.score - a.score).slice(0, 3));

  const pairs = [];
  nums.slice(0, 12).forEach((a, i) => nums.slice(i + 1, 12).forEach((b) => {
    const c = correlation(a.values, b.values);
    if (c && Math.abs(c.r) >= 0.6) pairs.push({ a, b, ...c });
  }));
  for (const p of pairs.sort((x, y) => Math.abs(y.r) - Math.abs(x.r)).slice(0, 2))
    out.push({ kind: 'link', score: 50 + Math.abs(p.r) * 20, q: { measure: p.a.name, y: p.b.name, kind: 'scatter' },
      text: `When ${lower(p.a.name)} is higher, ${lower(p.b.name)} tends to be ${p.r > 0 ? 'higher' : 'lower'}.`,
      detail: `Correlation ${p.r.toFixed(2)}. This shows a link, not a cause.` });

  for (const m of nums) {
    const s = stats(m);
    if (!s || s.n < 12 || s.q3 === s.q1) continue;
    const w = 3 * (s.q3 - s.q1);
    const odd = idx.filter((i) => m.values[i] !== null && (m.values[i] > s.q3 + w || m.values[i] < s.q1 - w));
    if (!odd.length || odd.length > s.n * 0.05 + 1) continue;
    const far = odd.reduce((a, i) => (Math.abs(m.values[i] - s.median) > Math.abs(m.values[a] - s.median) ? i : a));
    out.push({ kind: 'odd', score: 72, q: { measure: m.name, kind: 'spread' }, rows: odd,
      text: `${odd.length === 1 ? 'One value' : `${odd.length} values`} of ${lower(m.name)} ${odd.length === 1 ? 'sits' : 'sit'} far outside the usual range.`,
      detail: `The furthest is ${fmt(m.values[far], m)} in row ${far + 1}. A typical value is ${fmt(s.median, m)}.` });
  }
  const gaps = ds.columns.filter((c) => c.type !== 'empty' && c.missing / ds.rowCount >= 0.05).sort((a, b) => b.missing - a.missing);
  if (gaps.length) out.push({ kind: 'gap', score: 45, text: `${gaps[0].name} is blank in ${Math.round((gaps[0].missing / ds.rowCount) * 100)}% of rows.`, detail: gaps.length > 1 ? `${gaps.length - 1} other ${gaps.length === 2 ? 'column has' : 'columns have'} gaps too.` : 'Totals and averages skip blanks.' });
  if (ds.duplicates) out.push({ kind: 'gap', score: 48, text: `${ds.duplicates} ${ds.duplicates === 1 ? 'row is an exact copy' : 'rows are exact copies'} of another row.`, detail: 'They are still counted. Check whether they belong.' });
  return out.sort((a, b) => b.score - a.score).slice(0, 8);
}
function correlationLine(pts) {
  const mx = mean(pts.map((p) => p[0])), my = mean(pts.map((p) => p[1]));
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  const b = sxx ? sxy / sxx : 0;
  return { a: my - b * mx, b, r2: syy ? (sxy * sxy) / (sxx * syy) : 0 };
}

/* ---------- plain-language questions ---------- */

const stem = (w) => w.replace(/ies$/, 'y').replace(/(s|x|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1');
const words = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean).map(stem);
const findPhrase = (hay, needle) => { for (let i = 0; i + needle.length <= hay.length; i++) if (needle.every((w, j) => hay[i + j] === w)) return i; return -1; };

export function ask(ds, text) {
  let w = words(text);
  const has = (...l) => l.some((x) => w.includes(stem(x)));
  const q = { measure: null, by: null, filter: null };
  const top = text.match(/\b(top|bottom|first|last|highest|lowest|best|worst|biggest|smallest)\s+(\d{1,3})\b/i);
  if (top) q.limit = Math.max(1, +top[2]);
  const hits = [];
  const take = (pos, len) => { w = w.map((x, i) => (i >= pos && i < pos + len ? '\u0000' : x)); };
  const flags = {
    avg: has('average', 'mean', 'avg', 'typical'), sum: has('total', 'sum'), median: has('median'),
    max: has('max', 'maximum'), min: has('min', 'minimum'), count: has('count') || /how many|number of/i.test(text),
    asc: has('lowest', 'least', 'fewest', 'bottom', 'worst', 'smallest', 'cheapest'),
    time: has('trend', 'daily', 'monthly', 'yearly', 'when') || /over time|(by|per|each) (day|month|year)/i.test(text),
    spread: has('distribution', 'spread', 'histogram', 'range'),
    versus: has('versus', 'vs', 'against', 'correlation', 'relationship', 'affect'),
    desc: has('highest', 'most', 'best', 'biggest', 'top', 'largest'),
  };
  for (const c of [...ds.columns].sort((a, b) => words(b.name).length - words(a.name).length)) {
    const n = words(c.name), p = n.length ? findPhrase(w, n) : -1;
    if (p >= 0) { hits.push({ c, p }); take(p, n.length); }
  }
  // Values such as "West" become a filter.
  const values = [];
  for (const g of groups(ds)) for (const v of new Set(g.values)) if (v) { const n = words(v); if (n.length && n.join('').length > 1) values.push({ g, v, n }); }
  values.sort((a, b) => b.n.length - a.n.length);
  for (const { g, v, n } of values) { const p = findPhrase(w, n); if (p >= 0 && !(n.length === 1 && ['the', 'in', 'of', 'by', 'and', 'or', 'is', 'no', 'all', 'for', 'to', 'a', 'top'].includes(n[0]))) { q.filter = { col: g.name, value: v }; take(p, n.length); break; } }
  // Partial column names: "sales" finds "Net sales".
  for (const c of ds.columns) if (!hits.some((h) => h.c === c)) {
    const p = w.findIndex((x) => x.length > 3 && words(c.name).includes(x));
    if (p >= 0) { hits.push({ c, p }); take(p, 1); }
  }
  hits.sort((a, b) => a.p - b.p);
  const nums = hits.filter((h) => h.c.type === 'number').map((h) => h.c);
  const dims = hits.filter((h) => ['category', 'label'].includes(h.c.type)).map((h) => h.c);
  const date = hits.find((h) => h.c.type === 'date')?.c ?? (flags.time ? datesOf(ds)[0] : null);
  if (!hits.length && !q.filter && !flags.count && !flags.time) return null;

  if (nums.length >= 2 && (flags.versus || !dims.length && !date)) return { ...q, measure: nums[0].name, y: nums[1].name, kind: 'scatter' };
  q.measure = nums[0]?.name ?? null;
  if (flags.spread && nums[0]) return { ...q, kind: 'spread' };
  q.agg = ['median', 'avg', 'sum', 'max', 'min'].find((k) => flags[k]);
  if (flags.count && !nums.length) q.agg = 'count';
  else if (!q.measure && (q.agg || flags.desc || flags.asc || flags.time || q.filter) && mainMeasure(ds)) q.measure = mainMeasure(ds).name;
  const dim = dims.find((c) => c.name !== q.filter?.col) ?? null;
  q.by = (flags.time && date ? date : dim ?? date)?.name ?? null;
  if (date && q.by === date.name) q.bucket = ['day', 'month', 'year'].find((b) => new RegExp(`\\b(by|per|each) ${b}|\\b${b === 'day' ? 'dai' : b}ly\\b`, 'i').test(text)) ;
  if (date?.yearly) q.bucket = 'year';
  if (flags.asc) q.order = 'asc';
  if (!q.by && !q.agg && q.measure) q.agg = flags.desc ? 'max' : flags.asc ? 'min' : undefined;
  return q;
}

export function suggestions(ds) {
  const m = mainMeasure(ds), g = groups(ds)[0], d = datesOf(ds)[0], n = m ? lower(m.name) : 'rows';
  const out = [];
  if (g) out.push(m ? `top 5 ${lower(g.name)} by ${n}` : `how many rows by ${lower(g.name)}`);
  if (d) out.push(`${n} over time`);
  if (m) out.push(`average ${n}`);
  return out;
}

export function summaryText(ds, found) {
  const lines = [`Data: ${ds.source} (${fmt(ds.rowCount)} rows, ${ds.columns.length} columns)`, '', 'Findings:'];
  for (const f of found) lines.push(`- ${f.text} ${f.detail}`);
  lines.push('', 'Columns:');
  for (const c of ds.columns) {
    const s = c.type === 'number' ? stats(c) : null;
    lines.push(`- ${c.name} (${c.type})${s ? `: average ${fmt(s.mean, c)}, median ${fmt(s.median, c)}, from ${fmt(s.min, c)} to ${fmt(s.max, c)}` : `: ${fmt(c.distinct)} different values`}${c.missing ? `, ${c.missing} blank` : ''}`);
  }
  if (ds.notes.length) lines.push('', 'Notes:', ...ds.notes.map((n) => `- ${n}`));
  return lines.join('\n');
}
export function toCSV(ds, idx) {
  const esc = (s) => { if (/^[=+@\t]|^-(?![\d.$€£(])/.test(s) && parseNumber(s) === null && s.length > 1) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [ds.columns.map((c) => esc(c.name)), ...idx.map((i) => ds.columns.map((c) => esc(c.raw[i])))].map((r) => r.join(',')).join('\r\n');
}
