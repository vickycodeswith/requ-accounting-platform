# Contributing to ReQu

Thanks for considering a contribution to ReQu. This doc covers how to get set up and what to expect from the workflow.

## Ways to Contribute

- **Code** — new features, bug fixes, performance improvements
- **Docs** — setup guides, API docs, tutorials
- **Design** — UI/UX feedback, mockups
- **Testing** — writing tests, reporting bugs
- **Localization** — translations, regional tax/compliance logic (e.g. non-PH tax rules)

## Development Setup

1. Fork and clone the repo
2. Install dependencies: `npm install`
3. Copy `.env.example` to `.env` and fill in local values
4. Generate the Prisma client: `npm run db:generate`
5. Run migrations: `npm run migrate`
6. Seed a demo organization: `npm run db:seed`
7. Start the dev servers: `npm run dev`

Full details, including a one-line Docker Postgres and a smoke test, are in [docs/setup.md](docs/setup.md).

## Accounting Rules (read before touching the ledger)

These are not style preferences. Violating them corrupts financial statements.

1. **Post through `postJournalEntry()`.** It is the only door into the ledger. Balance validation, fiscal period locking, account checks, and cached-balance maintenance live there. Do not write to `journal_entries` or `journal_lines` directly.
2. **Posted entries are immutable.** Correct by posting a reversal, never by editing or deleting. If a feature seems to require an edit, it needs a reversal plus a new entry instead.
3. **Money is `Decimal`, never `number`.** Use the helpers in `packages/shared/src/money.ts`. Money crosses the wire as a string and is stored as `numeric(18,4)`.
4. **Tax math lives in `packages/shared/src/tax.ts`.** Both the API and the web app import it so displayed and posted totals cannot diverge.
5. **Every query is scoped by `organizationId` from the JWT.** Never from a URL, a body field, or a header.
6. **Reports read the ledger, not the caches.** `cached_balance` and `balance_due` are conveniences; a statement must be reproducible from `journal_lines` alone.

A PR that adds a module which posts to the ledger should include a test asserting the trial balance still balances afterwards.

## Branching & Commits

- Branch naming: `feature/short-description`, `fix/short-description`, `docs/short-description`
- Keep commits focused and descriptive
- Reference related issues in your PR description (e.g. `Closes #12`)

## Pull Requests

1. Make sure your branch is up to date with `main`
2. Include tests for new functionality where applicable
3. Update relevant docs if behavior changes
4. Open the PR with a clear summary of what changed and why
5. Be responsive to review feedback — small iterative PRs are easier to merge than large ones

## Code Style

- TypeScript strict mode on the frontend and backend
- Run `npm run typecheck` and `npm test` before pushing
- Prefer explicit types over `any`
- Routes validate and authorise; services hold the business logic and own the transaction. Routes should not import Prisma for anything that posts.
- Comment the *why*, not the *what* — especially around accounting decisions a future reader would otherwise be tempted to "simplify"

## Reporting Bugs

Open an issue with:
- Steps to reproduce
- Expected vs actual behavior
- Environment details (browser, Node version, OS)

For anything that produces a wrong number, include the journal entry id or invoice number — the audit trail makes these reproducible.

## Code of Conduct

Be respectful, assume good intent, and keep discussions constructive. This is a community project — treat it like one.
