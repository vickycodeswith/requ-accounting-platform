# MVP Prioritization & Roadmap

The ordering principle: **nothing ships before the ledger it posts to.** Every module here is a way of generating journal entries, so the engine comes first and everything else plugs into it.

## v1 — "A bookkeeper can close a month" ✅ built

The smallest system that produces a defensible set of financial statements.

| Feature | Status |
|---|---|
| Double-entry engine with balance validation | ✅ |
| Chart of accounts (PH default, customisable) | ✅ |
| Immutable posting + reversal-based corrections | ✅ |
| Fiscal period locking (open / soft-closed / closed) | ✅ |
| JWT auth, refresh rotation, RBAC (5 roles) | ✅ |
| Multi-branch scoping + consolidated reporting | ✅ |
| Customers & vendors | ✅ |
| Invoicing: draft → issue → void, VAT per line | ✅ |
| BIR document numbering (per branch, ATP range) | ✅ |
| Payments with partial + multi-invoice allocation | ✅ |
| Withholding tax on receipts | ✅ |
| P&L, Balance Sheet, Trial Balance, AR aging | ✅ |
| Sales by branch / item / customer | ✅ |
| Audit log on every mutation | ✅ |
| Items with moving-average COGS on sale | ✅ |

**Deliberately excluded from v1:** inventory adjustments UI, bank reconciliation, recurring invoices, the client portal, PDF export. All of them are additive; none of them change the ledger's shape.

## v1.1 — "Money going out" (~3 weeks)

Expenses are half of any real book, and this is what makes ReQu usable as the only system rather than a supplement.

- Vendor bills with a multi-step approval chain (schema ready: `bill_approvals`)
- Expense capture with receipt upload; OCR behind a queue, raw payload kept in `expenses.ocr_data`
- CSV bank statement import with duplicate detection (`bank_transactions.import_hash`)
- Reconciliation screen: suggest matches by amount + date window, confirm in bulk
- AP aging, Cash Flow Statement (indirect method)
- PDF invoice rendering + email delivery
- BIR VAT summary export (2550M/2550Q shape)

## v1.2 — "Stock and procurement" (~4 weeks)

Where a multi-branch trading business stops being able to use a generic tool.

- Purchase orders → goods receipt → bill, with three-way matching
- Inventory adjustments, branch-to-branch transfers, reorder alerts
- FIFO costing alongside moving average (`stock_movements.remaining_qty` already models the layers)
- Landed cost allocation across PO lines — freight, duties, brokerage
- Inventory valuation report; stock movement drill-down

## v1.3 — "Get paid faster" (~3 weeks)

- Recurring invoices (schema ready: `recurring_invoices.line_template`)
- Automated payment reminders (schema ready: `invoice_reminders`)
- Client portal: tokenised link, view invoice, pay online, download OR
- Time tracking → invoice conversion (schema ready: `time_entries`)
- Invoice template customisation and branding

## v2 — Scale (quarter-sized)

- **Payroll-lite** — employees, payroll runs, payslips, SSS/PhilHealth/Pag-IBIG tables, BIR 2316
- **Multi-currency** — FX revaluation at period end, realised/unrealised gain/loss (accounts and rate table already exist; the base-currency columns on `journal_lines` mean reports need no change)
- **Public API + webhooks** — scoped API keys, HMAC-signed events
- **PWA** — offline invoice capture for field staff, sync on reconnect
- **Consolidation** — inter-branch eliminations, segment reporting

## What "done" means for each phase

A phase ships when: the module posts through `postJournalEntry()`, the trial balance still balances under its test fixtures, RBAC covers every new route, and the audit log captures the state transitions. No exceptions for the ledger-adjacent modules.

## Portfolio note

If this is shown as portfolio work, the honest framing is: *"v1 is a working double-entry accounting engine with invoicing, payments, multi-branch RBAC and financial statements — roughly 34 tables and a strict immutability model. Inventory, bank reconciliation and payroll are designed in the schema and stubbed at the API boundary, not built."* The 501 responses on planned routes make that claim verifiable rather than aspirational.
