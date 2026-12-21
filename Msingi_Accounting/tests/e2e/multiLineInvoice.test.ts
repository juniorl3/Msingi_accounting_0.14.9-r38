import assert from "node:assert/strict";
const SRC = new URL("../../src/", import.meta.url).pathname;
const imp = (f: string) => import(SRC + f);
const D = await imp("db.ts"), L = await imp("ledger.ts"), P = await imp("parties.ts"), V = await imp("vatReport.ts"), B = await imp("business.ts"), I = await imp("itemsDb.ts"), Pos = await imp("posLog.ts"), PR = await imp("docPrintDb.ts"), DP = await imp("docPrint.ts");
await D.initialise(); await L.initialiseLedger(); await P.initialiseParties(); await V.initialiseVat(); await B.initialiseBusiness(); await I.initialiseItems(); await I.initialiseReturns(); await Pos.initialisePos();
const d = await D.db(); const sel = (sql: string, p: unknown[] = []) => d.select(sql, p) as Promise<any[]>;
const cus = await P.createParty("customer", { name: "Amani Shop" });
const base = { docType: "invoice", partyId: cus, docDate: "2026-12-09", dueDate: "2026-12-30", accountCode: "4100" };
const lines = [{ description: "Consulting", qtyMilli: 2000, unitPriceTzs: 50000 }, { description: "Transport", qtyMilli: 1500, unitPriceTzs: 10000 }, { description: "Report", qtyMilli: 1000, unitPriceTzs: 5000 }];

// prices include 18% VAT: total 120,000 -> net 101,695 + VAT 18,305
const a = await P.createDocument({ ...base, description: "", amountTzs: 120000, vatRate: 18, vatTreatment: "standard", amountIncludesVat: true, lines });
assert.equal(a.total, 120000);
const doc = (await P.getDocuments({ id: a.id }))[0];
assert.equal(doc.description, "Consulting (+2 more)"); assert.equal(doc.total_tzs, 120000);
assert.equal((await P.getDocumentLines(a.id)).length, 3);
const pa = await PR.getInvoiceForPrint(a.id);
assert.equal(pa.invoice.lines.length, 3); assert.equal(pa.invoice.lines.reduce((s: number, l: any) => s + l.net, 0), pa.invoice.net, "printed lines add up to the net");
assert.equal(pa.invoice.lines[0].name, "Consulting"); assert.equal(pa.invoice.lines[1].qtyText, "1.5");
const html = DP.docHtml(DP.invoiceDoc(pa.invoice, pa.seller, (n: number) => String(n)));
assert.ok(html.includes("Consulting") && html.includes("Transport") && html.includes("Report"));

// prices before VAT: lines print exactly as entered
const b = await P.createDocument({ ...base, description: "", amountTzs: 120000, vatRate: 18, vatTreatment: "standard", amountIncludesVat: false, lines });
const pb = await PR.getInvoiceForPrint(b.id);
assert.equal(pb.invoice.net, 120000); assert.deepEqual(pb.invoice.lines.map((l: any) => l.net), [100000, 15000, 5000]); assert.equal(pb.invoice.lines[0].unitPrice, 50000);
assert.equal(b.total, 120000 + 21600);

// a single line works, and the ledger stays balanced
const c = await P.createDocument({ ...base, description: "", amountTzs: 30000, vatRate: 0, vatTreatment: "none", lines: [{ description: "Training", qtyMilli: 1000, unitPriceTzs: 30000 }] });
assert.equal((await P.getDocuments({ id: c.id }))[0].description, "Training");
assert.equal((await sel("SELECT SUM(debit_tzs)-SUM(credit_tzs) AS x FROM journal_lines"))[0].x, 0, "double entry balances");

// bad lines are rejected and nothing is posted
const before = (await sel("SELECT COUNT(*) n FROM documents"))[0].n;
await assert.rejects(P.createDocument({ ...base, description: "", amountTzs: 119999, vatRate: 18, vatTreatment: "standard", lines }), /do not add up/);
await assert.rejects(P.createDocument({ ...base, description: "", amountTzs: 1000, vatRate: 0, vatTreatment: "none", lines: [{ description: "", qtyMilli: 1000, unitPriceTzs: 1000 }] }), /enter a description/);
await assert.rejects(P.createDocument({ ...base, docType: "bill", partyId: cus, accountCode: "6900", description: "x", amountTzs: 1000, vatRate: 0, vatTreatment: "none", lines: [{ description: "x", qtyMilli: 1000, unitPriceTzs: 1000 }] }), /Lines are for sales invoices/);
assert.equal((await sel("SELECT COUNT(*) n FROM documents"))[0].n, before);
assert.equal((await sel("SELECT COUNT(*) n FROM document_lines"))[0].n, 7, "only the good invoices stored lines (3 + 3 + 1)");
console.log("multi-line invoice e2e passed");

