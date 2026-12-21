// Item or service lines on a manual invoice. Pure functions; the database part is in parties.ts.
export type DocLineInput = { description: string; qtyMilli: number; unitPriceTzs: number };
export const MAX_DOC_LINES = 30;

/** Quantity (milli-units, 1000 = 1) times unit price, rounded to whole shillings. */
export const lineAmount = (l: { qtyMilli: number; unitPriceTzs: number }) => Math.round((l.qtyMilli * l.unitPriceTzs) / 1000);
export const linesTotal = (ls: DocLineInput[]) => ls.reduce((s, l) => s + lineAmount(l), 0);

/** Text of a quantity typed by a person ("2", "1.5", "0,5") as milli-units. NaN if it is not a usable number. */
export function qtyToMilli(text: string): number {
  const n = Number(text.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : NaN;
}

/** The invoice's one-line description in the ledger and lists: the first line, plus how many more. */
export function summariseLines(ls: DocLineInput[]): string {
  const first = ls[0].description.trim();
  return ls.length === 1 ? first : `${first} (+${ls.length - 1} more)`;
}

export function validateLines(ls: DocLineInput[], enteredTotal: number): void {
  if (!ls.length) throw new Error("Add at least one line.");
  if (ls.length > MAX_DOC_LINES) throw new Error(`An invoice can have up to ${MAX_DOC_LINES} lines. Split it into two invoices.`);
  ls.forEach((l, i) => {
    const n = `Line ${i + 1}: `;
    if (!l.description.trim()) throw new Error(n + "enter a description.");
    if (l.description.trim().length > 120) throw new Error(n + "the description is too long (maximum 120 characters).");
    if (!Number.isSafeInteger(l.qtyMilli) || l.qtyMilli <= 0) throw new Error(n + "enter a quantity above 0.");
    if (!Number.isSafeInteger(l.unitPriceTzs) || l.unitPriceTzs <= 0) throw new Error(n + "enter the price in whole TZS.");
    if (lineAmount(l) < 1) throw new Error(n + "the line total is less than TZS 1.");
  });
  if (linesTotal(ls) !== enteredTotal) throw new Error("The lines do not add up to the invoice total.");
}

/**
 * Splits the invoice's net amount over its lines in proportion to what was entered, so printed lines add up exactly to the net.
 * With prices entered excluding VAT this returns the entered amounts unchanged. With VAT inside the prices, each line is reduced by the VAT share;
 * the rounding difference goes to the largest line.
 */
export function allocateNet(amounts: number[], net: number): number[] {
  const gross = amounts.reduce((s, a) => s + a, 0);
  if (gross === net || gross <= 0) return amounts.slice();
  const out = amounts.map(a => Math.round((a * net) / gross));
  const diff = net - out.reduce((s, a) => s + a, 0);
  if (diff) out[amounts.indexOf(Math.max(...amounts))] += diff;
  return out;
}

// ---------- lines with their own VAT treatment and income account ----------
export type Treatment = "none" | "standard" | "zero" | "exempt";
export type InvoiceLineInput = DocLineInput & { treatment: Treatment; accountCode: string };
export type LineGroup = { accountCode: string; treatment: Treatment; lines: DocLineInput[]; entered: number };

/**
 * One ledger document can carry only one VAT treatment and one income account (the VAT return and the income statement read them from the document).
 * So an invoice whose lines differ is posted as one document per (account, treatment) group, in the order the groups first appear.
 * They share a group reference and are printed together as a single invoice.
 */
export function groupInvoiceLines(ls: InvoiceLineInput[]): LineGroup[] {
  const groups = new Map<string, LineGroup>();
  for (const l of ls) {
    const key = `${l.accountCode}|${l.treatment}`;
    const g = groups.get(key) ?? { accountCode: l.accountCode, treatment: l.treatment, lines: [], entered: 0 };
    g.lines.push({ description: l.description, qtyMilli: l.qtyMilli, unitPriceTzs: l.unitPriceTzs }); g.entered += lineAmount(l);
    groups.set(key, g);
  }
  return [...groups.values()];
}
