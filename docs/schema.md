# Database Schema

Postgres, defined in [`packages/db/prisma/schema.prisma`](../packages/db/prisma/schema.prisma). 34 tables and 22 enums in five groups.

## Design rules

1. **Every business table carries `organization_id`.** Tenancy is enforced in the query layer, and the org id always comes from the JWT — never from user input.
2. **Money is `numeric(18,4)`.** Never float. Four decimals so unit costs and FX survive rounding; presentation rounds to 2.
3. **Posted history is append-only.** `journal_entries` and `journal_lines` are written once. Corrections post a reversal. Nothing that has hit the ledger is ever UPDATEd or DELETEd.
4. **Denormalised totals are derived, not authoritative.** `accounts.cached_balance`, `invoices.balance_due`, and `inventory_levels.quantity_on_hand` exist for fast lists; every report recomputes from the ledger, so a cache bug can never corrupt a statement.
5. **Analytical dimensions live on the journal line.** `branch_id`, `contact_id`, `item_id`, `tax_code_id` on `journal_lines` are what make "sales by branch / product / customer" a single grouped query instead of a union across document tables.

## Groups

### Tenancy and access
`organizations` → `branches`, and `users` ↔ `memberships` ↔ `branch_access`.

A user has one membership per organization carrying an org-wide role. `all_branches = false` narrows them to the branches listed in `branch_access`, which may also override the role per branch — a bookkeeper who is STAFF everywhere but ACCOUNTANT for their own branch. `refresh_tokens` stores only SHA-256 hashes.

### Ledger
`accounts` (self-referencing tree, typed and subtyped) → `journal_entries` → `journal_lines`, with `fiscal_periods`, `exchange_rates`, and `audit_logs`.

`accounts.system_key` marks the accounts the posting rules resolve by name — `accounts_receivable`, `output_vat`, `cogs`, `retained_earnings`. These cannot be deleted or retyped, which is what lets invoicing post correctly against any customised chart.

`journal_lines` stores both transaction-currency (`debit`/`credit`) and base-currency (`base_debit`/`base_credit`) amounts. Reports only ever sum the base columns, so multi-currency is a data concern rather than a reporting one.

`fiscal_periods.status` gates posting: `OPEN` → anyone, `SOFT_CLOSED` → owners and accountants only, `CLOSED` → nobody.

### Contacts, tax, numbering
One `contacts` table serves customers and vendors (`is_customer` / `is_vendor`), because in practice the same company is often both.

`tax_codes` covers output VAT, input VAT, and expanded withholding in one shape, each pointing at the ledger account it accrues to and carrying its BIR ATC code for filing.

`document_series` implements BIR's gapless, pre-authorised numbering: per branch, per document type, with the ATP range and permit number stored alongside. Numbers are drawn under `SELECT … FOR UPDATE` inside the document's own transaction.

### Items and inventory
`items` → `inventory_levels` (position per branch) and `stock_movements` (append-only stock ledger, doubling as FIFO cost layers via `remaining_qty`).

`items.average_cost` carries the moving-average cost used for COGS at the moment of sale, so gross margin is correct on the invoice rather than at month-end.

### Documents
`invoices`/`invoice_lines`, `bills`/`bill_lines`, `purchase_orders`/`purchase_order_lines`, `expenses`, and `payments` → `payment_allocations`.

`payment_allocations` is the join that makes partial payments, lump-sum settlements, and unapplied advances work: one payment splits across many invoices or bills, and whatever is left over sits on the payment as `unapplied_amount`.

Every document that posts stores its `journal_entry_id`, which is the drill-down path from any report figure back to the source document.

## The one invariant worth naming

For every journal entry: `Σ debit = Σ credit`, and for every account: `balance = Σ(debit − credit) × normal-sign`. If `/reports/trial-balance` ever returns `isBalanced: false`, something has written to the ledger outside `postJournalEntry()` — that is the bug to look for first.

## Migrations

```bash
npm run migrate          # dev: create + apply a migration
npm run migrate:deploy   # prod: apply pending migrations
npm run db:seed          # demo org, PH chart of accounts, tax codes, series
```

A deferred constraint trigger enforcing the debit/credit balance at the database level belongs in the first hand-written migration — the service enforces it today, but the database should be the last line of defence.
