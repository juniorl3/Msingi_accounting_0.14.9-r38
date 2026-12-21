import assert from "node:assert/strict";
import { CAN_CONVERT, CAN_EDIT, checkQuoteDates, effectiveStatus, newRow, NEXT_STATUS, pricedLines, priceText, quoteTotals } from "../src/quotesCalc.ts";
import type { ItemLite } from "../src/quotesCalc.ts";

const item = (id: number, name: string, kind: ItemLite["kind"], price: number, vat: ItemLite["vat_treatment"], incl = 1): ItemLite => ({ id, name, unit: "pc", kind, price_tzs: price, price_includes_vat: incl, vat_treatment: vat });
const items = new Map([[1, item(1, "Bucket", "stock", 20000, "standard", 0)], [2, item(2, "Rice", "stock", 3000, "exempt")], [3, item(3, "Delivery", "service", 5000, "standard", 1)], [4, item(4, "Tea export", "stock", 9000, "zero")]]);

// rows -> priced lines
const ok = pricedLines([{ itemId: 1, qty: "5", price: "20,000" }, { itemId: 2, qty: "2.5", price: "3000" }], items);
assert.equal(ok.error, null); assert.deepEqual(ok.lines.map(l => [l.qtyMilli, l.unitPriceCents]), [[5000, 2000000], [2500, 300000]]);
for (const [rows, re] of [[[], /at least one/], [[{ itemId: 9, qty: "1", price: "1" }], /no longer exists/], [[{ itemId: 1, qty: "0", price: "5" }], /Bucket: Enter a quantity/], [[{ itemId: 1, qty: "1", price: "" }], /enter the price/], [[{ itemId: 1, qty: "1", price: "-5" }], /enter the price/], [[{ itemId: 1, qty: "1", price: "1.234" }], /2 decimal/], [[{ itemId: 1, qty: "1.2345", price: "5" }], /3 decimal/]] as Array<[any[], RegExp]>) assert.match(pricedLines(rows, items).error ?? "", re);
assert.equal(newRow(items.get(1)!).price, "20000"); assert.equal(priceText(150050), "1500.50"); assert.equal(priceText(2000000), "20000");

// totals: bucket 5 x 20,000 before VAT (+18%), rice 10 x 3,000 exempt, delivery 1 x 5,000 incl VAT, export 1 x 9,000 zero-rated
const L = pricedLines([{ itemId: 1, qty: "5", price: "20000" }, { itemId: 2, qty: "10", price: "3000" }, { itemId: 3, qty: "1", price: "5000" }, { itemId: 4, qty: "1", price: "9000" }], items).lines;
const t = quoteTotals(L, true, 18);
assert.equal(t.vat, 18000 + Math.round(5000 * 18 / 118), "VAT on the standard-rate groups only");
assert.equal(t.gross, 118000 + 30000 + 5000 + 9000); assert.equal(t.net + t.vat, t.gross);
assert.equal(t.perLineNet.reduce((s, n) => s + n, 0), t.net, "line nets add up to the net");
assert.equal(t.perLineNet[0], 100000); assert.equal(t.perLineNet[1], 30000); assert.equal(t.perLineNet[3], 9000);
// not VAT-registered: no VAT anywhere
const n = quoteTotals(L, false, 18); assert.equal(n.vat, 0); assert.equal(n.gross, 100000 + 30000 + 5000 + 9000);
// two lines in one group share the group net exactly
const two = pricedLines([{ itemId: 3, qty: "1", price: "1000" }, { itemId: 3, qty: "1", price: "2001" }], items).lines;
const tt = quoteTotals(two, true, 18); assert.equal(tt.perLineNet.reduce((s, x) => s + x, 0), tt.net);

// status rules
assert.equal(effectiveStatus("sent", "2026-12-01", "2026-12-17"), "expired"); assert.equal(effectiveStatus("sent", "2026-12-17", "2026-12-17"), "sent");
assert.equal(effectiveStatus("accepted", "2026-01-01", "2026-12-17"), "accepted", "accepted quotations do not expire"); assert.equal(effectiveStatus("converted", "2026-01-01", "2026-12-17"), "converted");
assert.deepEqual(NEXT_STATUS.converted, []); assert.deepEqual(NEXT_STATUS.cancelled, []); assert.ok(!CAN_CONVERT.includes("declined") && !CAN_CONVERT.includes("cancelled") && CAN_CONVERT.includes("accepted")); assert.deepEqual(CAN_EDIT, ["draft", "sent"]);
assert.equal(checkQuoteDates("2026-12-17", "2026-12-31"), null); assert.match(checkQuoteDates("2026-12-17", "2026-12-16") ?? "", /before/); assert.match(checkQuoteDates("", "2026-12-16") ?? "", /quotation date/); assert.match(checkQuoteDates("2026-12-17", "2026-13-40") ?? "", /valid until/);
console.log("quotesCalc tests passed");
