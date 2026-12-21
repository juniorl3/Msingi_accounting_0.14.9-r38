import assert from "node:assert/strict";
const SRC = new URL("../../src/", import.meta.url).pathname;
const imp = (f: string) => import(SRC + f);
const D = await imp("db.ts"), L = await imp("ledger.ts"), P = await imp("parties.ts"), V = await imp("vatReport.ts"), B = await imp("business.ts"), I = await imp("itemsDb.ts"), Pos = await imp("posLog.ts"), U = await imp("usersDb.ts"), R = await imp("recoveryDb.ts"), PR = await imp("docPrintDb.ts"), DP = await imp("docPrint.ts");
await D.initialise(); await L.initialiseLedger(); await P.initialiseParties(); await V.initialiseVat(); await B.initialiseBusiness(); await I.initialiseItems(); await I.initialiseReturns(); await Pos.initialisePos();
const d = await D.db(); const sel = (sql: string, p: unknown[] = []) => d.select(sql, p) as Promise<any[]>;

const ownerId = await U.createUser({ name: "Owner", username: "owner", role: "owner", secret: "owner-pass" });
const cashier = await U.createUser({ name: "Cash", username: "cash", role: "cashier", secret: "cash-pass" }, ownerId);
assert.equal(await R.hasRecoveryCode(ownerId), false);
await assert.rejects(R.createRecoveryCode(cashier), /Only an owner/);
const code = await R.createRecoveryCode(ownerId);
assert.equal(await R.hasRecoveryCode(ownerId), true);
const stored = await sel("SELECT * FROM recovery_codes"); assert.equal(stored.length, 1);
assert.ok(!JSON.stringify(stored).includes(code.replace(/-/g, "")), "the code itself is never stored");

// wrong code / wrong user / not an owner: one message, no hint which part was wrong
await assert.rejects(R.recoverOwnerPassword("owner", "AAAA-AAAA-AAAA-AAAA", "new-pass-1"), /do not match/);
await assert.rejects(R.recoverOwnerPassword("nobody", code, "new-pass-1"), /do not match/);
await assert.rejects(R.recoverOwnerPassword("cash", code, "new-pass-1"), /do not match/);
await assert.rejects(R.recoverOwnerPassword("owner", "not a code", "new-pass-1"), /16 letters and numbers/);
await assert.rejects(R.recoverOwnerPassword("owner", code, "abc"), /4 to 64/);
await U.login("owner", "owner-pass"); // nothing changed by the failures
// five wrong tries lock the code, even for the right code
for (let i = 0; i < 4; i++) await assert.rejects(R.recoverOwnerPassword("owner", "BBBB-BBBB-BBBB-BBBB", "new-pass-1"), /do not match/);
await assert.rejects(R.recoverOwnerPassword("owner", code, "new-pass-1"), /Too many wrong attempts|Locked/);
await d.execute("UPDATE recovery_codes SET locked_until=0"); // time passes

// success: new password works, old does not, the code is used up and replaced
const r = await R.recoverOwnerPassword("OWNER", code.toLowerCase(), "new-pass-1");   // case does not matter
assert.equal(r.userId, ownerId); assert.notEqual(r.newCode, code);
await assert.rejects(U.login("owner", "owner-pass"), /Wrong username or password/);
assert.equal((await U.login("owner", "new-pass-1")).id, ownerId);
await assert.rejects(R.recoverOwnerPassword("owner", code, "another-pass"), /do not match/, "a used code never works again");
const r2 = await R.recoverOwnerPassword("owner", r.newCode, "third-pass"); assert.equal((await U.login("owner", "third-pass")).id, ownerId); assert.notEqual(r2.newCode, r.newCode);
assert.ok((await sel("SELECT COUNT(*) n FROM audit_log WHERE entity_type='user_pin' AND details LIKE '%recovery_code%'"))[0].n >= 2, "recorded in the audit log");
// a deactivated owner cannot use recovery
const owner2 = await U.createUser({ name: "Owner Two", username: "owner2", role: "owner", secret: "owner2-pass" }, ownerId);
const c2 = await R.createRecoveryCode(owner2); await U.updateUser(owner2, { active: false }, ownerId);
await assert.rejects(R.recoverOwnerPassword("owner2", c2, "new-pass-2"), /do not match/);

// ---- printable invoice lines from a real credit sale ----
const cus = await P.createParty("customer", { name: "Amani Shop" });
const bucket = (await I.saveItem({ code: "BKT", name: "Bucket 15L", kind: "stock", unit: "piece", price: 20000, vat: "none" })).id;
const svc = (await I.saveItem({ code: "DLV", name: "Delivery", kind: "service", unit: "trip", price: 5000, vat: "none" })).id;
await d.execute("INSERT INTO stock_events(business_id,kind,event_date,reference) VALUES(1,'receipt','2026-12-01','seed')");
await d.execute("UPDATE items SET qty_milli=100000,value_tzs=1000000 WHERE id=?", [bucket]);
const actor = { userId: ownerId };
const sale = await I.sellStock({ date: "2026-12-09", customerId: cus, dueDate: "2026-12-16", lines: [{ itemId: bucket, qtyMilli: 5000 }, { itemId: svc, qtyMilli: 1000 }], vat: { registered: false, rate: 18 }, actor });
assert.equal(sale.invoices.length, 2, "goods and services post to different income accounts: two invoices");
const docs = await P.getDocuments({ docType: "invoice" });
// one credit sale that splits into two invoices (goods 4000, services 4100) prints as ONE combined invoice from either document
for (const doc of docs) {
  const { invoice, seller } = await PR.getInvoiceForPrint(doc.id);
  assert.equal(seller.name, (await B.getActiveBusiness()).name);
  assert.equal(invoice.number, sale.invoices.join(", "), "both invoice numbers print together");
  assert.equal(invoice.lines.length, 2, "both lines print");
  assert.equal(invoice.lines.reduce((s: number, l: any) => s + l.net, 0), invoice.net, "lines add up to the invoice");
  const goods = invoice.lines.find((l: any) => l.name === "Bucket 15L"); assert.equal(goods.qtyText, "5 piece"); assert.equal(goods.unitPrice, 20000);
  assert.ok(invoice.lines.some((l: any) => l.name === "Delivery"));
  const html = DP.docHtml(DP.invoiceDoc(invoice, seller, (n: number) => `TSh ${n}`));
  assert.ok(html.includes(`INVOICE ${invoice.number}`) && html.includes("Customer: <b>Amani Shop</b>") && html.includes("Balance due"));
}
// a manual invoice prints as one line
const man = await P.createDocument({ docType: "invoice", partyId: cus, docDate: "2026-12-09", dueDate: "2026-12-30", description: "Consulting, December", amountTzs: 50000, vatRate: 18, accountCode: "4100", vatTreatment: "none", amountIncludesVat: true });
const mi = await PR.getInvoiceForPrint(man.id); assert.equal(mi.invoice.lines.length, 1); assert.equal(mi.invoice.lines[0].name, "Consulting, December"); assert.ok(DP.docHtml(DP.invoiceDoc(mi.invoice, mi.seller, (n: number) => String(n))).includes("Consulting, December"));
await assert.rejects(PR.getInvoiceForPrint(999999), /Invoice not found/);
console.log("password recovery and invoice print e2e passed");
