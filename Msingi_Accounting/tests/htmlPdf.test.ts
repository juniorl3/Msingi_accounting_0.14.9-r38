import assert from "node:assert/strict";
import { pdfSafe } from "../src/htmlPdf.ts";
import { printFileName } from "../src/printDoc.ts";
assert.equal(pdfSafe("Café – “ok” …"), 'Café - "ok" ...'); assert.equal(pdfSafe("a\u00A0b"), "a b"); assert.equal(pdfSafe("日本"), "??");
assert.equal(printFileName("QUO-000001", "2026-12-19", "pdf"), "QUO-000001-2026-12-19.pdf"); assert.equal(printFileName("Slip", "2026-12-19"), "Slip-2026-12-19.html");
console.log("htmlPdf tests passed");
