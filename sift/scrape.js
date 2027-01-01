// Runs inside the page the user asked about. Must be fully self-contained.
export function scrapeTables() {
  const MAX_ROWS = 20000;
  const shown = (el) => el.getClientRects().length > 0;
  const text = (el) => {
    const copy = el.cloneNode(true);
    copy.querySelectorAll('script,style,sup.reference,.sortkey,[hidden]').forEach((n) => n.remove());
    copy.querySelectorAll('br').forEach((n) => n.replaceWith(' '));
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };
  const grid = (rows, cellsOf) => {
    const out = [], carry = [];
    for (const row of rows.slice(0, MAX_ROWS)) {
      const line = []; let c = 0;
      const fill = () => { while (carry[c]?.left > 0) { line[c] = carry[c].value; carry[c].left--; c++; } };
      for (const cell of cellsOf(row)) {
        fill();
        const v = text(cell), cs = Math.min(cell.colSpan || 1, 50), rs = cell.rowSpan || 1;
        for (let k = 0; k < cs; k++) { line[c] = v; carry[c] = { value: v, left: rs - 1 }; c++; }
      }
      fill();
      out.push(Array.from(line, (v) => v ?? ''));
    }
    return out;
  };
  const found = [];
  const add = (el, rows, title) => {
    const width = Math.max(0, ...rows.slice(0, 200).map((r) => r.length));
    if (rows.length >= 3 && width >= 2) found.push({ rows, width, title: (title || '').slice(0, 90) });
  };
  const heading = (el) => {
    for (let n = el, hops = 0; n && hops < 8; n = n.parentElement, hops++)
      for (let p = n.previousElementSibling, k = 0; p && k < 12; p = p.previousElementSibling, k++) {
        const h = p.matches('h1,h2,h3,h4,h5') ? p : [...p.querySelectorAll('h1,h2,h3,h4,h5')].at(-1);
        if (h) return text(h).replace(/\[edit\]$/i, '');
      }
    return '';
  };
  for (const t of document.querySelectorAll('table')) {
    if (!shown(t) || t.querySelector('table')) continue;
    add(t, grid([...t.rows], (r) => [...r.cells]), (t.caption && text(t.caption)) || t.getAttribute('aria-label') || heading(t));
  }
  for (const t of document.querySelectorAll('[role=table],[role=grid],[role=treegrid]')) {
    if (t.tagName === 'TABLE' || !shown(t) || t.querySelector('table')) continue;
    const rows = [...t.querySelectorAll('[role=row]')];
    add(t, grid(rows, (r) => [...r.querySelectorAll('[role=cell],[role=gridcell],[role=columnheader],[role=rowheader]')]), t.getAttribute('aria-label') || heading(t));
  }
  found.sort((a, b) => b.rows.length * b.width - a.rows.length * a.width);
  return { page: document.title, tables: found.slice(0, 30) };
}
