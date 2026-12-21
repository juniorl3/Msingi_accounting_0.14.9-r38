// Turns the printable page shown in the preview window into a real PDF (text stays selectable, pages are A4). Works from the rendered page, so every
// printout (invoices, quotations, purchase orders, report tables, slips) saves as PDF the same way. Offline: only jsPDF, no screenshots.
import { jsPDF } from "jspdf";

const MARGIN = 40, PAGE_W = 595.28, PAGE_H = 841.89, CONTENT_W = PAGE_W - 2 * MARGIN;

/** jsPDF's built-in fonts only know Western European letters; anything else is swapped for something close so the text never turns into junk. */
export function pdfSafe(s: string): string {
  return s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014\u2212]/g, "-").replace(/\u2026/g, "...").replace(/[\u00A0\u202F\u2009]/g, " ")
    .replace(/[^\x09\x0A\x20-\x7E\u00A1-\u00FF\u20AC\u2022\u00B7]/g, "?");
}
const isEl = (n: Node): n is HTMLElement => n.nodeType === 1;
type Run = { text: string; bold: boolean };

export function htmlToPdf(document: Document, title = ""): jsPDF {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const win = document.defaultView as Window;
  let y = MARGIN;
  const need = (h: number) => { if (y + h > PAGE_H - MARGIN) { pdf.addPage(); y = MARGIN; return true; } return false; };
  const font = (bold: boolean, mono: boolean, size: number) => { pdf.setFont(mono ? "courier" : "helvetica", bold ? "bold" : "normal"); pdf.setFontSize(size); };
  const px = (el: Element) => { const f = parseFloat(win.getComputedStyle(el).fontSize); return Number.isFinite(f) ? f * 0.75 : 10; };       // CSS px -> pt
  const isBold = (el: Element) => { const w = win.getComputedStyle(el).fontWeight; return w === "bold" || parseInt(w, 10) >= 600; };
  const align = (el: Element): "left" | "right" | "center" => { const a = win.getComputedStyle(el).textAlign; return a === "right" || a === "end" ? "right" : a === "center" ? "center" : "left"; };

  /** Flattens inline content into runs, turning <br> into newlines. */
  function runs(el: Node, bold: boolean, out: Run[] = []): Run[] {
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) {
        const pre = /^pre/.test(win.getComputedStyle(el as Element).whiteSpace);
        const t = pre ? (n.textContent ?? "").replace(/\r/g, "").replace(/\t/g, "    ") : (n.textContent ?? "").replace(/[ \t\r\n]+/g, " ");
        if (t) out.push({ text: t, bold });
      }
      else if (isEl(n)) {
        if (n.tagName === "BR") out.push({ text: "\n", bold });
        else if (["STYLE", "SCRIPT", "TITLE"].includes(n.tagName)) continue;
        else runs(n, bold || isBold(n), out);
      }
    }
    return out;
  }
  /** Wraps runs into lines of words that fit `width`, keeping bold per word. */
  function wrap(rs: Run[], width: number, size: number, mono: boolean): Run[][] {
    const lines: Run[][] = [[]]; let cur = 0;
    for (const r of rs) {
      const parts = pdfSafe(r.text).split(/(\n| )/);
      for (const w of parts) {
        if (w === "") continue;
        if (w === "\n") { lines.push([]); cur = 0; continue; }
        font(r.bold, mono, size); const wd = pdf.getTextWidth(w);
        if (w === " " && cur === 0) continue;
        if (cur + wd > width && w !== " " && cur > 0) { lines.push([]); cur = 0; }
        lines[lines.length - 1].push({ text: w, bold: r.bold }); cur += wd;
      }
    }
    const merge = (l: Run[]) => l.reduce<Run[]>((a, r) => { const p = a[a.length - 1]; if (p && p.bold === r.bold) p.text += r.text; else a.push({ ...r }); return a; }, []);
    return lines.map(l => { while (l.length && l[l.length - 1].text === " ") l.pop(); return merge(l); }).filter((l, i, a) => l.length || (i > 0 && i < a.length - 1));
  }
  function drawLine(line: Run[], x: number, width: number, size: number, mono: boolean, a: "left" | "right" | "center") {
    let total = 0; for (const r of line) { font(r.bold, mono, size); total += pdf.getTextWidth(r.text); }
    let cx = a === "right" ? x + width - total : a === "center" ? x + (width - total) / 2 : x;
    for (const r of line) { font(r.bold, mono, size); pdf.text(r.text, cx, y); cx += pdf.getTextWidth(r.text); }
  }
  function paragraph(el: Element, opts: { size?: number; bold?: boolean; mono?: boolean; gap?: number } = {}) {
    const size = opts.size ?? px(el), mono = opts.mono ?? /mono|courier/i.test(win.getComputedStyle(el).fontFamily), a = align(el);
    const lines = wrap(runs(el, opts.bold ?? isBold(el)), CONTENT_W, size, mono), lh = size * 1.35;
    for (const l of lines) { need(lh); y += lh * 0.8; drawLine(l, MARGIN, CONTENT_W, size, mono, a); y += lh * 0.2; }
    if (lines.length) y += opts.gap ?? size * 0.5;
  }
  function table(t: HTMLTableElement) {
    const rows = Array.from(t.rows).map(r => Array.from(r.cells));
    if (!rows.length) return;
    const nCols = Math.max(...rows.map(r => r.length)), size = Math.min(px(t.rows[0].cells[0] ?? t), 10) || 9, pad = 4;
    // column widths: share the page in proportion to the longest text in each column (bounded), numbers never squeezed below their own width
    const want = Array.from({ length: nCols }, (_, c) => { let m = 0; for (const r of rows) { const cell = r[c]; if (cell) { font(true, false, size); m = Math.max(m, pdf.getTextWidth(pdfSafe(cell.textContent ?? "").trim()) + 2 * pad); } } return m; });
    const minW = want.map((w, c) => c === 0 ? Math.min(w, 70) : Math.min(w, 120));
    let widths = want.slice(); const sum = widths.reduce((a, b) => a + b, 0);
    if (sum > CONTENT_W) { const slack = want.map((w, i) => w - minW[i]), totalSlack = slack.reduce((a, b) => a + b, 0), over = sum - CONTENT_W; widths = want.map((w, i) => w - (totalSlack ? (slack[i] / totalSlack) * over : 0)); }
    else { const extra = (CONTENT_W - sum); widths[0] += extra; }       // spare room goes to the first (text) column
    const head = t.tHead?.rows[0] ? Array.from(t.tHead.rows[0].cells) : null;
    const drawRow = (cells: HTMLTableCellElement[], isHead: boolean) => {
      const wrapped = cells.map((c, i) => wrap(runs(c, isHead || isBold(c)), widths[i] - 2 * pad, size, false));
      const lh = size * 1.3, h = Math.max(1, ...wrapped.map(w => w.length)) * lh + 2 * pad;
      if (need(h) && head && !isHead) drawRow(head, true);
      let x = MARGIN; const top = y;
      cells.forEach((c, i) => { const a = align(c); let yy = top + pad; for (const l of wrapped[i]) { y = yy + lh * 0.8; drawLine(l, x + pad, widths[i] - 2 * pad, size, false, a); yy += lh; } x += widths[i]; });
      y = top + h; pdf.setDrawColor(isHead ? 90 : 190); pdf.setLineWidth(isHead ? 0.8 : 0.4); pdf.line(MARGIN, y, MARGIN + CONTENT_W, y);
    };
    if (head) drawRow(head, true);
    for (const r of Array.from(t.tBodies).flatMap(b => Array.from(b.rows))) drawRow(Array.from(r.cells), false);
    for (const r of Array.from(t.tFoot?.rows ?? [])) drawRow(Array.from(r.cells), false);
    y += 8;
  }
  function block(el: Element) {
    const tag = el.tagName;
    if (["STYLE", "SCRIPT", "TITLE", "META", "HEAD"].includes(tag)) return;
    if (tag === "TABLE") { table(el as HTMLTableElement); return; }
    if (/^H[1-6]$/.test(tag)) { y += 4; paragraph(el, { bold: true, gap: px(el) * 0.6 }); return; }
    if (tag === "HR") { need(10); pdf.setDrawColor(190); pdf.line(MARGIN, y + 4, MARGIN + CONTENT_W, y + 4); y += 10; return; }
    const hasBlockKids = Array.from(el.children).some(c => ["TABLE", "P", "DIV", "UL", "OL", "PRE", "SECTION", "HR"].includes(c.tagName) || /^H[1-6]$/.test(c.tagName));
    if (hasBlockKids) {
      // text sitting between block children is kept as its own paragraph
      let pending: Node[] = [];
      const flush = () => { if (!pending.length) return; const d = document.createElement("div"); pending.forEach(n => d.appendChild(n.cloneNode(true))); if ((d.textContent ?? "").trim()) { document.body.appendChild(d); paragraph(d, { size: px(el) }); d.remove(); } pending = []; };
      for (const n of Array.from(el.childNodes)) { if (isEl(n) && ["TABLE", "P", "DIV", "UL", "OL", "PRE", "SECTION", "HR"].includes(n.tagName) || isEl(n) && /^H[1-6]$/.test(n.tagName)) { flush(); block(n); } else pending.push(n); }
      flush(); return;
    }
    if (tag === "LI") { paragraph(el, { gap: 2 }); return; }
    if (tag === "PRE") { paragraph(el, { mono: true, gap: 4 }); return; }
    if ((el.textContent ?? "").trim()) paragraph(el);
  }
  block(document.body);
  if (title) pdf.setProperties({ title: pdfSafe(title) });
  return pdf;
}
