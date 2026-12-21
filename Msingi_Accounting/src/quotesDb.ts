import { db, withTransaction, insertedId } from "./db.ts";
import type { Conn } from "./db.ts";
import { sellStock } from "./itemsDb.ts";
import type { VatContext } from "./itemsDb.ts";
import { CAN_CONVERT, CAN_EDIT, NEXT_STATUS, checkQuoteDates, pricedAmount, quoteTotals } from "./quotesCalc.ts";
import type { PricedLine, QuoteStatus } from "./quotesCalc.ts";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function initialiseQuotes() {
  const d = await db();
  await d.execute(`CREATE TABLE IF NOT EXISTS quotations(id INTEGER PRIMARY KEY AUTOINCREMENT,number TEXT NOT NULL UNIQUE,customer_id INTEGER NOT NULL REFERENCES parties(id),quote_date TEXT NOT NULL,valid_until TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'draft',prev_status TEXT,note TEXT NOT NULL DEFAULT '',vat_registered INTEGER NOT NULL DEFAULT 0,vat_rate REAL NOT NULL DEFAULT 0,net_tzs INTEGER NOT NULL DEFAULT 0,vat_tzs INTEGER NOT NULL DEFAULT 0,total_tzs INTEGER NOT NULL DEFAULT 0,created_by INTEGER,converted_ref TEXT,converted_invoices TEXT,converted_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await d.execute(`CREATE TABLE IF NOT EXISTS quotation_lines(id INTEGER PRIMARY KEY AUTOINCREMENT,quotation_id INTEGER NOT NULL REFERENCES quotations(id),position INTEGER NOT NULL,item_id INTEGER NOT NULL,name TEXT NOT NULL,unit TEXT NOT NULL DEFAULT '',kind TEXT NOT NULL,vat_treatment TEXT NOT NULL,price_includes_vat INTEGER NOT NULL,qty_milli INTEGER NOT NULL,unit_price_cents INTEGER NOT NULL,net_tzs INTEGER NOT NULL DEFAULT 0)`);
  await d.execute("CREATE INDEX IF NOT EXISTS idx_quotation_lines_q ON quotation_lines(quotation_id,position)");
  await d.execute("CREATE INDEX IF NOT EXISTS idx_quotations_customer ON quotations(customer_id,status)");
}

async function audit(event: string, id: string | number, details: unknown, conn: Conn) {
  await conn.execute("INSERT INTO audit_log(event_type,entity_type,entity_id,details) VALUES(?,?,?,?)", [event, "quotation", String(id), JSON.stringify(details)]);
}

export type Quotation = { id: number; number: string; customer_id: number; customer: string; quote_date: string; valid_until: string; status: QuoteStatus; note: string; vat_registered: number; vat_rate: number; net_tzs: number; vat_tzs: number; total_tzs: number; created_by: number | null; converted_ref: string | null; converted_invoices: string | null; converted_at: string | null };
export type QuotationLine = { position: number; item_id: number; name: string; unit: string; kind: "stock" | "service" | "menu"; vat_treatment: "none" | "standard" | "zero" | "exempt"; price_includes_vat: number; qty_milli: number; unit_price_cents: number; net_tzs: number };
export type QuoteInput = { customerId: number; quoteDate: string; validUntil: string; note?: string; lines: PricedLine[]; vat: VatContext; actorId?: number };

const COLS = `q.id,q.number,q.customer_id,p.name AS customer,q.quote_date,q.valid_until,q.status,q.note,q.vat_registered,q.vat_rate,q.net_tzs,q.vat_tzs,q.total_tzs,q.created_by,q.converted_ref,q.converted_invoices,q.converted_at`;

function check(i: QuoteInput) {
  const bad = checkQuoteDates(i.quoteDate, i.validUntil);
  if (bad) throw new Error(bad);
  if (!i.lines.length) throw new Error("Add at least one item.");
  if ((i.note ?? "").length > 500) throw new Error("The note is too long (maximum 500 characters).");
  return quoteTotals(i.lines, i.vat.registered, i.vat.rate);
}

async function writeLines(tx: Conn, id: number, i: QuoteInput, nets: number[]) {
  await tx.execute("DELETE FROM quotation_lines WHERE quotation_id=?", [id]);
  for (const [k, l] of i.lines.entries())
    await tx.execute("INSERT INTO quotation_lines(quotation_id,position,item_id,name,unit,kind,vat_treatment,price_includes_vat,qty_milli,unit_price_cents,net_tzs) VALUES(?,?,?,?,?,?,?,?,?,?,?)", [id, k + 1, l.itemId, l.name, l.unit, l.kind, l.vat, l.includes ? 1 : 0, l.qtyMilli, l.unitPriceCents, nets[k]]);
}

export async function createQuotation(i: QuoteInput): Promise<{ id: number; number: string; total: number }> {
  const t = check(i);
  return withTransaction(async tx => {
    const cust = await tx.select<Array<{ id: number }>>("SELECT id FROM parties WHERE id=? AND kind='customer' AND is_active=1", [i.customerId]);
    if (!cust.length) throw new Error("Choose an active customer.");
    const r = await tx.execute("INSERT INTO quotations(number,customer_id,quote_date,valid_until,note,vat_registered,vat_rate,net_tzs,vat_tzs,total_tzs,created_by) VALUES('pending',?,?,?,?,?,?,?,?,?,?)", [i.customerId, i.quoteDate, i.validUntil, (i.note ?? "").trim(), i.vat.registered ? 1 : 0, i.vat.rate, t.net, t.vat, t.gross, i.actorId ?? null]);
    const id = insertedId(r, "quotation");
    const number = `QUO-${String(id).padStart(6, "0")}`;
    await tx.execute("UPDATE quotations SET number=? WHERE id=?", [number, id]);
    await writeLines(tx, id, i, t.perLineNet);
    await audit("CREATE", id, { number, lines: i.lines.length, total: t.gross }, tx);
    return { id, number, total: t.gross };
  });
}

/** Only draft or sent quotations can be changed; the status is re-checked inside the transaction. */
export async function updateQuotation(id: number, i: QuoteInput) {
  const t = check(i);
  await withTransaction(async tx => {
    const cur = await tx.select<Array<{ status: QuoteStatus; number: string }>>("SELECT status,number FROM quotations WHERE id=?", [id]);
    if (!cur.length) throw new Error("Quotation not found.");
    if (!CAN_EDIT.includes(cur[0].status)) throw new Error("This quotation can no longer be changed. Copy it into a new quotation instead.");
    await tx.execute("UPDATE quotations SET customer_id=?,quote_date=?,valid_until=?,note=?,vat_registered=?,vat_rate=?,net_tzs=?,vat_tzs=?,total_tzs=? WHERE id=?", [i.customerId, i.quoteDate, i.validUntil, (i.note ?? "").trim(), i.vat.registered ? 1 : 0, i.vat.rate, t.net, t.vat, t.gross, id]);
    await writeLines(tx, id, i, t.perLineNet);
    await audit("UPDATE", id, { number: cur[0].number, lines: i.lines.length, total: t.gross }, tx);
  });
}

export async function listQuotations(): Promise<Quotation[]> {
  const d = await db();
  return d.select<Quotation[]>(`SELECT ${COLS} FROM quotations q JOIN parties p ON p.id=q.customer_id ORDER BY q.id DESC`);
}
export async function getQuotation(id: number): Promise<{ quotation: Quotation; lines: QuotationLine[] } | null> {
  const d = await db();
  const q = await d.select<Quotation[]>(`SELECT ${COLS} FROM quotations q JOIN parties p ON p.id=q.customer_id WHERE q.id=?`, [id]);
  if (!q.length) return null;
  const lines = await d.select<QuotationLine[]>("SELECT position,item_id,name,unit,kind,vat_treatment,price_includes_vat,qty_milli,unit_price_cents,net_tzs FROM quotation_lines WHERE quotation_id=? ORDER BY position", [id]);
  return { quotation: q[0], lines };
}

export async function setQuotationStatus(id: number, to: QuoteStatus, actorId?: number) {
  await withTransaction(async tx => {
    const cur = await tx.select<Array<{ status: QuoteStatus; number: string }>>("SELECT status,number FROM quotations WHERE id=?", [id]);
    if (!cur.length) throw new Error("Quotation not found.");
    if (!NEXT_STATUS[cur[0].status].includes(to)) throw new Error(`A ${cur[0].status} quotation cannot be marked ${to}.`);
    await tx.execute("UPDATE quotations SET status=? WHERE id=?", [to, id]);
    await audit("STATUS", id, { number: cur[0].number, from: cur[0].status, to, by: actorId ?? null }, tx);
  });
}

/** After a crash during conversion the quotation shows "Converting (interrupted)". Check the invoices list first; if no invoice exists, this puts it back. */
export async function resetInterruptedConversion(id: number, actorId?: number) {
  await withTransaction(async tx => {
    const cur = await tx.select<Array<{ status: QuoteStatus; prev_status: QuoteStatus | null; number: string }>>("SELECT status,prev_status,number FROM quotations WHERE id=?", [id]);
    if (!cur.length || cur[0].status !== "converting") throw new Error("This quotation is not waiting on a conversion.");
    await tx.execute("UPDATE quotations SET status=?,prev_status=NULL WHERE id=?", [cur[0].prev_status ?? "draft", id]);
    await audit("STATUS", id, { number: cur[0].number, from: "converting", to: cur[0].prev_status ?? "draft", by: actorId ?? null }, tx);
  });
}

export type ConvertInput = { id: number; invoiceDate: string; dueDate: string; today: string; vat: VatContext; actor: { userId: number; approverId?: number; shiftId?: number | null } };
/**
 * Turns a quotation into a credit sale: stock comes off at average cost, cost of goods sold is posted and one or more customer invoices are raised.
 * The quotation is locked first so a second click or a second window cannot raise the invoice twice. If the sale fails, the quotation goes back as it was.
 */
export async function convertToInvoice(c: ConvertInput) {
  if (!DATE.test(c.invoiceDate) || !DATE.test(c.dueDate)) throw new Error("Enter the invoice date and the due date.");
  if (c.dueDate < c.invoiceDate) throw new Error("The due date cannot be before the invoice date.");
  const d = await db();
  const got = await getQuotation(c.id);
  if (!got) throw new Error("Quotation not found.");
  const { quotation: q, lines } = got;
  if (!CAN_CONVERT.includes(q.status)) throw new Error(q.status === "converted" ? `${q.number} has already been invoiced (${q.converted_invoices ?? ""}).` : `A ${q.status} quotation cannot be invoiced.`);
  if (q.status !== "accepted" && q.valid_until < c.today) throw new Error(`${q.number} expired on ${q.valid_until}. Edit it to extend the date, or mark it accepted if the customer agreed in time.`);
  const lock = await d.execute("UPDATE quotations SET prev_status=status,status='converting' WHERE id=? AND status IN ('draft','sent','accepted')", [c.id]);
  if (lock.rowsAffected !== 1) throw new Error("This quotation is being invoiced or has changed. Reload and check the invoices list.");
  try {
    const r = await sellStock({ date: c.invoiceDate, customerId: q.customer_id, dueDate: c.dueDate, reference: q.number, vat: c.vat, actor: c.actor, lines: lines.map(l => ({ itemId: l.item_id, qtyMilli: l.qty_milli, unitPrice: l.unit_price_cents / 100 })) });
    await withTransaction(async tx => {
      await tx.execute("UPDATE quotations SET status='converted',converted_ref=?,converted_invoices=?,converted_at=? WHERE id=?", [r.reference, r.invoices.join(", "), c.invoiceDate, c.id]);
      await audit("CONVERT", c.id, { number: q.number, invoices: r.invoices, sale: r.reference, total: r.total, by: c.actor.userId }, tx);
    });
    return { ...r, quotationNumber: q.number };
  } catch (e) {
    await d.execute("UPDATE quotations SET status=COALESCE(prev_status,'draft'),prev_status=NULL WHERE id=? AND status='converting'", [c.id]);
    throw e;
  }
}
export { pricedAmount };
