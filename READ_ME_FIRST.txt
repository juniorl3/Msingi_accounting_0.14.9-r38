MSINGI ACCOUNTING v0.14.9 r38 - SAVE AS PDF

NEW IN v0.14.9
- Every print preview (invoices, quotations, purchase orders, reports, slips) now has a "Save as PDF" button that saves a real .pdf file. "Save as web page" (.html) is still there as a backup.
- The number changed to 0.14.9 so the Windows installer treats it as an upgrade: run BUILD_WINDOWS.bat again from THIS folder.
- Not yet checked inside the real app window; if a PDF looks wrong, use Save as web page and print that to PDF, and tell me what looked wrong.

--- v0.14.8 r37 notes follow ---

MSINGI ACCOUNTING v0.14.8 r37 - QUOTATIONS AND INVOICES FROM STOCK ITEMS

NEW IN v0.14.8 (on top of v0.14.7 r36)
- Quotations (sidebar: Quotations). Pick items from your stock list, set quantities and prices, print the quotation, and track it: draft, sent, accepted, declined, expired, invoiced. A quotation does not touch the ledger or stock.
- Convert to invoice: one click on an accepted or open quotation posts the customer invoice and takes the stock off at average cost. It cannot be invoiced twice.
- New sales invoice now starts "From stock items" (search by name, code or barcode, price and stock shown). "Free lines" is still there for services and other charges.
- A sale with mixed VAT that makes several invoices prints as one combined invoice.
- The version is "v0.14.8 r37". The number changed so the Windows installer treats it as an upgrade: run BUILD_WINDOWS.bat again from THIS folder.
- The user guides in Msingi_Accounting/man (English and Kiswahili) are updated to r37 with a new chapter 20.
- Apple Silicon build fix: .github/workflows/ci-release.yml (replace the one in your GitHub repo with this) makes the Apple Silicon Mac build optional, uses the macos-14 runner and a 60-minute limit, so a missing runner no longer blocks the Windows and Intel release. If the arm64 file is missing, use "Re-run all jobs" later. build.yml has the same change.
- The page heading now reads Small and Medium Enterprises.
- See Msingi_Accounting/MILESTONE_V0.14.8_QUOTATIONS_STOCK_INVOICES.md.

--- v0.14.7 r36 notes follow ---

MSINGI ACCOUNTING v0.14.7 r36 - INVOICE PRINT, MULTI-LINE INVOICES, RECOVERY CODE, PROTECTED CLOUD COPY

NEW IN v0.14.7 (on top of v0.14.6 r31)
- Sales invoices can be printed in the same layout as the purchase order. A new invoice takes several items or services, each with its own VAT treatment and income account.
- Purchase order "Deliver to" reads Business name (Main store).
- Owners get a one-time password recovery code (Forgot password? on the sign-in screen) and a dashboard reminder box.
- Backup & restore can save an optional password-protected copy to a cloud-synced folder.
- The sidebar and Settings > About show "v0.14.7 r36". If you still see r31, you are running an OLD build: on Windows run BUILD_WINDOWS.bat again from THIS folder, uninstall or install over the old app, and open the new one. The version number changed (0.14.6 to 0.14.7) so the Windows installer treats it as an upgrade.
- The user guides in Msingi_Accounting/man (English and Kiswahili) are updated to r36, with a new chapter 19.
- See Msingi_Accounting/MILESTONE_V0.14.7_INVOICE_PRINT_RECOVERY.md.

--- v0.14.6 r31 notes follow ---

MSINGI ACCOUNTING v0.14.6 r31 - ROLES, STOCK LOCATIONS AND LONG-LIST FILTERS

