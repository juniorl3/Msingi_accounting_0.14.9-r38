// One printable layout for business documents (purchase orders and sales invoices), so they always look alike.
// Pure functions only: no database, no window. The screens fetch the data and call showPrintPreview with the result.

export const esc = (t: string) => t.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

export type DocMeta = { label: string; value: string; bold?: boolean };
export type DocTotal = { label: string; value: string; strong?: boolean; suffix?: string };
export type PrintableDoc = {
  heading: string;              // e.g. "PURCHASE ORDER PO-000013"
  number: string;               // used for the page title
  meta: DocMeta[];              // the lines under the heading, in order
  columns: string[];            // first column is text, the rest are right-aligned figures
  rows: string[][];
  totals: DocTotal[];           // right-aligned lines under the table
  note?: string;
};

/** Where goods are delivered, written as "Business name (Warehouse)". The main store is shown as "Business name (Main store)". */
export function deliverToText(businessName: string, locationName: string): string {
  const loc = locationName.trim() || "Main store", biz = businessName.trim();
  return biz ? `${biz} (${loc})` : loc;
}

export function docHtml(d: PrintableDoc): string {
  const head = d.columns.map((c, i) => `<th${i ? ' style="text-align:right"' : ""}>${esc(c)}</th>`).join("");
  const body = d.rows.map(r => `<tr>${r.map((c, i) => `<td${i ? ' style="text-align:right"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("");
  const meta = d.meta.filter(m => m.value.trim()).map(m => `${esc(m.label)}: ${m.bold ? `<b>${esc(m.value)}</b>` : esc(m.value)}`).join("<br>");
  const totals = d.totals.map(t => { const core = `${esc(t.label)}: ${esc(t.value)}`; return `<p style="text-align:right">${t.strong ? `<b>${core}</b>` : core}${t.suffix ? ` ${esc(t.suffix)}` : ""}</p>`; }).join("");
  return `<!doctype html><meta charset="utf-8"><title>${esc(d.number)}</title><style>body{font:13px sans-serif;margin:24px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ccc;padding:6px;text-align:left}h1{font-size:20px}</style>
<h1>${esc(d.heading)}</h1><p>${meta}</p>
<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${totals}${d.note ? d.note.split("\n").filter(x => x.trim()).map((x, i) => `<p>${i === 0 ? "Note: " : ""}${esc(x)}</p>`).join("") : ""}`;
}

// ---------- purchase order ----------
export type PoPrintInput = {
  number: string; supplierName: string; orderDate: string; expectedDate: string; locationName: string; paymentTerms: string;
  createdByName: string; approvedByName: string; note: string; value: number;
  lines: Array<{ name: string; qtyText: string; unitCost: number; value: number }>;
};
export function purchaseOrderDoc(o: PoPrintInput, businessName: string, money: (n: number) => string): PrintableDoc {
  return {
    heading: `PURCHASE ORDER ${o.number}`, number: o.number,
    meta: [
      { label: "Supplier", value: o.supplierName, bold: true }, { label: "Order date", value: o.orderDate }, { label: "Expected delivery", value: o.expectedDate },
      { label: "Deliver to", value: deliverToText(businessName, o.locationName) }, { label: "Payment terms", value: o.paymentTerms },
      { label: "Ordered by", value: o.createdByName }, { label: "Approved by", value: o.approvedByName },
    ],
    columns: ["Item", "Quantity", "Unit cost", "Value"],
    rows: o.lines.map(l => [l.name, l.qtyText, money(l.unitCost), money(l.value)]),
    totals: [{ label: "Total order value", value: money(o.value), strong: true, suffix: "(before VAT)" }],
    note: o.note,
  };
}

// ---------- sales invoice ----------
export type InvoiceLine = { name: string; qtyText: string; unitPrice: number; net: number };
export type InvoicePrintInput = {
  number: string; customerName: string; docDate: string; dueDate: string; description: string;
  net: number; vat: number; total: number; paid: number; outstanding: number; vatRate: number; vatTreatment: string; status: string;
  lines: InvoiceLine[];
};
export type InvoiceSeller = { name: string; address?: string; phone?: string; tin?: string; footer?: string };

/** Whole days from one yyyy-mm-dd date to another; null if either is not a date. */
export function daysBetween(from: string, to: string): number | null {
  const a = Date.parse(from + "T00:00:00Z"), b = Date.parse(to + "T00:00:00Z");
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / 86400000);
}

export function invoiceDoc(inv: InvoicePrintInput, seller: InvoiceSeller, money: (n: number) => string, issuedBy = ""): PrintableDoc {
  const days = daysBetween(inv.docDate, inv.dueDate);
  const terms = days === null ? "" : days <= 0 ? "Due on receipt" : `${days} day${days === 1 ? "" : "s"}`;
  const lines = inv.lines.length ? inv.lines : [{ name: inv.description, qtyText: "1", unitPrice: inv.net, net: inv.net }];
  const vatLabel = inv.vatTreatment === "standard" ? `VAT (${inv.vatRate}%)` : inv.vatTreatment === "zero" ? "VAT (zero-rated)" : inv.vatTreatment === "exempt" ? "VAT (exempt)" : "VAT";
  const void_ = inv.status === "void";
  const totals: DocTotal[] = [{ label: "Subtotal", value: money(inv.net), suffix: "(before VAT)" }];
  if (inv.vatTreatment !== "none" || inv.vat > 0) totals.push({ label: vatLabel, value: money(inv.vat) });
  totals.push({ label: "Total invoice value", value: money(inv.total), strong: true });
  if (!void_) { totals.push({ label: "Paid", value: money(inv.paid) }); totals.push({ label: "Balance due", value: money(inv.outstanding), strong: true }); }
  return {
    heading: `INVOICE ${inv.number}${void_ ? " (CANCELLED)" : ""}`, number: inv.number,
    meta: [
      { label: "From", value: seller.name, bold: true }, { label: "Address", value: seller.address ?? "" }, { label: "Tel", value: seller.phone ?? "" }, { label: "TIN", value: seller.tin ?? "" },
      { label: "Customer", value: inv.customerName, bold: true }, { label: "Invoice date", value: inv.docDate }, { label: "Due date", value: inv.dueDate },
      { label: "Payment terms", value: terms }, { label: "Issued by", value: issuedBy },
    ],
    columns: ["Item", "Quantity", "Unit price", "Value"],
    rows: lines.map(l => [l.name, l.qtyText, money(l.unitPrice), money(l.net)]),
    totals,
    note: seller.footer ?? "",
  };
}

type SaleLineRow = { name: string; unit: string; kind: string; vat_treatment: string; price_includes_vat: number; qty_milli: number; net_tzs: number };
/**
 * Works out which lines of a sale belong to one invoice. A credit sale makes one invoice per VAT group, so the sale's lines are narrowed to
 * the group (income account, VAT treatment, whether prices include VAT) and used only if they add up exactly to the invoice's net amount.
 * Anything that does not add up (a manual invoice, an old sale) returns [], and the invoice prints its description as a single line.
 */
export function invoiceLinesFor(doc: { account_code: string; vat_treatment: string; amount_includes_vat: number; net_tzs: number }, rows: SaleLineRow[], fmtQty: (milli: number) => string): InvoiceLine[] {
  const account = (r: SaleLineRow) => (r.kind === "service" ? "4100" : "4000");
  const sum = (rs: SaleLineRow[]) => rs.reduce((s, r) => s + r.net_tzs, 0);
  const byAccount = rows.filter(r => account(r) === doc.account_code);
  const exact = byAccount.filter(r => r.vat_treatment === doc.vat_treatment && (doc.vat_treatment !== "standard" || !!r.price_includes_vat === !!doc.amount_includes_vat));
  const pick = [exact, byAccount].find(c => c.length > 0 && sum(c) === doc.net_tzs);
  if (!pick) return [];
  return pick.map(r => ({ name: r.name, qtyText: `${fmtQty(r.qty_milli)}${r.unit ? " " + r.unit : ""}`, unitPrice: r.qty_milli ? Math.round((r.net_tzs * 1000) / r.qty_milli) : r.net_tzs, net: r.net_tzs }));
}

export type QuotePrintInput = { number: string; customerName: string; quoteDate: string; validUntil: string; net: number; vat: number; total: number; vatRegistered: boolean; vatRate: number; note: string; status: string; lines: InvoiceLine[] };
/** A quotation is an offer, not a tax invoice: no payment or balance lines, and it says so in the note. */
export function quotationDoc(q: QuotePrintInput, seller: InvoiceSeller, money: (n: number) => string, preparedBy = ""): PrintableDoc {
  const cancelled = q.status === "cancelled" || q.status === "declined";
  const totals: DocTotal[] = [{ label: "Subtotal", value: money(q.net), suffix: "(before VAT)" }];
  if (q.vatRegistered) totals.push({ label: `VAT (${q.vatRate}% where it applies)`, value: money(q.vat) });
  totals.push({ label: "Total quotation value", value: money(q.total), strong: true });
  const notes = [`This is a quotation, not a tax invoice. Prices are valid until ${q.validUntil}. Subject to stock availability.`, q.note.trim(), seller.footer ?? ""].filter(Boolean);
  return {
    heading: `QUOTATION ${q.number}${cancelled ? ` (${q.status.toUpperCase()})` : ""}`, number: q.number,
    meta: [
      { label: "From", value: seller.name, bold: true }, { label: "Address", value: seller.address ?? "" }, { label: "Tel", value: seller.phone ?? "" }, { label: "TIN", value: seller.tin ?? "" },
      { label: "Customer", value: q.customerName, bold: true }, { label: "Quotation date", value: q.quoteDate }, { label: "Valid until", value: q.validUntil }, { label: "Prepared by", value: preparedBy },
    ],
    columns: ["Item", "Quantity", "Unit price", "Value"],
    rows: q.lines.map(l => [l.name, l.qtyText, money(l.unitPrice), money(l.net)]),
    totals,
    note: notes.join("\n"),
  };
}
