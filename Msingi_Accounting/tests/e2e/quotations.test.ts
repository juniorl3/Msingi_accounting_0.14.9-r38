import assert from "node:assert/strict";
const SRC = new URL("../../src/", import.meta.url).pathname;
const imp = (f: string) => import(SRC + f);
const D = await imp("db.ts"), L = await imp("ledger.ts"), P = await imp("parties.ts"), V = await imp("vatReport.ts"), B = await imp("business.ts"), I = await imp("itemsDb.ts"), Pos = await imp("posLog.ts"), U = await imp("usersDb.ts"), Q = await imp("quotesDb.ts"), C = await imp("quotesCalc.ts"), PR = await imp("docPrintDb.ts");
await D.initialise(); await L.initialiseLedger(); await P.initialiseParties(); await V.initialiseVat(); await B.initialiseBusiness(); await I.initialiseItems(); await I.initialiseReturns(); await Pos.initialisePos(); await Q.initialiseQuotes(); await Q.initialiseQuotes();
const d = await D.db(); const sel = (sql: string, p: unknown[] = []) => d.select(sql, p) as Promise<any[]>;
const owner = await U.createUser({ name: "Owner", username: "owner", role: "owner", secret: "owner-pass" });
const cus = await P.createParty("customer", { name: "Amani Shop" });
const bucket = (await I.saveItem({ code: "BKT", name: "Bucket", kind: "stock", unit: "pc", price: 20000, priceIncludesVat: false, vat: "standard" })).id;
const rice = (await I.saveItem({ code: "RICE", name: "Rice", kind: "stock", unit: "kg", price: 3000, vat: "exempt" })).id;
const deliv = (await I.saveItem({ code: "DLV", name: "Delivery", kind: "service", unit: "trip", price: 5000, priceIncludesVat: true, vat: "standard" })).id;
await I.receiveStock({ date: "2026-12-01", paymentMethod: "cash", lines: [{ itemId: bucket, qtyMilli: 20_000, lineTotal: 200_000 }, { itemId: rice, qtyMilli: 100_000, lineTotal: 200_000 }], vatTreatment: "none", vatRate: 18, amountIncludesVat: true, vatRegistered: false });
const items = new Map((await I.listItems(false)).map((i: any) => [i.id, i]));
const vat = { registered: true, rate: 18 };
const mk = (rows: any[]) => { const r = C.pricedLines(rows, items); assert.equal(r.error, null); return r.lines; };
const lines = mk([{ itemId: bucket, qty: "5", price: "20000" }, { itemId: rice, qty: "10", price: "3000" }, { itemId: deliv, qty: "1", price: "5000" }]);
const input = { customerId: cus, quoteDate: "2026-12-10", validUntil: "2026-12-24", note: "Delivery in 3 days", lines, vat, actorId: owner };

// creating a quotation changes no stock and posts nothing
const jBefore = (await sel("SELECT COUNT(*) AS n FROM journal_entries"))[0].n, stockBefore = (await sel("SELECT qty_milli FROM items WHERE id=?", [bucket]))[0].qty_milli;
const q1 = await Q.createQuotation(input);
assert.equal(q1.number, "QUO-000001"); assert.equal(q1.total, 118000 + 30000 + 5000);
assert.equal((await sel("SELECT COUNT(*) AS n FROM journal_entries"))[0].n, jBefore, "no ledger entry"); assert.equal((await sel("SELECT qty_milli FROM items WHERE id=?", [bucket]))[0].qty_milli, stockBefore, "no stock movement");
const g = await Q.getQuotation(q1.id);
assert.equal(g.lines.length, 3); assert.equal(g.lines.reduce((s: number, l: any) => s + l.net_tzs, 0), g.quotation.net_tzs); assert.equal(g.quotation.status, "draft"); assert.equal(g.quotation.customer, "Amani Shop");

// validation
await assert.rejects(Q.createQuotation({ ...input, lines: [] }), /at least one/);
await assert.rejects(Q.createQuotation({ ...input, validUntil: "2026-12-01" }), /before/);
await assert.rejects(Q.createQuotation({ ...input, customerId: 9999 }), /active customer/);
assert.equal((await Q.listQuotations()).length, 1, "failed creates leave nothing behind");

// edit while draft/sent; not after accepted
await Q.updateQuotation(q1.id, { ...input, lines: mk([{ itemId: bucket, qty: "6", price: "20000" }]), note: "Revised" });
const e = await Q.getQuotation(q1.id); assert.equal(e.lines.length, 1); assert.equal(e.quotation.total_tzs, 141600); assert.equal(e.quotation.note, "Revised");
await Q.setQuotationStatus(q1.id, "sent", owner);
await assert.rejects(Q.setQuotationStatus(q1.id, "converted" as any), /cannot be marked/);
await Q.updateQuotation(q1.id, { ...input, lines });
await Q.setQuotationStatus(q1.id, "accepted", owner);
await assert.rejects(Q.updateQuotation(q1.id, input), /can no longer be changed/);

