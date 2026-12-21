// Pure maths and rules for quotations and for invoices raised from stock items. No database, no window.
import { allocate, lineAmount, toMilli } from "./itemsCalc.ts";
import { saleGroups, saleTotals } from "./saleCalc.ts";

export type ItemKindLite = "stock" | "service" | "menu";
export type ItemLite = { id: number; name: string; unit: string; kind: ItemKindLite; price_tzs: number; price_includes_vat: number; vat_treatment: "none" | "standard" | "zero" | "exempt" };
/** What a person types for one line: an item, a quantity and a unit price (TZS, up to 2 decimals). */
export type LineRow = { itemId: number; qty: string; price: string };
export type PricedLine = { itemId: number; name: string; unit: string; kind: ItemKindLite; vat: ItemLite["vat_treatment"]; includes: boolean; qtyMilli: number; unitPriceCents: number };

export const MAX_QUOTE_LINES = 60;
export const QUOTE_VALID_DAYS = 14;

export const priceText = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));
export const newRow = (it: ItemLite): LineRow => ({ itemId: it.id, qty: "1", price: String(it.price_tzs > 0 ? it.price_tzs : "") });

/** Turns typed rows into priced lines, or says what is wrong with the first bad row. */
export function pricedLines(rows: LineRow[], byId: Map<number, ItemLite>): { lines: PricedLine[]; error: string | null } {
  const lines: PricedLine[] = [];
  if (!rows.length) return { lines, error: "Add at least one item." };
  if (rows.length > MAX_QUOTE_LINES) return { lines, error: `Up to ${MAX_QUOTE_LINES} lines. Split it into two documents.` };
  for (const r of rows) {
    const it = byId.get(r.itemId);
    if (!it) return { lines: [], error: "An item on this document no longer exists." };
    let qtyMilli: number;
    try { qtyMilli = toMilli(r.qty); } catch (e) { return { lines: [], error: `${it.name}: ${e instanceof Error ? e.message : String(e)}` }; }
    const p = Number(r.price.trim().replace(/,/g, ""));
    const cents = Math.round(p * 100);
    if (!r.price.trim() || !Number.isFinite(p) || p <= 0) return { lines: [], error: `${it.name}: enter the price.` };
    if (!Number.isSafeInteger(cents) || Math.abs(cents / 100 - p) > 1e-9) return { lines: [], error: `${it.name}: the price can have up to 2 decimal places.` };
    if (lineAmount(qtyMilli, cents / 100) <= 0) return { lines: [], error: `${it.name}: the amount rounds to zero.` };
    lines.push({ itemId: it.id, name: it.name, unit: it.unit, kind: it.kind, vat: it.vat_treatment, includes: !!it.price_includes_vat, qtyMilli, unitPriceCents: cents });
  }
  return { lines, error: null };
}

export const pricedAmount = (l: Pick<PricedLine, "qtyMilli" | "unitPriceCents">) => lineAmount(l.qtyMilli, l.unitPriceCents / 100);

const keyOf = (l: PricedLine, registered: boolean) => {
  const treatment = registered ? l.vat : "none";
  return `${l.kind === "service" ? "4100" : "4000"}|${treatment}|${treatment === "standard" ? l.includes : true}`;
};

/**
 * Totals worked out the same way a sale posts them (grouped by income account, VAT treatment and whether prices include VAT), so a quotation turned into
 * an invoice carries the same total. perLineNet shares each group's net over its lines and adds up exactly to the group's net.
 */
export function quoteTotals(lines: PricedLine[], registered: boolean, ratePercent: number) {
  const groups = saleGroups(lines.map(l => ({ amount: pricedAmount(l), service: l.kind === "service", treatment: l.vat, priceIncludesVat: l.includes })), registered, ratePercent);
  const perLineNet = lines.map(() => 0);
  for (const g of groups) {
    const idx = lines.map((l, i) => (keyOf(l, registered) === g.key ? i : -1)).filter(i => i >= 0);
    allocate(g.net, idx.map(i => pricedAmount(lines[i]))).forEach((v, k) => { perLineNet[idx[k]] = v; });
  }
  return { ...saleTotals(groups), perLineNet };
}

// ---------- status ----------
export type QuoteStatus = "draft" | "sent" | "accepted" | "declined" | "converting" | "converted" | "cancelled";
export const QUOTE_STATUS_LABEL: Record<QuoteStatus | "expired", string> = { draft: "Draft", sent: "Sent", accepted: "Accepted", declined: "Declined", converting: "Converting (interrupted)", converted: "Invoiced", cancelled: "Cancelled", expired: "Expired" };
/** Open quotations past their valid-until date show as Expired; nothing is changed in the database. */
export const effectiveStatus = (status: QuoteStatus, validUntil: string, today: string): QuoteStatus | "expired" => ((status === "draft" || status === "sent") && validUntil < today ? "expired" : status);
/** The moves a person can make by hand. Invoiced and cancelled quotations are final. */
export const NEXT_STATUS: Record<QuoteStatus, QuoteStatus[]> = { draft: ["sent", "accepted", "declined", "cancelled"], sent: ["accepted", "declined", "cancelled", "draft"], accepted: ["declined", "cancelled", "sent"], declined: ["sent", "cancelled"], converting: [], converted: [], cancelled: [] };
export const CAN_CONVERT: QuoteStatus[] = ["draft", "sent", "accepted"];
export const CAN_EDIT: QuoteStatus[] = ["draft", "sent"];

export function checkQuoteDates(quoteDate: string, validUntil: string): string | null {
  const ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + "T00:00:00Z"));
  if (!ok(quoteDate)) return "Enter the quotation date.";
  if (!ok(validUntil)) return "Enter the date the quotation is valid until.";
  if (validUntil < quoteDate) return "The valid-until date cannot be before the quotation date.";
  return null;
}
