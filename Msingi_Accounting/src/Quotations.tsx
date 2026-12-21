import { useEffect, useState } from "react";
import { Plus, Printer, Search } from "lucide-react";
import { Modal } from "./Receivables";
import StockLines, { useStockCalc } from "./StockLines";
import DateField from "./DateField";
import { showPrintPreview } from "./printPreview";
import { docHtml, quotationDoc } from "./docPrint";
import { getQuotationForPrint } from "./docPrintDb";
import { addDays, getParties, localDate } from "./parties";
import type { Party } from "./parties";
import { listItems } from "./itemsDb";
import type { Item } from "./itemsDb";
import { fmtQty } from "./itemsCalc";
import { fiscalPreflight, fiscaliseAfterSale } from "./fiscalHybrid";
import { convertToInvoice, createQuotation, getQuotation, listQuotations, resetInterruptedConversion, setQuotationStatus, updateQuotation } from "./quotesDb";
import type { Quotation } from "./quotesDb";
import { CAN_CONVERT, CAN_EDIT, NEXT_STATUS, QUOTE_STATUS_LABEL, QUOTE_VALID_DAYS, effectiveStatus, priceText } from "./quotesCalc";
import type { LineRow, QuoteStatus } from "./quotesCalc";
import type { VatPrefs } from "./business";

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
type Props = { money: (n: number) => string; onNotice: (m: string) => void; onChanged: () => Promise<void>; vatPrefs: VatPrefs; user: { id: number; name: string } };
const ACTION_LABEL: Record<QuoteStatus, string> = { draft: "Back to draft", sent: "Mark as sent", accepted: "Mark as accepted", declined: "Mark as declined", cancelled: "Cancel quotation", converting: "", converted: "" };

export default function Quotations(p: Props) {
  const [rows, setRows] = useState<Quotation[]>([]), [q, setQ] = useState(""), [status, setStatus] = useState("all"), [editing, setEditing] = useState<number | "new" | null>(null), [open, setOpen] = useState<number | null>(null), [v, setV] = useState(0);
  const today = localDate();
  useEffect(() => { listQuotations().then(setRows).catch(e => p.onNotice(msg(e))); }, [v]);
  const shown = rows.filter(r => (status === "all" || effectiveStatus(r.status, r.valid_until, today) === status) && (!q.trim() || `${r.number} ${r.customer}`.toLowerCase().includes(q.trim().toLowerCase())));
  const reload = async () => { setV(x => x + 1); await p.onChanged(); };
  async function print(id: number) { try { const { quote, seller } = await getQuotationForPrint(id); showPrintPreview(quote.number, docHtml(quotationDoc(quote, seller, p.money, p.user.name))); } catch (e) { p.onNotice(msg(e)); } }
  return <section className="panel">
    <div className="panel-head"><div><span className="eyebrow">RECEIVABLES</span><h2>Quotations</h2></div><button className="primary" onClick={() => setEditing("new")}><Plus size={16} /> New quotation</button></div>
    <div className="toolbar" style={{ display: "flex", gap: 8, margin: "8px 0" }}>
      <label style={{ flex: 1 }}><span className="sr-only">Search</span><span style={{ position: "relative", display: "block" }}><Search size={14} style={{ position: "absolute", left: 8, top: 11 }} /><input style={{ paddingLeft: 28 }} value={q} onChange={e => setQ(e.target.value)} placeholder="Search by number or customer" /></span></label>
      <select aria-label="Status" value={status} onChange={e => setStatus(e.target.value)}><option value="all">All</option>{(["draft", "sent", "accepted", "declined", "expired", "converted", "cancelled"] as const).map(s => <option key={s} value={s}>{QUOTE_STATUS_LABEL[s]}</option>)}</select>
    </div>
    <div className="table-wrap"><table><thead><tr><th>NUMBER</th><th>CUSTOMER</th><th>DATE</th><th>VALID UNTIL</th><th className="right">TOTAL</th><th>STATUS</th><th /></tr></thead><tbody>
      {shown.map(r => { const s = effectiveStatus(r.status, r.valid_until, today); return <tr key={r.id}><td><button className="text-button journal-link" onClick={() => setOpen(r.id)}>{r.number}</button></td><td>{r.customer}</td><td>{r.quote_date}</td><td>{r.valid_until}</td><td className="right">{p.money(r.total_tzs)}</td><td>{QUOTE_STATUS_LABEL[s]}{r.converted_invoices ? ` · ${r.converted_invoices}` : ""}</td><td><button className="icon-button" aria-label={`Print ${r.number}`} onClick={() => void print(r.id)}><Printer size={15} /></button></td></tr>; })}
      {!shown.length && <tr><td colSpan={7} className="empty">{rows.length ? "Nothing matches." : "No quotations yet. Click New quotation to make one from your stock items."}</td></tr>}
    </tbody></table></div>
    {editing !== null && <QuoteForm {...p} id={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await reload(); }} />}
    {open !== null && <QuoteDetail {...p} id={open} onClose={() => setOpen(null)} onChanged={reload} onEdit={() => { setEditing(open); setOpen(null); }} onPrint={() => void print(open)} />}
  </section>;
}

