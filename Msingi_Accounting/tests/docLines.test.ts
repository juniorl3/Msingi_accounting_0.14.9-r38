import assert from "node:assert/strict";
import { allocateNet, lineAmount, linesTotal, qtyToMilli, summariseLines, validateLines } from "../src/docLines.ts";

assert.equal(qtyToMilli("2"), 2000); assert.equal(qtyToMilli("1.5"), 1500); assert.equal(qtyToMilli("0,5"), 500); assert.ok(Number.isNaN(qtyToMilli("abc"))); assert.ok(Number.isNaN(qtyToMilli("0"))); assert.ok(Number.isNaN(qtyToMilli("-1")));
assert.equal(lineAmount({ qtyMilli: 2500, unitPriceTzs: 1000 }), 2500); assert.equal(lineAmount({ qtyMilli: 333, unitPriceTzs: 1000 }), 333);
const ls = [{ description: "Consulting", qtyMilli: 2000, unitPriceTzs: 50000 }, { description: "Transport", qtyMilli: 1000, unitPriceTzs: 15000 }];
assert.equal(linesTotal(ls), 115000); assert.equal(summariseLines(ls), "Consulting (+1 more)"); assert.equal(summariseLines([ls[0]]), "Consulting");
validateLines(ls, 115000);
assert.throws(() => validateLines(ls, 114999), /do not add up/);
assert.throws(() => validateLines([], 0), /at least one/);
assert.throws(() => validateLines([{ ...ls[0], description: " " }], 100000), /Line 1: enter a description/);
assert.throws(() => validateLines([ls[0], { ...ls[1], qtyMilli: 0 }], 100000), /Line 2: enter a quantity/);
assert.throws(() => validateLines([{ ...ls[0], unitPriceTzs: 1.5 }], 3000), /whole TZS/);
assert.throws(() => validateLines(Array(31).fill(ls[0]), 0), /up to 30/);
// printed net amounts always add up to the invoice net
assert.deepEqual(allocateNet([100000, 50000], 150000), [100000, 50000], "prices before VAT: unchanged");
for (const [amts, net] of [[[118000, 59000], 150000], [[1000, 1000, 1000], 2542], [[999, 1, 5000], 5084], [[7, 7, 7], 18]] as Array<[number[], number]>) {
  const out = allocateNet(amts, net); assert.equal(out.reduce((s, a) => s + a, 0), net, `adds up for ${amts}`); assert.ok(out.every(a => a >= 0));
}
assert.deepEqual(allocateNet([118000], 100000), [100000]);
console.log("docLines tests passed");

// lines with different VAT treatment or account are split into separate ledger documents
import { groupInvoiceLines } from "../src/docLines.ts";
const m = (description: string, qty: number, price: number, treatment: any, accountCode: string) => ({ description, qtyMilli: qty * 1000, unitPriceTzs: price, treatment, accountCode });
const g = groupInvoiceLines([m("Consulting", 2, 50000, "standard", "4100"), m("Maize flour", 10, 3000, "exempt", "4000"), m("Training", 1, 20000, "standard", "4100"), m("Rice", 5, 4000, "exempt", "4000"), m("Export", 1, 9000, "zero", "4000")]);
assert.equal(g.length, 3, "three groups: standard services, exempt goods, zero-rated goods");
assert.deepEqual(g.map(x => [x.accountCode, x.treatment, x.entered, x.lines.length]), [["4100", "standard", 120000, 2], ["4000", "exempt", 50000, 2], ["4000", "zero", 9000, 1]], "first-appearance order, sums per group");
assert.equal(groupInvoiceLines([m("A", 1, 100, "none", "4000"), m("B", 1, 200, "none", "4000")]).length, 1, "identical lines stay on one document");
console.log("docLines grouping tests passed");
