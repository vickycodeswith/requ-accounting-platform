# Architecture

## Project structure

```
ReQu/
├── apps/
│   ├── api/                      # Express + TypeScript backend
│   │   ├── src/
│   │   │   ├── config/env.ts     # Zod-validated environment; fails fast at boot
│   │   │   ├── lib/              # errors, logger
│   │   │   ├── middleware/       # authenticate, requirePermission, audit, error
│   │   │   ├── modules/          # one folder per domain
│   │   │   │   ├── ledger/       # ← posting engine + document numbering
│   │   │   │   ├── auth/  accounts/  journal/
│   │   │   │   ├── invoices/  payments/  contacts/  items/
│   │   │   │   └── reports/
│   │   │   ├── routes/index.ts   # mounts every router; 501s the planned ones
│   │   │   ├── app.ts            # express app (testable, no listen)
│   │   │   └── index.ts          # server bootstrap + graceful shutdown
│   │   └── tests/
│   └── web/                      # React + Vite + Tailwind frontend
│       └── src/
│           ├── lib/api.ts        # fetch wrapper: auth, refresh, branch header
│           ├── lib/auth.tsx      # session context + permission checks
│           ├── components/       # AppShell, UI primitives
│           └── pages/
├── packages/
│   ├── db/                       # Prisma schema, migrations, seed
│   │   ├── prisma/schema.prisma
│   │   ├── prisma/chart-of-accounts.ts
│   │   └── prisma/seed.ts
│   └── shared/                   # used by BOTH api and web
│       └── src/
│           ├── money.ts          # Decimal helpers, proportional allocation
│           ├── tax.ts            # VAT inclusive/exclusive, withholding
│           ├── permissions.ts    # role → permission matrix
│           └── schemas.ts        # Zod contracts = the API's request shapes
└── docs/
```

A module folder holds `*.routes.ts` (HTTP: validate, authorise, respond) and `*.service.ts` (business logic and transactions). Routes never touch Prisma for anything that posts; services never touch `req`/`res`. That split is what makes the ledger testable without HTTP.

`packages/shared` is deliberately the only place tax and money math lives. The invoice total shown in the browser and the invoice total posted to the ledger are computed by the same function, so they cannot drift.

## Key decisions

**Why a monorepo.** The API and the web app share the permission matrix and the money/tax math. Duplicating VAT rounding across two repos is how a system ends up with an invoice that displays ₱1,120.00 and posts ₱1,119.99.

**Why Prisma.** Typed queries across ~30 tables, and migrations that are reviewable in a PR. The two places raw SQL is right — `SELECT … FOR UPDATE` on the number series, and the report aggregations — drop to raw or `groupBy` deliberately.

**Why one posting function.** `postJournalEntry()` is the single door into the ledger. Balance validation, period locking, account checks, and cached-balance maintenance live there and nowhere else. Any module that posts must go through it; that constraint is worth more than any amount of downstream validation.

**Why reversal instead of edit.** An accounting system whose history can change is not an accounting system. Editing a posted invoice would silently rewrite last quarter's P&L. So posted entries are immutable, corrections are new entries, and `status = REVERSED` plus `reversal_of_id` makes the pair legible in the audit trail.

**Why decimal strings on the wire.** `0.1 + 0.2 !== 0.3` is a rounding error in a shopping cart and a compliance problem in a VAT return. Money is `Decimal` in the app, `numeric` in the database, and a string in JSON.

**Why the branch header instead of a URL segment.** Branch scope is a *view* over the same data, not a different resource. `X-Branch-Id` present narrows every query; absent means consolidated. One route set serves both, and the consolidation reports come free.

## Request lifecycle

```
request
  → helmet, cors, rate limit
  → authenticate      (verify JWT → re-read membership → resolve branch scope)
  → auditLog          (queues an audit row on successful mutations)
  → requirePermission (role → permission matrix)
  → route handler     (Zod parse)
  → service           (prisma.$transaction → postJournalEntry)
  → errorHandler      (AppError / ZodError / Prisma error → typed JSON)
```

The membership is re-read from the database on every request rather than trusted from the token, so revoking someone's access takes effect immediately instead of at token expiry. It costs one indexed lookup.

## Deployment

| Piece | Target | Notes |
|---|---|---|
| Web | Vercel / Netlify | Static build; set `VITE_API_URL` |
| API | Railway / Render / Fly | `npm run build -w @requ/api && npm start -w @requ/api` |
| Database | Neon / Supabase / Railway | Run `npm run migrate:deploy` on release |
| Files | S3 / Supabase Storage | `attachments.storage_key` holds the object key |

Health check: `GET /api/v1/health`.

## Testing strategy

- **Pure math** (`apps/api/tests/accounting-math.test.ts`) — VAT inclusive/exclusive, withholding, proportional allocation. Runs with no database.
- **Ledger integration** (next) — post, reverse, assert the trial balance still balances; assert a closed period rejects.
- **RBAC** (next) — table-driven: every route × every role.

The invariant every test suite should end on: *sum of debits equals sum of credits*.
