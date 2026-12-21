# Milestone v0.14.8 r37: quotations and invoices from stock items

## What was added
- **Quotations** page (Receivables & payables, permission "invoicing"). Table `quotations` / `quotation_lines`, numbers `QUO-000001`.
  - Lines are catalogue items (stock, service, menu) with an editable price. Each line keeps a snapshot of name, unit, VAT treatment.
  - No ledger entry, no stock movement, no reservation.
  - Statuses: draft, sent, accepted, declined, invoiced, cancelled; "expired" is shown when a draft or sent quotation is past its valid-until date (accepted quotations do not expire). Draft and sent quotations can be edited; invoiced and cancelled ones are final.
  - Printable in the purchase-order / invoice layout ("This is a quotation, not a tax invoice").
- **Convert to invoice**: posts a credit sale through the same routine as Quick sale (`sellStock`): invoice(s) per VAT group, stock out at average cost, cost of goods sold, fiscal queue. The quotation is locked first (`converting`) so a double click or second window cannot invoice twice; a failed sale restores the previous status. An interrupted conversion shows a "Put back" action.
- **Sales invoice from stock items**: the New sales invoice window has "From stock items" (default) and "Free lines". Stock short of the quantity blocks posting.
- Fix: a stock sale that splits into several invoices (mixed VAT) now sets `group_ref` so it prints as one combined invoice.
- Version 0.14.8 r37 in `version.ts`, `package.json`, `tauri.conf.json`, `Cargo.toml` and both launchers.

## Tests
`tests/quotesCalc.test.ts` (maths, status rules) and `tests/e2e/quotations.test.ts` (create, validate, edit, status moves, convert, stock and ledger effects, VAT, double-convert and expiry blocked, failed sale restores status, interrupted conversion reset, print).

## Not verified here
The screens were type-checked and built but not run inside the Tauri window; nothing was run on Windows or Mac. User guides updated to r37 (new chapter 20, English and Kiswahili; the Kiswahili needs native review; no new screenshots).

## v0.14.9 r38: Save as PDF
The print preview's "Save as file" saved an .html page. It now offers **Save as PDF** (A4 text PDF, built offline from the preview with jsPDF, `src/htmlPdf.ts`) and keeps **Save as web page**. Tested by rendering a quotation, a 70-row report table (page break, repeated header) and a monospace slip in Chromium and reading the PDFs. Not run in the Tauri window, Windows or Mac. Only Western European letters print (the built-in PDF fonts), other characters show as "?".