// convert: invoices raised, stock taken off, ledger balanced
const conv = { id: q1.id, invoiceDate: "2026-12-12", dueDate: "2026-12-26", today: "2026-12-12", vat, actor: { userId: owner } };
await assert.rejects(Q.convertToInvoice({ ...conv, dueDate: "2026-12-01" }), /due date/);
const r = await Q.convertToInvoice(conv);
assert.equal(r.total, 153000); assert.ok(r.invoices.length >= 1);
assert.equal((await sel("SELECT qty_milli FROM items WHERE id=?", [bucket]))[0].qty_milli, 15_000, "5 buckets off"); assert.equal((await sel("SELECT qty_milli FROM items WHERE id=?", [rice]))[0].qty_milli, 90_000);
const done = (await Q.getQuotation(q1.id)).quotation; assert.equal(done.status, "converted"); assert.equal(done.converted_invoices, r.invoices.join(", ")); assert.ok(done.converted_ref);
const invs = await sel("SELECT id,total_tzs,party_id FROM documents WHERE doc_type='invoice'"); assert.equal(invs.reduce((s: number, x: any) => s + x.total_tzs, 0), 153000); assert.ok(invs.every((x: any) => x.party_id === cus));
const pr = await PR.getInvoiceForPrint(invs[0].id); assert.equal(pr.invoice.lines.length, 3, "invoice prints the stock items"); assert.equal(pr.invoice.total, 153000);
assert.equal((await sel("SELECT SUM(debit_tzs)-SUM(credit_tzs) AS x FROM journal_lines"))[0].x, 0, "ledger balances");
const vatPosted = (await sel("SELECT COALESCE(SUM(vat_tzs),0) AS v FROM documents WHERE doc_type='invoice'"))[0].v; assert.equal(vatPosted, 18000 + Math.round(5000 * 18 / 118));

// cannot convert twice or change a converted quotation
await assert.rejects(Q.convertToInvoice(conv), /already been invoiced/);
await assert.rejects(Q.setQuotationStatus(q1.id, "cancelled"), /cannot be marked/);
assert.equal((await sel("SELECT COUNT(*) AS n FROM documents WHERE doc_type='invoice'"))[0].n, invs.length);

// expired quotations cannot be converted unless accepted in time; failed sales restore the status
const q2 = await Q.createQuotation({ ...input, validUntil: "2026-12-11", lines: mk([{ itemId: rice, qty: "1", price: "3000" }]) });
await assert.rejects(Q.convertToInvoice({ ...conv, id: q2.id }), /expired/);
const q3 = await Q.createQuotation({ ...input, lines: mk([{ itemId: bucket, qty: "100", price: "20000" }]) });
await Q.setQuotationStatus(q3.id, "sent");
await assert.rejects(Q.convertToInvoice({ ...conv, id: q3.id }), /./, "not enough stock");
assert.equal((await Q.getQuotation(q3.id)).quotation.status, "sent", "status restored after a failed sale");
assert.equal((await sel("SELECT qty_milli FROM items WHERE id=?", [bucket]))[0].qty_milli, 15_000, "no stock taken by the failed sale");
// an interrupted conversion can be reset
await d.execute("UPDATE quotations SET prev_status='sent',status='converting' WHERE id=?", [q3.id]);
await assert.rejects(Q.setQuotationStatus(q3.id, "cancelled"), /cannot be marked/); await assert.rejects(Q.convertToInvoice({ ...conv, id: q3.id }), /cannot be invoiced/);
await Q.resetInterruptedConversion(q3.id, owner); assert.equal((await Q.getQuotation(q3.id)).quotation.status, "sent");
assert.ok((await sel("SELECT COUNT(*) AS n FROM audit_log WHERE entity_type='quotation'"))[0].n >= 8, "every step is audited");
console.log("quotations e2e passed");
// printable quotation
const DP = await imp("docPrint.ts");
const pq = await PR.getQuotationForPrint(q1.id);
assert.equal(pq.quote.lines.length, 3); assert.equal(pq.quote.lines.reduce((s: number, l: any) => s + l.net, 0), pq.quote.net); assert.equal(pq.quote.total, 153000);
const qh = DP.docHtml(DP.quotationDoc(pq.quote, pq.seller, (n: number) => String(n)));
assert.ok(qh.includes("QUOTATION QUO-000001") && qh.includes("Bucket") && qh.includes("Valid until") && qh.includes("not a tax invoice") && !qh.includes("Balance due") && !qh.includes("Paid"));
console.log("quotation print passed");
