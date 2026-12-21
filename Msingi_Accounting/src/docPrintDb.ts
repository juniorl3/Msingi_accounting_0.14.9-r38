// Fetches what an invoice needs in order to be printed. Read-only.
import { db } from "./db";
import { getDocumentLines, getDocuments } from "./parties";
import { allocateNet } from "./docLines";
import { getReceiptBusiness } from "./receiptDb";
import { fmtQty } from "./itemsCalc";
import { invoiceLinesFor } from "./docPrint";
import type { InvoiceLine, InvoicePrintInput, InvoiceSeller, QuotePrintInput } from "./docPrint";
import { getQuotation } from "./quotesDb";
import type { DocRow } from "./partyLogic";

const TREATMENT_NOTE: Record<string, string> = { zero: " (zero-rated)", exempt: " (exempt)" };

/** The lines of one ledger document: items sold on a credit sale, or the lines typed on a manual invoice, or the description as one line. */
async function linesOf(doc: DocRow): Promise<InvoiceLine[]> {
  const d = await db();
  // A credit sale links its stock event to the invoice's ledger entry.
  const rows = await d.select<Array<{ name: string; unit: string; kind: string; vat_treatment: string; price_includes_vat: number; qty_milli: number; net_tzs: number }>>(
    `SELECT i.name,i.unit,i.kind,i.vat_treatment,i.price_includes_vat,l.qty_milli,l.net_tzs
       FROM stock_event_links k JOIN stock_events e ON e.id=k.event_id AND e.kind='sale' AND e.voided=0
       JOIN sale_lines l ON l.event_id=e.id JOIN items i ON i.id=l.item_id
      WHERE k.journal_entry_id=? ORDER BY l.id`, [doc.journal_entry_id]);
  const fromSale = invoiceLinesFor(doc, rows, fmtQty);
  if (fromSale.length) return fromSale;
  const own = await getDocumentLines(doc.id);   // shown net of VAT, adding up exactly to the document's net
  if (own.length) {
    const nets = allocateNet(own.map(l => l.amount_tzs), doc.net_tzs);
    return own.map((l, i) => ({ name: l.description, qtyText: fmtQty(l.qty_milli), unitPrice: l.qty_milli ? Math.round((nets[i] * 1000) / l.qty_milli) : nets[i], net: nets[i] }));
  }
  return [];
}

/**
 * An invoice with lines of different VAT treatments is stored as several documents that share a group reference. Printing any one of them prints
 * the whole invoice: every line, summed totals, and the document numbers together.
 */
export async function getInvoiceForPrint(documentId: number): Promise<{ invoice: InvoicePrintInput; seller: InvoiceSeller }> {
  const first = (await getDocuments({ id: documentId }))[0];
  if (!first || first.doc_type !== "invoice") throw new Error("Invoice not found.");
  const docs = first.group_ref
    ? (await getDocuments({ docType: "invoice", partyId: first.party_id })).filter(x => x.group_ref === first.group_ref).sort((a, b) => a.id - b.id)
    : [first];
  const live = docs.filter(x => x.status !== "void"), used = live.length ? live : docs;
  const mixed = new Set(used.map(x => x.vat_treatment)).size > 1;
  let lines: InvoiceLine[] = [];
  for (const x of used) { const ls = await linesOf(x); lines = lines.concat(ls.length ? ls.map(l => ({ ...l, name: l.name + (mixed ? TREATMENT_NOTE[x.vat_treatment] ?? "" : "") })) : [{ name: x.description + (mixed ? TREATMENT_NOTE[x.vat_treatment] ?? "" : ""), qtyText: "1", unitPrice: x.net_tzs, net: x.net_tzs }]); }
  const sum = (f: (x: DocRow) => number) => used.reduce((s, x) => s + f(x), 0);
  const b = await getReceiptBusiness();
  return {
    invoice: {
      number: docs.map(x => x.number).join(", "), customerName: first.party_name, docDate: first.doc_date, dueDate: first.due_date,
      description: first.description, net: sum(x => x.net_tzs), vat: sum(x => x.vat_tzs), total: sum(x => x.total_tzs), paid: sum(x => x.paid_tzs), outstanding: sum(x => x.outstanding_tzs),
      vatRate: first.vat_rate, vatTreatment: mixed ? "mixed" : first.vat_treatment, status: live.length ? "open" : "void",
      lines,
    },
    seller: { name: b.name, address: b.address, phone: b.phone, tin: b.tin, footer: b.footer },
  };
}

export async function getQuotationForPrint(id: number): Promise<{ quote: QuotePrintInput; seller: InvoiceSeller }> {
  const got = await getQuotation(id);
  if (!got) throw new Error("Quotation not found.");
  const { quotation: q, lines } = got, b = await getReceiptBusiness();
  return {
    quote: {
      number: q.number, customerName: q.customer, quoteDate: q.quote_date, validUntil: q.valid_until, net: q.net_tzs, vat: q.vat_tzs, total: q.total_tzs, vatRegistered: !!q.vat_registered, vatRate: q.vat_rate, note: q.note, status: q.status,
      lines: lines.map(l => ({ name: l.name, qtyText: `${fmtQty(l.qty_milli)}${l.unit ? " " + l.unit : ""}`, unitPrice: l.qty_milli ? Math.round((l.net_tzs * 1000) / l.qty_milli) : l.net_tzs, net: l.net_tzs })),
    },
    seller: { name: b.name, address: b.address, phone: b.phone, tin: b.tin, footer: b.footer },
  };
}
