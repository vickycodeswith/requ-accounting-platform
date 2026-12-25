# ReQu API

Base URL: `/api/v1` · JSON in, JSON out · Bearer auth.

## Conventions

| Concern | Rule |
|---|---|
| Auth | `Authorization: Bearer <accessToken>`. Access tokens last 15 min; refresh tokens rotate on use. |
| Tenancy | The organization is taken from the token, never from the URL or body. There is no way to read another org's data by changing an id. |
| Branch scope | Optional `X-Branch-Id` header. Present → the request is scoped to that branch. Absent → consolidated across every branch the user may see. |
| Money | Sent and returned as **decimal strings** (`"1120.00"`), never JSON numbers. |
| Dates | `YYYY-MM-DD` for business dates; ISO-8601 timestamps for audit fields. |
| Lists | `?page=1&pageSize=50`, response `{ data: [...], meta: { page, pageSize, total } }`. |
| Single | `{ data: {...} }`. |
| Errors | `{ error: { code, message, details? } }` with a meaningful HTTP status. |

### Error codes

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Zod rejected the payload; `details` has the field map. |
| 401 | `UNAUTHORIZED` | Missing, expired, or revoked token. |
| 403 | `FORBIDDEN` | Role lacks the permission, or the branch is out of scope. |
| 404 | `NOT_FOUND` | Not found *within your organization*. |
| 409 | `CONFLICT` / `DUPLICATE` | Unique constraint, exhausted number series, system-account edit. |
| 422 | `LEDGER_RULE_VIOLATION` | Unbalanced entry, closed period, voiding a paid invoice. |
| 429 | — | Rate limited (300 req/min; 10 login attempts per 15 min). |
| 501 | `NOT_IMPLEMENTED` | Route reserved for a later phase; `details.plannedRoutes` lists the shape. |

---

## Auth

| Method | Path | Notes |
|---|---|---|
| `POST` | `/auth/login` | `{ email, password, organizationId? }` → tokens + org list |
| `POST` | `/auth/refresh` | Rotates the refresh token; the old one is burned |
| `POST` | `/auth/logout` | Revokes the presented refresh token |
| `GET` | `/auth/me` | User, organization, visible branches, role, permission list |

## Ledger

| Method | Path | Permission |
|---|---|---|
| `GET` | `/accounts?type=&includeArchived=` | `account:read` |
| `POST` | `/accounts` | `account:manage` |
| `PATCH` | `/accounts/:id` | `account:manage` — system accounts: name only |
| `DELETE` | `/accounts/:id` | `account:manage` — archives, never deletes |
| `GET` | `/journal-entries?from=&to=&status=&accountId=` | `journal:read` |
| `GET` | `/journal-entries/:id` | `journal:read` |
| `POST` | `/journal-entries` | `journal:create` (`post: true` needs `journal:post`) |
| `POST` | `/journal-entries/:id/post` | `journal:post` — draft → posted |
| `POST` | `/journal-entries/:id/reverse` | `journal:reverse` — writes a mirror entry |

There is no `PATCH` or `DELETE` for a posted journal entry. That is the point.

## Sales

| Method | Path | Permission |
|---|---|---|
| `GET` | `/invoices?status=&contactId=&from=&to=&search=` | `invoice:read` |
| `GET` | `/invoices/:id` | `invoice:read` |
| `POST` | `/invoices` | `invoice:create` — creates a DRAFT, no ledger effect |
| `POST` | `/invoices/:id/issue` | `invoice:send` — posts AR / revenue / VAT / COGS |
| `POST` | `/invoices/:id/void` | `invoice:void` — reverses the entry, keeps the number |
| `GET` | `/payments`, `/payments/:id` | `payment:read` |
| `POST` | `/payments` | `payment:create` — allocates across invoices or bills |

## Contacts & items

| Method | Path | Permission |
|---|---|---|
| `GET` | `/contacts?role=customer|vendor&search=` | `contact:read` |
| `GET` | `/contacts/:id` | `contact:read` — includes outstanding AR/AP |
| `POST` `PATCH` | `/contacts`, `/contacts/:id` | `contact:manage` |
| `GET` | `/items?search=&lowStock=` | `item:read` |
| `POST` `PATCH` | `/items`, `/items/:id` | `item:manage` |

## Reports

All accept `?from=&to=` (or `?asOf=`) and repeatable `?branchId=` for consolidation.

| Path | Returns |
|---|---|
| `GET /reports/trial-balance` | Per-account debit/credit totals plus an `isBalanced` flag |
| `GET /reports/profit-and-loss` | Revenue, COGS, opex, other — with gross/operating/net income |
| `GET /reports/balance-sheet` | Assets, liabilities, equity incl. current-year earnings |
| `GET /reports/aging/receivables` | Current / 1–30 / 31–60 / 61–90 / 90+ per customer |
| `GET /reports/sales?dimension=branch\|item\|contact` | Sales breakdown for drill-down |

## Reserved (answer 501 today)

`/bills` · `/expenses` · `/purchase-orders` · `/inventory` · `/bank-accounts` · `/tax` · `/payroll`

Each returns its planned route list so integrators can build against the shape before the module lands. See [roadmap.md](roadmap.md) for timing.

---

## Example: invoice to cash

```bash
# 1. Draft — allocates the BIR invoice number, posts nothing
curl -X POST $API/invoices -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{
    "branchId": "…", "contactId": "…",
    "issueDate": "2026-08-21", "dueDate": "2026-09-20",
    "lines": [{ "description": "Aircon servicing", "quantity": "2",
                "unitPrice": "3500.00", "taxCodeId": "…" }]
  }'

# 2. Issue — Dr AR 7,840 / Cr Revenue 7,000 / Cr Output VAT 840
curl -X POST $API/invoices/$ID/issue -H "Authorization: Bearer $TOKEN"

# 3. Receive payment, net of 2% withholding
curl -X POST $API/payments -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{
    "contactId": "…", "direction": "RECEIVED", "paymentDate": "2026-09-15",
    "method": "BANK_TRANSFER", "amount": "7700.00", "withholdingAmount": "140.00",
    "allocations": [{ "invoiceId": "'$ID'", "amount": "7840.00" }]
  }'
```
