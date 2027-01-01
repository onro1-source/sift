// Reads .xlsx and .xlsm workbooks in the browser with no outside library.
// An .xlsx file is a zip of XML files. Returns [{ title, rows }], one per visible sheet.

const MAX_PART = 400e6; // refuse absurdly large parts rather than freeze the browser

export async function readWorkbook(buffer) {
  const head = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
  if (head[0] === 0xd0 && head[1] === 0xcf) throw new Error('This is an older .xls file or is password protected. Save it in Excel as an unprotected .xlsx, then open that.');
  const files = unzip(buffer);
  if (!files.has('xl/workbook.xml')) throw new Error('This does not look like an Excel workbook. Export it as .xlsx or CSV first.');
  const xml = async (name) => (files.has(name) ? new DOMParser().parseFromString(await files.get(name)(), 'application/xml') : null);
  const all = (node, tag) => (node ? [...node.getElementsByTagNameNS('*', tag)] : []);

  const book = await xml('xl/workbook.xml');
  const rels = new Map(all(await xml('xl/_rels/workbook.xml.rels'), 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const is1904 = /^(1|true)$/.test(all(book, 'workbookPr')[0]?.getAttribute('date1904') ?? '');
  // Skip <rPh>, the pronunciation hints stored beside Japanese text.
  const textOf = (node) => all(node, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('');
  const strings = all(await xml('xl/sharedStrings.xml'), 'si').map(textOf);
  const styles = await xml('xl/styles.xml');
  const codes = new Map(all(styles, 'numFmt').map((f) => [f.getAttribute('numFmtId'), f.getAttribute('formatCode')]));
  const formats = all(all(styles, 'cellXfs')[0], 'xf').map((x) => formatKind(+x.getAttribute('numFmtId'), codes.get(x.getAttribute('numFmtId'))));

  const sheets = [];
  for (const s of all(book, 'sheet')) {
    if (/hidden/i.test(s.getAttribute('state') ?? '')) continue;
    const id = [...s.attributes].find((a) => a.localName === 'id')?.value;
    const target = rels.get(id);
    if (!target) continue;
    const doc = await xml(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    const rows = all(doc, 'row').map((row) => {
      const line = []; let next = 0;
      for (const c of row.children) {
        if (c.localName !== 'c') continue;
        const ref = c.getAttribute('r'), at = ref ? columnIndex(ref) : next;
        next = at + 1;
        line[at] = cellText(c);
      }
      return Array.from(line, (v) => v ?? '');
    });
    if (rows.filter((r) => r.some(Boolean)).length >= 2) sheets.push({ title: s.getAttribute('name') || 'Sheet', rows });
  }
  return sheets;

  function cellText(c) {
    const type = c.getAttribute('t');
    if (type === 'inlineStr') return textOf(c);
    let v = '';
    for (const k of c.children) if (k.localName === 'v') v = k.textContent;
    if (v === '') return '';
    if (type === 's') return strings[+v] ?? '';
    if (type === 'b') return v === '1' ? 'TRUE' : 'FALSE';
    if (type === 'e') return ''; // #DIV/0! and friends count as blank
    if (type === 'str' || type === 'd') return v;
    const n = Number(v), f = formats[+(c.getAttribute('s') ?? 0)] ?? {};
    if (!Number.isFinite(n)) return v;
    if (f.kind === 'date' && n >= 1) return serialDate(n, is1904);
    if (f.kind === 'time' && n >= 0 && n < 1) return clock(n);
    if (f.kind === 'percent') return `${tidy(n * 100)}%`;
    return f.currency ? `${n < 0 ? '-' : ''}${f.currency}${tidy(Math.abs(n))}` : tidy(n);
  }
}

const tidy = (n) => String(Number(n.toPrecision(15))); // 0.1 + 0.2 is stored as 0.30000000000000004
const columnIndex = (ref) => [...ref.match(/^[A-Z]+/i)[0].toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const clock = (n) => { const m = Math.round(n * 1440); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
function serialDate(n, is1904) {
  // Excel counts days from 1900 and wrongly includes 29 Feb 1900.
  const day = Math.floor(n) + (is1904 ? 1462 : n < 60 ? 1 : 0), part = n % 1;
  const iso = new Date(Date.UTC(1899, 11, 30) + day * 864e5).toISOString().slice(0, 10);
  return part > 1e-6 ? `${iso} ${clock(part)}` : iso;
}
function formatKind(id, code) {
  if (code === undefined) {
    if ((id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58)) return { kind: 'date' };
    if (id >= 18 && id <= 21) return { kind: 'time' };
    if (id === 9 || id === 10) return { kind: 'percent' };
    return id >= 5 && id <= 8 || id === 42 || id === 44 ? { currency: '$' } : {};
  }
  const main = code.split(';')[0];
  const currency = main.match(/[$€£¥₹](?![^[]*\])|(?<=\[\$)[$€£¥₹]/)?.[0];
  const bare = main.replace(/"[^"]*"|\\.|_.|\*.|\[[^\]]*\]/g, '').replace(/general/i, '');
  if (bare.includes('%')) return { kind: 'percent' };
  if (/[dy]/i.test(bare) || (/m/i.test(bare) && !/[hs]/i.test(bare) && !/[0#]/.test(bare))) return { kind: 'date' };
  if (/h/i.test(bare)) return { kind: 'time' };
  return currency ?? main.match(/"([$€£¥₹])"/)?.[1] ? { currency: currency ?? main.match(/"([$€£¥₹])"/)[1] } : {};
}

function unzip(buffer) {
  const view = new DataView(buffer), files = new Map(), broken = () => new Error('This file is damaged or incomplete, so it cannot be opened.');
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw broken();
  let p = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (p + 46 > buffer.byteLength || view.getUint32(p, true) !== 0x02014b50) throw broken();
    const method = view.getUint16(p + 10, true), packed = view.getUint32(p + 20, true), size = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true), start = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buffer, p + 46, nameLen));
    files.set(name.replace(/^\//, ''), async () => {
      if (size > MAX_PART) throw new Error('This workbook is too large to open here. Export the sheet you need as CSV.');
      const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
      const bytes = new Uint8Array(buffer, from, packed);
      if (method === 0) return new TextDecoder().decode(bytes);
      if (method !== 8) throw broken();
      try { return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); } catch { throw broken(); }
    });
    p += 46 + nameLen + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  return files;
}
