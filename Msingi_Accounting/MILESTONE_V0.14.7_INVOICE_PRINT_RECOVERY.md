# r32 to r36 (v0.14.7): printable invoice, PO "Deliver to", password recovery, protected cloud copy

Version 0.14.7 (was 0.14.6), built on r31. The version is raised so the Windows installer is a real upgrade and the sidebar reads r36. `npm test`, `npm run test:e2e` and `tsc` pass. **Not built with Tauri or run on Windows or Mac**, so the file-dialog and folder-permission parts below are untested on a real machine.

## 1. Printable customer invoice
- **Sales invoices** list has a Print link on every row; the invoice detail window has **Print invoice**. Opens the same print preview as purchase orders (Print / Save as file).
- Same layout as the PO (`src/docPrint.ts` builds both, so they cannot drift apart): From (business, address, phone, TIN from the receipt details), Customer, dates, payment terms (days between invoice and due date), item table, Subtotal, VAT, Total, Paid, **Balance due**, footer line.
- Credit sales list the items sold. A sale that mixes goods and services makes two invoices; each prints only its own lines, and only when they add up exactly to the invoice. Manual invoices and anything that does not add up print the description as one line. Cancelled invoices say CANCELLED and show no balance.
- Supplier bills are unchanged (no print).

## 2. Purchase order
"Deliver to" now reads **Business name (Main store)**, or Business name (warehouse name) for other locations.

## 3. Password recovery (owner)
- A one-time **recovery code** (16 characters, 80 bits, no look-alike letters), shown once at first set-up and printable. Only a salted hash is stored.
- Sign-in has **Forgot password?**: owner username + code + new password. The used code is replaced in the same step and the new one is shown once. Wrong tries lock like sign-in (1 min, doubling to 15). Every use is in the audit log.
- Existing owners: Users > "Make my recovery code".
- Cashiers and managers: the owner resets them in Users (already worked).

## 4. Optional protected copy for the cloud
Backup & restore > **Save protected copy…** makes a fresh backup, encrypts it on this computer (AES-256-GCM, passphrase via PBKDF2-SHA-256, 310,000 rounds) and saves a `.msbak` file where you choose, normally your OneDrive / Google Drive / Dropbox / iCloud folder. The folder is remembered. **Open a protected copy…** decrypts a `.msbak` into the normal backup list; restoring is then the usual RESTORE step. Off unless used; nothing connects to the internet.
- Tauri permissions added (`capabilities/default.json`): `dialog:allow-open`, and read/write limited to Documents > Msingi Backups. **Check on Windows and Mac that the save and open windows work.**
- The plain backup the copy is made from stays in Msingi Backups as before.

## Recommendations (what I did not build, and why)
- **No built-in login to a cloud account.** It needs a registered app with each provider, a server or key handling, privacy and data-protection paperwork, and ongoing support when providers change. A synced folder gives the same result with no accounts inside Msingi and works with any provider.
- **Recovery has no "email me a link"** because the app is offline. The safe answer is the printed code plus a **second owner** account kept by a trusted person. A vendor-issued reset would need an identity-check process first; that is a business decision, not just code.
- **Have a professional review before wide release:** (1) a security reviewer should check the recovery and encryption code (PBKDF2 is acceptable; Argon2 would be stronger but needs a native library); (2) a local IT person or your accountant should set up the habit: weekly protected copy to a cloud folder, monthly copy to a USB drive kept elsewhere, and one **test restore** a quarter; (3) a TRA-aware accountant should confirm the invoice wording and fields (for VAT-registered businesses the legal tax invoice normally comes from the EFD/VFD, so this printout is a customer statement of the sale unless your adviser says otherwise).
- Losing the passphrase means the protected file cannot be opened by anyone. The panel makes the person tick a box saying so.
- New screens are in English; Kiswahili for them still needs a native speaker.

## r33: the recommendations, built in
Owners see a **Keep your books safe** box on the dashboard (nothing shows when all is in order), each with a button to the right screen:
- no recovery code made yet → button makes it right there on the dashboard (shown once, printable)
- fewer than two active owners → Users (add a second owner)
- no protected off-site copy, or the last one is 7+ days old → Backup & restore
- no backup test recorded, or 90+ days old → Backup & restore, where **I tested a restore** records it
Rules are in `src/safetyLogic.ts` with tests. Not built: forced prompts; the invoice legal-wording check stays with your accountant.

## r35: several items or services on one invoice
- **New sales invoice** now takes any number of lines (up to 30): description, quantity (decimals allowed), unit price, with a live line total and invoice total. Remove or add lines freely.
- One invoice posts one journal entry, as before. Lines are stored in a new `document_lines` table (created automatically on start-up; existing data untouched) and print on the invoice as separate rows. If prices include VAT, each printed line is shown net of VAT and the lines add up exactly to the net.
- Supplier bills are unchanged (single amount).
- **Deliberately not done:** a different VAT treatment or income account per line. An invoice has one of each. Mixed goods and services, or mixed VAT rates, should go through **Quick sale on credit**, which already splits them into correctly posted invoices and takes stock off. Per-line tax on a manual invoice needs a design review with your accountant, because it changes the VAT return and the ledger.
- Not run in the real app window; the form layout (five columns) should be checked on a small screen.

## r36: per-line VAT treatment and income account
Each invoice line now has its own **VAT treatment** (when VAT-registered) and **income account**. The VAT rate and "prices include VAT" choice stay per invoice.
- **How it posts:** a ledger document can hold only one VAT treatment and one income account, because the VAT return and income statement read them from it. So lines are grouped by (account, treatment) and each group is posted as its own document (own INV number, journal entry, VAT), all in one transaction: if any line is bad, nothing is posted. Documents from one invoice share a `group_ref` (new column, added automatically).
- **How it prints:** printing any of the documents prints the whole invoice: every line (zero-rated and exempt lines are labelled), summed subtotal, VAT, total, paid and balance, and all the document numbers.
- **Payments** are still recorded per document (the list shows each INV number); the printed invoice sums them. A single combined "pay this invoice" action is not built.
- Cancelling is per document, as before. If only part of a grouped invoice is cancelled, the print shows the remaining parts.
- Tests check the ledger balances, the VAT return classifies standard / exempt / zero-rated sales correctly, VAT integrity checks pass, and the combined print adds up.
- **Not run in the real app window.** Check the line editor on a small screen. Ask your accountant to confirm the VAT return for a mixed invoice before relying on it.

## User guide (man/)
`Msingi_Accounting_User_Guide_r36.pdf` (English, 22 pages) and `Msingi_Accounting_User_Guide_sw_r36.pdf` (Kiswahili, 23 pages) replace the r31 guides. Version stamps, footers and page counts are updated, the contents lists chapter 19, and a new **chapter 19, "What's new in v0.14.7 r36"** covers invoice printing, several lines per invoice (with per-line VAT), the purchase order "Deliver to", the owner recovery code, the protected cloud copy, the owner reminders, and what changes in chapters 6, 8, 11, 13 and 14. The older chapters are unchanged, so they do not yet describe the new features inline. The Kiswahili chapter needs review by a native speaker, and the screenshots in the guide were not retaken.