function QuoteForm({ id, money, onNotice, vatPrefs, user, onClose, onSaved }: Props & { id: number | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [parties, setParties] = useState<Party[]>([]), [items, setItems] = useState<Item[]>([]), [busy, setBusy] = useState(false), [loaded, setLoaded] = useState(id === null);
  const [f, setF] = useState({ customerId: "", quoteDate: localDate(), validUntil: localDate(QUOTE_VALID_DAYS), note: "" });
  const [rows, setRows] = useState<LineRow[]>([]);
  const vat = { registered: vatPrefs.vatRegistered, rate: vatPrefs.rate };
  const calc = useStockCalc(rows, items, vat);
  useEffect(() => {
    (async () => {
      const [ps, its] = await Promise.all([getParties("customer"), listItems(false)]);
      setParties(ps); setItems(its);
      if (id !== null) { const g = await getQuotation(id); if (g) { setF({ customerId: String(g.quotation.customer_id), quoteDate: g.quotation.quote_date, validUntil: g.quotation.valid_until, note: g.quotation.note }); setRows(g.lines.map(l => ({ itemId: l.item_id, qty: fmtQty(l.qty_milli), price: priceText(l.unit_price_cents) }))); } }
      else if (ps.length) setF(x => ({ ...x, customerId: String(ps[0].id) }));
      setLoaded(true);
    })().catch(e => onNotice(msg(e)));
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (calc.error) { onNotice(calc.error); return; } setBusy(true);
    try {
      const input = { customerId: Number(f.customerId), quoteDate: f.quoteDate, validUntil: f.validUntil, note: f.note, lines: calc.lines, vat, actorId: user.id };
      if (id === null) { const r = await createQuotation(input); onNotice(`${r.number} saved. Print it or mark it as sent when you give it to the customer.`); } else { await updateQuotation(id, input); onNotice("Quotation updated."); }
      await onSaved();
    } catch (err) { onNotice(msg(err)); }
    setBusy(false);
  }
  return <Modal wide eyebrow="NO LEDGER OR STOCK EFFECT" title={id === null ? "New quotation" : "Edit quotation"} onClose={onClose}>
    {loaded && !parties.length ? <div className="note"><b>No customers yet</b><span>Add a customer first (under Customers), then come back.</span></div> :
      !loaded ? <div className="empty">Loading…</div> :
      <form onSubmit={save}>
        <label>Customer<select value={f.customerId} onChange={e => setF({ ...f, customerId: e.target.value })}>{parties.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <div className="two-col" style={{ gridTemplateColumns: "1fr 1fr" }}><label>Quotation date<DateField type="date" value={f.quoteDate} onChange={e => setF({ ...f, quoteDate: e.target.value })} required /></label><label>Valid until<DateField type="date" value={f.validUntil} onChange={e => setF({ ...f, validUntil: e.target.value })} required /></label></div>
        <StockLines items={items} rows={rows} setRows={setRows} vat={vat} money={money} calc={calc} />
        <label>Note for the customer (optional)<input value={f.note} maxLength={500} onChange={e => setF({ ...f, note: e.target.value })} placeholder="e.g. Delivery within 3 days of order" /></label>
        <div className="note"><span>VAT follows each item’s setting and your VAT settings. Prices come from the item list and can be changed for this quotation.</span></div>
        <button className="primary submit" disabled={busy || !!calc.error}>{id === null ? "Save quotation" : "Save changes"}</button>
      </form>}
  </Modal>;
}

function QuoteDetail({ id, money, onNotice, onChanged, vatPrefs, user, onClose, onEdit, onPrint }: Props & { id: number; onClose: () => void; onEdit: () => void; onPrint: () => void }) {
  const [g, setG] = useState<Awaited<ReturnType<typeof getQuotation>>>(null), [busy, setBusy] = useState(false), [v, setV] = useState(0);
  const [inv, setInv] = useState({ date: localDate(), due: localDate(30) }), [confirm, setConfirm] = useState(false);
  useEffect(() => { getQuotation(id).then(setG).catch(e => onNotice(msg(e))); }, [id, v]);
  if (!g) return <Modal eyebrow="QUOTATION" title="Quotation" onClose={onClose}><div className="empty">Loading…</div></Modal>;
  const { quotation: q, lines } = g, today = localDate(), eff = effectiveStatus(q.status, q.valid_until, today);
  const expired = eff === "expired";
  const run = async (fn: () => Promise<void>, done?: string) => { setBusy(true); try { await fn(); if (done) onNotice(done); setV(x => x + 1); await onChanged(); } catch (e) { onNotice(msg(e)); } setBusy(false); };
  async function convert() {
    setBusy(true);
    try {
      const gate = await fiscalPreflight();
      if (!gate.allowed) { onNotice(gate.reason); setBusy(false); return; }
      const r = await convertToInvoice({ id, invoiceDate: inv.date, dueDate: inv.due, today, vat: { registered: vatPrefs.vatRegistered, rate: vatPrefs.rate }, actor: { userId: user.id } });
      await fiscaliseAfterSale(r.eventId, user.id);
      onNotice(`${r.quotationNumber} invoiced as ${r.invoices.join(", ")} (${money(r.total)}). Stock has been taken off.`); setConfirm(false); setV(x => x + 1); await onChanged();
    } catch (e) { onNotice(msg(e)); setConfirm(false); setV(x => x + 1); }
    setBusy(false);
  }
  return <Modal wide eyebrow={QUOTE_STATUS_LABEL[eff].toUpperCase()} title={q.number} onClose={onClose}>
    <p style={{ margin: "0 0 8px" }}><b>{q.customer}</b> · dated {q.quote_date} · valid until {q.valid_until}{expired ? " (expired)" : ""}</p>
    <div className="table-wrap"><table><thead><tr><th>ITEM</th><th className="right">QTY</th><th className="right">UNIT PRICE</th><th className="right">VALUE</th></tr></thead><tbody>
      {lines.map(l => <tr key={l.position}><td>{l.name}</td><td className="right">{fmtQty(l.qty_milli)} {l.unit}</td><td className="right">{money(l.qty_milli ? Math.round((l.net_tzs * 1000) / l.qty_milli) : l.net_tzs)}</td><td className="right">{money(l.net_tzs)}</td></tr>)}
    </tbody></table></div>
    <div style={{ textAlign: "right", fontSize: 13, margin: "8px 0" }}><div>Subtotal (before VAT): {money(q.net_tzs)}</div>{!!q.vat_registered && <div>VAT: {money(q.vat_tzs)}</div>}<b>Total: {money(q.total_tzs)}</b></div>
    {q.note && <p><small>Note: {q.note}</small></p>}
    {q.status === "converted" && <div className="note"><b>Invoiced</b><span>Invoice {q.converted_invoices} (sale {q.converted_ref}) on {q.converted_at}. Find it under Sales invoices.</span></div>}
    {q.status === "converting" && <div className="note" style={{ borderColor: "#e8b4ac" }}><b>Conversion was interrupted</b><span>Check Sales invoices for an invoice with reference {q.number}. If there is none, put this quotation back so you can try again.</span><button className="secondary" disabled={busy} onClick={() => void run(() => resetInterruptedConversion(id, user.id), "Quotation put back.")}>Put back</button></div>}
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "10px 0" }}>
      <button className="secondary" onClick={onPrint}><Printer size={14} /> Print quotation</button>
      {CAN_EDIT.includes(q.status) && <button className="secondary" onClick={onEdit}>Edit</button>}
      {NEXT_STATUS[q.status].map(s => <button key={s} className="secondary" disabled={busy} onClick={() => void run(() => setQuotationStatus(id, s, user.id), `${q.number}: ${QUOTE_STATUS_LABEL[s].toLowerCase()}.`)}>{ACTION_LABEL[s]}</button>)}
    </div>
    {CAN_CONVERT.includes(q.status) && (expired ? <div className="note" style={{ borderColor: "#ead9ae" }}><b>Expired</b><span>Edit the valid-until date to extend it, or mark it accepted if the customer agreed in time, then you can invoice it.</span></div> :
      !confirm ? <button className="primary" disabled={busy} onClick={() => setConfirm(true)}>Convert to invoice…</button> :
      <div className="note"><b>Create the invoice</b><span>This posts a credit invoice to the ledger and takes the stock off at average cost. It cannot be undone except by cancelling the invoice.</span>
        <div className="two-col" style={{ gridTemplateColumns: "1fr 1fr" }}><label>Invoice date<DateField type="date" value={inv.date} onChange={e => setInv({ ...inv, date: e.target.value })} /></label><label>Due date<DateField type="date" value={inv.due} onChange={e => setInv({ ...inv, due: e.target.value })} /></label></div>
        <div style={{ display: "flex", gap: 8 }}><button className="primary" disabled={busy} onClick={() => void convert()}>Post invoice</button><button className="secondary" disabled={busy} onClick={() => setConfirm(false)}>Not now</button></div></div>)}
  </Modal>;
}
