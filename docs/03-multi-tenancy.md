# Multi-tenancy: how one database keeps sellers apart

The requirement was: each seller's data and permissions are separated from
every other seller's. This is enforced in the database, not only in the API
code, because one forgotten `where` clause is a data breach between customers
of the platform.

## Two layers

**Layer 1: the API decides who is asking.** Every controller that serves a
seller goes through `MerchantContextGuard`. It resolves the merchant from the
`X-Merchant-Id` header (or the user's single membership) and re-checks
`merchant_members` in the database on every request. A staff member who is
removed loses access on the next request, not when their token expires.

**Layer 2: PostgreSQL refuses to answer otherwise.** Every merchant-owned table
has row level security enabled *and forced*:

```sql
ALTER TABLE "products" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "products" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "products"
  USING (
    app_current_merchant() = 'platform'
    OR "merchantId" = app_current_merchant()
  )
  WITH CHECK ( … same … );
```

The API connects as `gari_app`, a role that is **not** a superuser and **not**
the table owner, so the policies apply to it. Migrations and seeds run as the
owner, which is how the operator can still do maintenance.

## The three scopes

| Wrapper | Session setting | Meaning |
| --- | --- | --- |
| `runAsPlatform(tx => …)` | `app.current_merchant = 'platform'` | admin console, public catalog, webhook handling |
| `runAsMerchant(id, tx => …)` | `app.current_merchant = '<id>'` | merchant console and every write made for a seller |
| `runAsCustomer(id, tx => …)` | `app.current_customer = '<id>'` | customer's own orders and addresses |

Each wrapper opens a transaction and sets the value with `SET LOCAL`, so the
setting dies with the transaction and can never leak across pooled connections.

**Unset means deny.** A query that runs outside a wrapper sees zero rows. That
is the deliberate failure mode: forgetting the scope shows an empty page, not
another merchant's catalog.

## Child tables

Rows that have no `merchantId` of their own inherit their parent's tenant with
an `EXISTS` policy:

```sql
CREATE POLICY tenant_isolation ON "order_items"
  USING (
    app_current_merchant() = 'platform'
    OR EXISTS (
      SELECT 1 FROM "orders" p
      WHERE p.id = "order_items"."orderId"
        AND p."merchantId" = app_current_merchant()
    )
  );
```

Applies to `order_items`, `payments`, `deliveries` and `settlement_lines`.

## Shared rows

`ledger_accounts` has two kinds of account: the per-merchant ones (payable) and
the shared platform ones (cash in transit, platform revenue). Shared accounts
have `merchantId IS NULL` and are readable from any scope, because posting a
sale needs them. Every `ledger_line` still records the tenant the transaction
was for, so a merchant sees their own sale's lines and nothing else.

## Adding a table later

If a new table holds seller data:

1. add `merchantId` and the relation in `prisma/schema.prisma`
2. add the table name to the `tenant_tables` array in a new migration and create
   the policy (copy the pattern above)
3. if it has no `merchantId`, add an `EXISTS` policy on its parent

`packages/db/prisma/migrations/*_tenant_isolation_and_ledger_guards` is the
reference implementation.

## What this does not protect against

- A bug that uses `runAsPlatform` for a merchant request. The scope is chosen by
  the caller, so code review and the guard matter.
- Someone with the database owner credentials. The owner bypasses RLS by design;
  production keeps those credentials out of the API's environment.
- Timing and volume side channels. Out of scope for Phase 1, and part of what a
  security review before launch should look at.
