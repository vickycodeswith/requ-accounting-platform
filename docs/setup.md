# Setup

## Requirements

- Node.js 20+
- PostgreSQL 14+ (local, or a Neon/Supabase/Railway URL)

## Install

```bash
git clone https://github.com/HarvzReQu/ReQu.git
cd ReQu
npm install

cp .env.example .env
# Set DATABASE_URL, then generate two secrets:
#   openssl rand -base64 48    → JWT_ACCESS_SECRET
#   openssl rand -base64 48    → JWT_REFRESH_SECRET

npm run db:generate    # Prisma client
npm run migrate        # create the schema
npm run db:seed        # demo org + PH chart of accounts + tax codes
npm run dev            # api on :4000, web on :5173
```

Seed credentials: `owner@requ.local` / `requ-dev-password` (override with `SEED_USER_EMAIL` / `SEED_USER_PASSWORD`).

## Local Postgres in one line

```bash
docker run --name requ-db -e POSTGRES_PASSWORD=postgres -p 5432:5432 -d postgres:16
createdb -h localhost -U postgres requ   # or: docker exec requ-db createdb -U postgres requ
```

## Commands

| Command | Does |
|---|---|
| `npm run dev` | API and web together |
| `npm run dev:api` / `npm run dev:web` | One at a time |
| `npm run migrate` | Create and apply a dev migration |
| `npm run migrate:deploy` | Apply pending migrations (production) |
| `npm run db:seed` | Reseed the demo organization |
| `npm run db:studio` | Prisma Studio |
| `npm test` | Vitest across workspaces |
| `npm run typecheck` | `tsc --noEmit` across workspaces |
| `npm run build` | Build everything |

## Smoke test

```bash
API=http://localhost:4000/api/v1

TOKEN=$(curl -s -X POST $API/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"owner@requ.local","password":"requ-dev-password"}' \
  | node -pe 'JSON.parse(require("fs").readFileSync(0)).accessToken')

curl -s $API/accounts -H "Authorization: Bearer $TOKEN" | head -c 400
curl -s "$API/reports/trial-balance?from=2026-01-01&to=2026-12-31" \
  -H "Authorization: Bearer $TOKEN"
```

A freshly seeded database returns an empty, balanced trial balance — that is the expected starting state.

## Troubleshooting

**`Invalid environment configuration`** — the API validates `.env` at boot and prints the offending keys. JWT secrets must be at least 32 characters.

**`Missing system account "accounts_receivable"`** — the chart of accounts was not seeded, or the system account was deleted. Re-run `npm run db:seed`.

**`No active number series for SALES_INVOICE`** — the branch has no `document_series` row. The seed creates them; new branches need one per document type.

**`Entry is out of balance`** — working as designed. The `details` object shows the debit total, credit total, and the difference.
