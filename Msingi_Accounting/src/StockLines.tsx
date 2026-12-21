import { useMemo, useState } from "react";
import { fmtQty } from "./itemsCalc";
import { MAX_QUOTE_LINES, newRow, pricedAmount, pricedLines, quoteTotals } from "./quotesCalc";
import type { ItemLite, LineRow } from "./quotesCalc";
import type { Item } from "./itemsDb";

export type StockVat = { registered: boolean; rate: number };
const lite = (i: Item): ItemLite => ({ id: i.id, name: i.name, unit: i.unit, kind: i.kind, price_tzs: i.price_tzs, price_includes_vat: i.price_includes_vat, vat_treatment: i.vat_treatment });

/** Works out lines, totals and the first problem from what has been typed. Shared by quotations and invoices from stock. */
export function useStockCalc(rows: LineRow[], items: Item[], vat: StockVat) {
  return useMemo(() => {
    const byId = new Map(items.map(i => [i.id, lite(i)]));
    const r = pricedLines(rows, byId);
    const totals = r.error ? null : quoteTotals(r.lines, vat.registered, vat.rate);
    // short stock: total asked for per stock item, against what is on hand
    const asked = new Map<number, number>();
    for (const l of r.lines) if (l.kind === "stock") asked.set(l.itemId, (asked.get(l.itemId) ?? 0) + l.qtyMilli);
    const short = [...asked].filter(([id, q]) => q > (items.find(i => i.id === id)?.qty_milli ?? 0)).map(([id, q]) => ({ name: items.find(i => i.id === id)?.name ?? "", asked: q, have: items.find(i => i.id === id)?.qty_milli ?? 0 }));
    return { ...r, totals, short };
  }, [rows, items, vat.registered, vat.rate]);
}

type Props = { items: Item[]; rows: LineRow[]; setRows: (r: LineRow[]) => void; vat: StockVat; money: (n: number) => string; calc: ReturnType<typeof useStockCalc>; stockWarning?: "warn" | "block" };

export default function StockLines({ items, rows, setRows, vat, money, calc, stockWarning = "warn" }: Props) {
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const matches = term ? items.filter(i => i.name.toLowerCase().includes(term) || i.code.toLowerCase().includes(term) || (i.barcode ?? "").toLowerCase() === term).slice(0, 8) : [];
  const add = (it: Item) => {
    if (rows.length >= MAX_QUOTE_LINES) return;
    const at = rows.findIndex(r => r.itemId === it.id);
    // the same item again adds one to its quantity instead of a second line
    setRows(at >= 0 ? rows.map((r, i) => i === at ? { ...r, qty: String((Number(r.qty) || 0) + 1) } : r) : [...rows, newRow(lite(it))]);
    setQ("");
  };
  const exact = term ? items.find(i => i.code.toLowerCase() === term || (i.barcode ?? "").toLowerCase() === term) : undefined;
  const patch = (i: number, p: Partial<LineRow>) => setRows(rows.map((r, j) => j === i ? { ...r, ...p } : r));
  const byId = new Map(items.map(i => [i.id, i]));
  const unitOf = (r: LineRow) => byId.get(r.itemId)?.unit ?? "";
  return <div>
    <label>Add an item<input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); const pick = exact ?? (matches.length === 1 ? matches[0] : undefined); if (pick) add(pick); } }} placeholder="Type a name, code or scan a barcode" autoComplete="off" /></label>
    {term && <div className="table-wrap" style={{ maxHeight: 190, overflow: "auto", marginBottom: 8 }}>
      {matches.length ? <table><tbody>{matches.map(i => <tr key={i.id}><td><button type="button" className="text-button" onClick={() => add(i)}>{i.name}</button> <small>{i.code}</small></td><td className="right">{money(i.price_tzs)}</td><td className="right">{i.kind === "stock" ? `${fmtQty(i.qty_milli)} ${i.unit} in stock` : "Service"}</td></tr>)}</tbody></table> : <div className="empty" style={{ padding: 8 }}>No item matches “{q}”.</div>}
    </div>}
    {rows.length === 0 && <div className="note" style={{ marginBottom: 8 }}><b>No items yet</b><span>Search above and pick an item. Its price comes from the item list, and you can change it for this document.</span></div>}
    {rows.map((r, i) => {
      const it = byId.get(r.itemId), line = calc.lines[i], hand = it?.kind === "stock" ? it.qty_milli : null;
      return <div key={r.itemId} style={{ borderBottom: "1px solid #e5e9ef", paddingBottom: 6, marginBottom: 6 }}>
        <div className="two-col" style={{ gridTemplateColumns: "1fr 80px 110px 100px 28px", alignItems: "end", gap: 6 }}>
          <div style={{ paddingBottom: 9 }}><b style={{ fontSize: 13 }}>{it?.name ?? "Removed item"}</b>{hand !== null && <small style={{ display: "block" }}>{fmtQty(hand)} {it?.unit} in stock</small>}</div>
          <label><span className="sr-only">Quantity of {it?.name}</span><input inputMode="decimal" value={r.qty} onChange={e => patch(i, { qty: e.target.value })} aria-label={`Quantity of ${it?.name}`} placeholder={unitOf(r) || "Qty"} /></label>
          <label><span className="sr-only">Unit price of {it?.name}</span><input inputMode="decimal" value={r.price} onChange={e => patch(i, { price: e.target.value })} aria-label={`Unit price of ${it?.name}`} /></label>
          <div style={{ textAlign: "right", paddingBottom: 9, fontSize: 12.5 }}>{line ? pricedAmount(line).toLocaleString("en-US") : ""}</div>
          <button type="button" className="icon-button" aria-label={`Remove ${it?.name}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button>
        </div>
      </div>;
    })}
    {calc.error && rows.length > 0 && <div className="note" style={{ borderColor: "#e8b4ac" }} role="alert"><b>Check this line</b><span>{calc.error}</span></div>}
    {calc.short.length > 0 && <div className="note" style={{ borderColor: stockWarning === "block" ? "#e8b4ac" : "#ead9ae" }} role="status"><b>{stockWarning === "block" ? "Not enough stock" : "Stock is short today"}</b><span>{calc.short.map(s => `${s.name}: ${fmtQty(s.asked)} asked, ${fmtQty(s.have)} in stock`).join("; ")}.{stockWarning === "block" ? " Receive stock first, or reduce the quantity." : " A quotation does not take stock, but you cannot invoice more than you hold."}</span></div>}
    {calc.totals && <div style={{ textAlign: "right", fontSize: 13, margin: "6px 0 10px" }}>
      <div>Subtotal (before VAT): {money(calc.totals.net)}</div>{vat.registered && <div>VAT: {money(calc.totals.vat)}</div>}<b>Total: {money(calc.totals.gross)}</b>
    </div>}
  </div>;
}