// ---- lines with different VAT treatments and accounts ----
const VR = await imp("vatReport.ts");
const rate = 18;
const mix = await P.createInvoiceWithLines({ partyId: cus, docDate: "2026-12-09", dueDate: "2026-12-30", vatRate: rate, amountIncludesVat: false, lines: [
  { description: "Consulting", qtyMilli: 2000, unitPriceTzs: 50000, treatment: "standard", accountCode: "4100" },
  { description: "Maize flour", qtyMilli: 10000, unitPriceTzs: 3000, treatment: "exempt", accountCode: "4000" },
  { description: "Training", qtyMilli: 1000, unitPriceTzs: 20000, treatment: "standard", accountCode: "4100" },
  { description: "Export tea", qtyMilli: 1000, unitPriceTzs: 9000, treatment: "zero", accountCode: "4000" }] });
assert.equal(mix.documents.length, 3, "standard / exempt / zero-rated documents");
// totals: standard 120,000 + 18% = 141,600; exempt 30,000; zero 9,000
assert.equal(mix.total, 141600 + 30000 + 9000);
const docsMix = await Promise.all(mix.documents.map((x: any) => P.getDocuments({ id: x.id }).then((r: any) => r[0])));
assert.deepEqual(docsMix.map((x: any) => [x.vat_treatment, x.account_code, x.net_tzs, x.vat_tzs]), [["standard", "4100", 120000, 21600], ["exempt", "4000", 30000, 0], ["zero", "4000", 9000, 0]]);
assert.ok(docsMix.every((x: any) => x.group_ref === mix.documents[0].number), "siblings share a group reference");
// the VAT return still classifies each kind of sale correctly and the stored VAT agrees with the ledger
const ret = await VR.getVatReturn("2026-12-01", "2026-12-31");
const row = (t: string) => ret.sales.find((x: any) => x.treatment === t);
assert.equal(row("exempt").net >= 30000, true); assert.equal(row("zero").net >= 9000, true);
assert.ok((await VR.vatChecks()).every((c: any) => c.ok !== false && c.passed !== false), "VAT checks pass");
assert.equal((await sel("SELECT SUM(debit_tzs)-SUM(credit_tzs) AS x FROM journal_lines"))[0].x, 0);
// printing any one prints the whole invoice
for (const x of mix.documents) {
  const pm = await PR.getInvoiceForPrint(x.id);
  assert.equal(pm.invoice.number, mix.documents.map((y: any) => y.number).join(", "));
  assert.deepEqual(pm.invoice.lines.map((l: any) => l.name), ["Consulting", "Training", "Maize flour (exempt)", "Export tea (zero-rated)"]);
  assert.equal(pm.invoice.net, 159000); assert.equal(pm.invoice.vat, 21600); assert.equal(pm.invoice.total, 180600); assert.equal(pm.invoice.outstanding, 180600);
  assert.equal(pm.invoice.lines.reduce((s: number, l: any) => s + l.net, 0), pm.invoice.net);
}
// one payment against one part is reflected in the combined balance
await P.recordPayment({ documentId: mix.documents[1].id, payDate: "2026-12-10", amountTzs: 30000, accountCode: "1000" });
assert.equal((await PR.getInvoiceForPrint(mix.documents[0].id)).invoice.paid, 30000);
// a single-group invoice is one ordinary document, with no group reference
const one = await P.createInvoiceWithLines({ partyId: cus, docDate: "2026-12-09", dueDate: "2026-12-30", vatRate: 0, amountIncludesVat: true, lines: [{ description: "A", qtyMilli: 1000, unitPriceTzs: 1000, treatment: "none", accountCode: "4000" }, { description: "B", qtyMilli: 1000, unitPriceTzs: 2000, treatment: "none", accountCode: "4000" }] });
assert.equal(one.documents.length, 1); assert.equal((await P.getDocuments({ id: one.documents[0].id }))[0].group_ref, null);
// all-or-nothing: a bad line anywhere posts nothing
const n0 = (await sel("SELECT COUNT(*) n FROM documents"))[0].n;
await assert.rejects(P.createInvoiceWithLines({ partyId: cus, docDate: "2026-12-09", dueDate: "2026-12-30", vatRate: 18, amountIncludesVat: true, lines: [{ description: "ok", qtyMilli: 1000, unitPriceTzs: 1000, treatment: "standard", accountCode: "4100" }, { description: "bad", qtyMilli: 1000, unitPriceTzs: 1000, treatment: "exempt", accountCode: "1000" }] }), /income account/);
assert.equal((await sel("SELECT COUNT(*) n FROM documents"))[0].n, n0, "nothing posted");
console.log("mixed VAT invoice e2e passed");