NEW IN r31 (on top of v0.14.6)
- Roles: the owner can create, edit and delete named roles (Users > Roles), including READ-ONLY roles, and give any person any role. Changing a role updates everyone who has it. A role in use cannot be deleted. Ready-made roles are provided (Manager, Cashier, Accountant read-only, Stock viewer read-only and the buying jobs). Existing people keep their rights; those matching a ready-made role exactly are linked to it.
- Stock locations: transfer button and per-item Move; Receive stock, opening stock, import and Adjust stock can name a location; per-location columns, valuation, stock-taking by place and an Insights "move stock" suggestion. The choices only appear when there is more than one location.
- Search, category and status filters on Stock, Stock levels and Stock locations; scrolling lists; movements paging.
- The sidebar and Settings > About show "v0.14.6 r31".
- Still unverified here: the Rust build, Windows/Mac runs, the DigiTax sandbox and the look of the new screens in the real app. Keep the earlier warnings below.

--- v0.14.6 notes follow ---

MSINGI ACCOUNTING v0.14.6 - ONE RUST-OWNED DATABASE CONNECTION

NEW IN v0.14.6
- The database layer was rebuilt: the Tauri SQL plugin's connection pool is gone; Rust owns ONE SQLite connection and a transaction cannot be split across connections. See Msingi_Accounting/MILESTONE_V0.14.6_NATIVE_DATABASE.md.
- The Rust database code has NEVER been built with the real Rust libraries or run on Windows/Mac. Expect that the first build may need a fix: send me the error. Do not call the database-busy problem resolved until Msingi_Accounting/WINDOWS_ACCEPTANCE_TEST.md (section G too) passes on a copy of your data.
- Database health check corrected: no answer is now a failure, and it can no longer hang behind a stuck save.
- Lockfiles package-lock.json and src-tauri/Cargo.lock from a real v0.14.6 build are included. Keep them with the source.
- Fallback: Msingi_Accounting_v0.14.5_Database_Reliability_r5.zip reads the same data file.

--- v0.14.5 notes follow ---

MSINGI ACCOUNTING v0.14.5 - DATABASE RELIABILITY AND RELEASE HYGIENE

NEW IN v0.14.5
- Response to the Windows Inspection Report: stronger checking that each save stays on one database connection, rollback failures are no longer hidden, and a new "Database connection is healthy" check.
- Launcher labels corrected; the Windows builder creates package-lock.json on first build (KEEP that file); CI now runs both test suites.
- NOT certified: the "database is busy" problem is mitigated and tested against a model, not proven fixed on Windows. Follow Msingi_Accounting/WINDOWS_ACCEPTANCE_TEST.md on a copy of your data before relying on it.
- Windows installer: optional code-signing switch, installer checksum/signature report and an install test were added. NO certificate was available, so no signed installer exists. See Msingi_Accounting/WINDOWS_INSTALLER_AND_SIGNING.md.
- See Msingi_Accounting/MILESTONE_V0.14.5_DATABASE_RELIABILITY.md.

--- previous release notes follow ---

MSINGI ACCOUNTING v0.14.4 - WINDOWS FIXES

