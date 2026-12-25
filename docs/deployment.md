# Deployment

ReQu is two deployable pieces plus a database. Vercel hosts the frontend well; it is **not** a good fit for the API, which is a long-lived Express process holding a Postgres connection pool.

| Piece | Where | Why |
|---|---|---|
| `apps/web` | **Vercel** | Static SPA build; free tier is genuinely enough |
| `apps/api` | **Render** or Railway | Always-on Node process, no cold starts, no pool exhaustion |
| Postgres | **Neon** or the Render/Railway managed DB | Free tier, scales to paid without migration |

> Running the Express API as Vercel serverless functions is possible but not recommended here: every invocation opens a Prisma connection, and a free Postgres tier runs out of connections quickly. If you later want everything on Vercel, use Neon's serverless driver with connection pooling and expect to restructure the API's entrypoint.

## Order of operations

Deploy the database first, then the API, then the frontend — each needs the previous one's URL.

### 1. Database (Neon)

1. Create a project at [neon.tech](https://neon.tech), region Singapore.
2. Copy the pooled connection string.
3. Keep it — it becomes `DATABASE_URL`.

### 2. API (Render)

The repo includes [`render.yaml`](../render.yaml), so: **New → Blueprint → select the repo**. It creates the web service, generates the JWT secrets, and wires the health check. Two variables are marked `sync: false` and must be pasted in: `DATABASE_URL` (the Neon string from step 1) and `CORS_ORIGIN` (step 4).

To deploy manually instead:

| Setting | Value |
|---|---|
| Build command | `npm ci && npm run db:generate && npm run build -w @requ/api` |
| Pre-deploy command | `npm run migrate:deploy` |
| Start command | `node apps/api/dist/index.js` |
| Health check path | `/api/v1/health` |

Environment variables:

```
NODE_ENV=production
DATABASE_URL=<from step 1>
JWT_ACCESS_SECRET=<openssl rand -base64 48>
JWT_REFRESH_SECRET=<openssl rand -base64 48, different from the above>
CORS_ORIGIN=https://<your-vercel-domain>
LOG_LEVEL=info
```

Migrations run in the **pre-deploy** step on purpose: a failed migration should block the release, not leave a half-migrated schema behind a running server.

Seed the chart of accounts once, from the Render shell:

```bash
npm run db:seed
```

The seed is idempotent — it upserts, so re-running it will not duplicate accounts.

Then immediately change the seeded password — it is published in this repo.

### 3. Frontend (Vercel)

This is a monorepo, so the defaults need two adjustments:

| Setting | Value |
|---|---|
| Root Directory | `apps/web` |
| Include files outside root directory | **enabled** (needed for `packages/shared`) |
| Framework preset | Vite |
| Build command | `npm run build` (from [`apps/web/vercel.json`](../apps/web/vercel.json)) |
| Output directory | `dist` |

Environment variable:

```
VITE_API_URL=https://<your-render-service>.onrender.com/api/v1
```

`vercel.json` already rewrites all non-asset paths to `index.html`; without that, refreshing on `/invoices` returns a 404.

**`VITE_API_URL` is baked in at build time**, not read at runtime. Changing it in the Vercel dashboard does nothing until you redeploy — which is why the API has to exist before this step, or you deploy twice.

### 4. Close the loop

Set `CORS_ORIGIN` on the API to the Vercel domain and redeploy. Then verify:

```bash
curl https://<api-domain>/api/v1/health
# {"status":"ok","version":"0.1.0"}
```

Open the Vercel URL, sign in, and load the dashboard. If the browser console shows a CORS error, `CORS_ORIGIN` does not exactly match the origin — no trailing slash, and the scheme must match.

## Free-tier caveats

- **Render free web services sleep** after 15 minutes idle; the first request then takes ~30 seconds. Fine for a portfolio demo, not for real bookkeeping. Railway's usage-based plan or Render Starter avoids it.
- **Neon free tier** suspends idle compute; the first query after a pause is slow.
- Neither is a reason to redesign anything — they are billing tiers, not architecture.

## Before real financial data goes in

This is a young system. In priority order:

1. **Add the database-level balance constraint.** The debit = credit rule is enforced in `postJournalEntry()` today. A deferred constraint trigger should enforce it in Postgres too, so no future code path can bypass it. See [schema.md](schema.md).
2. **Set up automated backups.** Neon has point-in-time restore; turn it on. Accounting data loss is unrecoverable in a way that most app data is not.
3. **Rotate the seeded credentials** and delete the demo organization.
4. **Add ledger integration tests** against a real Postgres in CI — post, reverse, assert the trial balance still balances.
