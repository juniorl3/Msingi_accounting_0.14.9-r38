import assert from "node:assert/strict";
import { daysBetween, deliverToText, docHtml, invoiceDoc, invoiceLinesFor, purchaseOrderDoc } from "../src/docPrint.ts";

const money = (n: number) => `TSh ${n.toLocaleString("en-US")}`;
const qty = (m: number) => String(m / 1000);

// "Deliver to" carries the business name
assert.equal(deliverToText("Msingi Traders", "Main store"), "Msingi Traders (Main store)");
assert.equal(deliverToText("Msingi Traders", "Arusha depot"), "Msingi Traders (Arusha depot)");
assert.equal(deliverToText("  ", "Main store"), "Main store", "no business name set yet: the location alone");
assert.equal(deliverToText("Msingi Traders", ""), "Msingi Traders (Main store)");

// purchase order: same content as before, deliver-to changed
const po = purchaseOrderDoc({ number: "PO-000013", supplierName: "Uchumi Youth Group", orderDate: "2026-12-09", expectedDate: "2026-12-16", locationName: "Main store", paymentTerms: "3 days", createdByName: "Eloi Laban", approvedByName: "Eloi Laban", note: "", value: 300000,
  lines: [{ name: "Bucket 15L", qtyText: "20 piece", unitCost: 15000, value: 300000 }] }, "Msingi Traders", money);
const poHtml = docHtml(po);
for (const t of ["PURCHASE ORDER PO-000013", "Supplier: <b>Uchumi Youth Group</b>", "Deliver to: Msingi Traders (Main store)", "Payment terms: 3 days", "Ordered by: Eloi Laban", "Approved by: Eloi Laban", "Bucket 15L", "20 piece", "<b>Total order value: TSh 300,000</b> (before VAT)"]) assert.ok(poHtml.includes(t), `PO page has: ${t}`);
assert.ok(!poHtml.includes("Note:"), "no note, no note line");
assert.ok(docHtml({ ...po, note: "Call first" }).includes("Note: Call first"));
// empty optional fields are left out, not printed blank
assert.ok(!docHtml(purchaseOrderDoc({ ...{ number: "PO-1", supplierName: "S", orderDate: "d", expectedDate: "e", locationName: "Main store", paymentTerms: "", createdByName: "", approvedByName: "", note: "", value: 0, lines: [] } }, "B", money)).includes("Payment terms"));

// text is escaped
assert.ok(docHtml({ ...po, meta: [{ label: "Supplier", value: "A <b>&\"B\"", bold: true }] }).includes("A &lt;b&gt;&amp;&quot;B&quot;"));

// dates
assert.equal(daysBetween("2026-12-09", "2026-12-12"), 3); assert.equal(daysBetween("2026-12-09", "2026-12-09"), 0); assert.equal(daysBetween("x", "2026-12-09"), null);

// invoice: same shape as the PO
const inv = { number: "INV-000007", customerName: "Amani Shop", docDate: "2026-12-09", dueDate: "2026-12-16", description: "Sale S-1", net: 100000, vat: 18000, total: 118000, paid: 18000, outstanding: 100000, vatRate: 18, vatTreatment: "standard", status: "open",
  lines: [{ name: "Bucket 15L", qtyText: "5 piece", unitPrice: 20000, net: 100000 }] };
const h = docHtml(invoiceDoc(inv, { name: "Msingi Traders", address: "Arusha", phone: "0700 000 000", tin: "123-456-789", footer: "Thank you for your business" }, money, "Eloi Laban"));
for (const t of ["INVOICE INV-000007", "From: <b>Msingi Traders</b>", "TIN: 123-456-789", "Customer: <b>Amani Shop</b>", "Invoice date: 2026-12-09", "Due date: 2026-12-16", "Payment terms: 7 days", "Issued by: Eloi Laban",
  "<th>Item</th>", "Unit price", "Bucket 15L", "5 piece", "TSh 20,000", "Subtotal: TSh 100,000 (before VAT)</p>", "VAT (18%): TSh 18,000", "<b>Total invoice value: TSh 118,000</b>", "Paid: TSh 18,000", "<b>Balance due: TSh 100,000</b>", "Note: Thank you for your business"]) assert.ok(h.includes(t), `invoice page has: ${t}`);
// a manual invoice with no item lines prints its description as one line
const manual = docHtml(invoiceDoc({ ...inv, lines: [], description: "Consulting, October", net: 50000, vat: 0, total: 50000, paid: 0, outstanding: 50000, vatTreatment: "none" }, { name: "Msingi Traders" }, money));
assert.ok(manual.includes("Consulting, October") && manual.includes("TSh 50,000") && !manual.includes("VAT:"), "no VAT line on a no-VAT invoice");
// cancelled invoice says so and shows no balance
const voidH = docHtml(invoiceDoc({ ...inv, status: "void" }, { name: "Msingi Traders" }, money));
assert.ok(voidH.includes("(CANCELLED)") && !voidH.includes("Balance due"));
assert.ok(docHtml(invoiceDoc({ ...inv, dueDate: "2026-12-09" }, { name: "B" }, money)).includes("Due on receipt"));

// which sale lines belong to which invoice
const L = (name: string, kind: string, vat: string, incl: number, qtyMilli: number, net: number) => ({ name, unit: "pc", kind, vat_treatment: vat, price_includes_vat: incl, qty_milli: qtyMilli, net_tzs: net });
const sale = [L("Bucket", "stock", "standard", 1, 5000, 100000), L("Rice", "stock", "none", 1, 10000, 30000), L("Delivery", "service", "standard", 1, 1000, 10000)];
const goodsStd = invoiceLinesFor({ account_code: "4000", vat_treatment: "standard", amount_includes_vat: 1, net_tzs: 100000 }, sale, qty);
assert.deepEqual(goodsStd, [{ name: "Bucket", qtyText: "5 pc", unitPrice: 20000, net: 100000 }], "only the goods taxed at the standard rate");
assert.equal(invoiceLinesFor({ account_code: "4000", vat_treatment: "none", amount_includes_vat: 1, net_tzs: 30000 }, sale, qty)[0].name, "Rice");
assert.equal(invoiceLinesFor({ account_code: "4100", vat_treatment: "standard", amount_includes_vat: 1, net_tzs: 10000 }, sale, qty)[0].name, "Delivery");
assert.deepEqual(invoiceLinesFor({ account_code: "4000", vat_treatment: "standard", amount_includes_vat: 1, net_tzs: 99999 }, sale, qty), [], "does not add up: print the description instead of guessing");
// a business not registered for VAT: the invoice is "none" even though items carry a VAT setting
assert.equal(invoiceLinesFor({ account_code: "4000", vat_treatment: "none", amount_includes_vat: 1, net_tzs: 130000 }, sale, qty).length, 2);
console.log("docPrint tests passed");