NEW IN v0.14.4
- "Database is busy" on sales and imports: the app now detects and repairs the connection fault behind it.
- Item import: quantities are no longer lost (more column names understood; works with Msingi's own export), clear errors, warnings and a success summary inside the dialog.
- Messages now appear above dialogs. Saving a file now says where it went.
- The window opens maximised so Complete sale and the menu are not hidden by the taskbar; Quick sale adapts to narrow windows.
- See Msingi_Accounting/MILESTONE_V0.14.4_WINDOWS_IMPORT_FIXES.md. Not yet run on Windows by me: please test on your PC and report anything that still fails.

--- previous release notes follow ---

MSINGI ACCOUNTING v0.14.3 - PERIOD LOCK, YEAR-END CLOSE, CASH FLOW

NEW IN v0.14.3 (General Ledger > Compare, reconcile & checks)
- Period lock: no posting on or before a chosen date (owner only).
- Year-end close with preview, and Reopen last close.
- Cash-flow statement (indirect method) that shows whether it ties to your cash.
- Journal numbers can no longer collide when two things post at once.
- Two new tables only. BACK UP BEFORE INSTALLING and before closing a real year.
- See Msingi_Accounting/MILESTONE_V0.14.3_PERIOD_CLOSE_CASHFLOW.md for scope, tests and what is NOT verified (screens not clicked through, no installer built).

--- previous release notes follow ---

MSINGI ACCOUNTING v0.14.2 - ACCOUNTING CONTROLS UPDATE

NEW IN v0.14.2
- General Ledger > Compare, reconcile & checks: comparative periods, account activity reports, account reconciliation (with undo), ledger posting checks.
- Dates must be real calendar dates. Manual journals can no longer post to Accounts Receivable, Accounts Payable or Inventory (use invoices, bills, payments, stock).
- Two new tables only. Back up before installing.
- See Msingi_Accounting/MILESTONE_V0.14.2_ACCOUNTING_CONTROLS.md for scope, tests and what is NOT verified (screens not yet clicked through; no installer built).

--- previous release notes follow ---

MSINGI ACCOUNTING v0.14.0 - FINANCIAL INSIGHTS AND PURCHASING UPDATE

NEW IN v0.14.0
- Management > Insights & alerts: alerts and exceptions, 13-week cash forecast, 12-month trend, budgets, profit by customer, supplier spend.
- Stock & sales > Purchasing: purchase orders, goods received (with freight / landed cost), supplier returns with debit notes, supplier statements.
- New checks on Financial reports for purchase orders and debit notes.
- New tables only; no existing data is changed. Back up before installing, as always.
- See Msingi_Accounting/MILESTONE_V0.14.0_INSIGHTS_PURCHASING.md for scope, what was tested and what was not.
- NOT yet built or run on Windows: this source update has not been compiled into an installer or clicked through. Run BUILD_WINDOWS.bat and test the new pages on a copy of your data first.

--- previous release notes follow ---

MSINGI ACCOUNTING v0.13.9 — SQLITE DATABASE-LOCK HARDENING UPDATE

This package contains the Msingi Accounting source project and build helpers.

NEW IN v0.13.9
- SQLite busy timeout increased to 8 seconds for transient Windows file locks.
- WAL journal mode enabled to reduce reader/writer contention.
- SQLite synchronous and foreign-key settings initialized at database open.
- Existing application-level database queue and transaction rollback handling retained.
- Existing customer database is preserved; no schema migration is introduced.
- See Msingi_Accounting/MILESTONE_V0.13.9_DATABASE_LOCK_HARDENING.md for important verification limitations.

WINDOWS — TWO BATCH FILES
1. Extract the complete ZIP. Keep BUILD_WINDOWS.bat, RUN_MINGI.bat and the Msingi_Accounting folder together.
2. BUILD_WINDOWS.bat: checks the build tools, installs project dependencies and builds the Windows .exe/.msi installer.
3. RUN_MINGI.bat: starts the development version from source. It is not the normal installed-app launcher.

Windows build requirements:
- Windows 10/11 64-bit.
- Node.js 20 or newer (LTS recommended): https://nodejs.org/
- Rust stable and Cargo: https://rustup.rs/
- Visual Studio Build Tools with the "Desktop development with C++" workload.
- Internet access for downloading dependencies.

To build: double-click BUILD_WINDOWS.bat, review the checks, then type BUILD when prompted.
Installer output is under Msingi_Accounting\src-tauri\target\x86_64-pc-windows-msvc\release\bundle.
The installer is not code-signed; Windows SmartScreen may display a warning.

To run from source for development: double-click RUN_MINGI.bat. Keep its console window open while using the app.

MAC BUILD
The existing BUILD_Msingi_Accounting.command file is retained unchanged. It is intended for the supported Intel Mac build workflow described in that script.

DATA SAFETY
Back up the existing Msingi database before installing an update. Do not delete or replace the customer database to troubleshoot a lock error.

VERIFICATION STATUS
- ZIP contents and batch-file presence were checked after packaging.
- The Windows batch scripts were reviewed as text but were not executed on Windows here.
- The Windows installer was not compiled or runtime-tested in this environment.
- This v0.13.9 update hardens transient SQLite locking. It does not claim to eliminate every SQLx pooled-connection transaction edge case; review the Rust-side plugin patch recommendation in the v0.13.9 milestone before commercial release.
