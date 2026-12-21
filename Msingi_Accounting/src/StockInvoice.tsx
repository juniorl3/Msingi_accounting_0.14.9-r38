import { useEffect, useState } from "react";
import StockLines, { useStockCalc } from "./StockLines";
import DateField from "./DateField";
import { getParties, localDate } from "./parties";
import type { Party } from "./parties";
import { listItems, sellStock } from "./itemsDb";
import type { Item } from "./itemsDb";
import { fiscalPreflight, fiscaliseAfterSale } from "./fiscalHybrid";
import type { LineRow } from "./quotesCalc";
import type { VatPrefs } from "./business";

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A customer invoice built from catalogue items: stock comes off at average cost, cost of goods sold is posted, and the invoice prints its items. */
export default function StockInvoice({ money, onNotice, vatPrefs, user, onPosted }: { money: (n: number) => string; onNotice: (m: string) => void; vatPrefs: VatPrefs; user: { id: number }; onPosted: () => Promise<void> }) {
  const [parties, setParties] = useState<Party[]>([]), [items, setItems] = useState<Item[]>([]), [busy, setBusy] = useState(false), [rows, setRows] = useState<LineRow[]>([]);
  const [f, setF] = useState({ customerId: "", date: localDate(), due: localDate(30) });
  const vat = { registered: vatPrefs.vatRegistered, rate: vatPrefs.rate };
  const calc = useStockCalc(rows, items, vat);
  useEffect(() => { Promise.all([getParties("customer"), listItems(false)]).then(([ps, its]) => { setParties(ps); setItems(its); if (ps.length) setF(x => ({ ...x, customerId: String(ps[0].id) })); }).catch(e => onNotice(msg(e))); }, []);
  if (!parties.length) return <div className="note"><b>No customers yet</b><span>Add a customer first (under Customers), then come back to create the invoice.</span></div>;
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (calc.error || calc.short.length) return; setBusy(true);
    try {
      const gate = await fiscalPreflight();
      if (!gate.allowed) { onNotice(gate.reason); setBusy(false); return; }
      const r = await sellStock({ date: f.date, customerId: Number(f.customerId), dueDate: f.due, vat, actor: { userId: user.id }, lines: calc.lines.map(l => ({ itemId: l.itemId, qtyMilli: l.qtyMilli, unitPrice: l.unitPriceCents / 100 })) });
      await fiscaliseAfterSale(r.eventId, user.id);
      onNotice(`${r.invoices.join(" + ")} posted: ${money(r.total)}.${r.cogs ? ` Stock taken off at cost ${money(r.cogs)}.` : ""}`);
      await onPosted();
    } catch (err) { onNotice(msg(err)); }
    setBusy(false);
  }
  return <form onSubmit={save}>
    <label>Customer<select value={f.customerId} onChange={e => setF({ ...f, customerId: e.target.value })}>{parties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <div className="two-col" style={{ gridTemplateColumns: "1fr 1fr" }}><label>Invoice date<DateField type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} required /></label><label>Due date<DateField type="date" value={f.due} onChange={e => setF({ ...f, due: e.target.value })} required /></label></div>
    <StockLines items={items} rows={rows} setRows={setRows} vat={vat} money={money} calc={calc} stockWarning="block" />
    <div className="note"><b>What will be posted</b><span>A credit invoice per VAT treatment, stock out at average cost, and cost of goods sold. Prices and VAT come from each item; the price can be changed for this invoice.</span></div>
    <button className="primary submit" disabled={busy || !!calc.error || calc.short.length > 0}>Post invoice to ledger</button>
  </form>;
}
