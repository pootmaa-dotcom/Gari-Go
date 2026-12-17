# Data model

One PostgreSQL database. Money is `BIGINT` minor units (piastres) everywhere,
never a float and never a decimal string in the API. Every table that belongs to
a seller carries `merchantId`.

## The shape of it

```mermaid
erDiagram
    Governorate ||--o{ AdminUnit : contains
    AdminUnit ||--o{ AdminUnit : parent_of
    AdminUnit ||--o{ Address : locates
    AdminUnit ||--o{ DeliveryZone : covered_by

    User ||--o{ Address : owns
    User ||--o{ Order : places
    User ||--o{ MerchantMember : "works as"
    User ||--o| Driver : "drives as"

    Merchant ||--o{ MerchantMember : has_team
    Merchant ||--o{ MerchantBranch : has_branches
    Merchant ||--o{ Category : owns
    Merchant ||--o{ Product : sells
    Merchant ||--o{ Order : receives
    Merchant ||--o{ CommissionRule : "has rate"
    Merchant ||--o{ Settlement : gets_paid
    Merchant ||--o{ MerchantBalance : "balance of"
    Merchant ||--o{ LedgerAccount : "payable account"

    Category ||--o{ Product : groups
    Product ||--o{ OptionGroup : has
    OptionGroup ||--o{ Option : has
    Product ||--o{ OrderItem : "sold as"

    Order ||--|{ OrderItem : contains
    Order ||--o{ OrderStatusEvent : "history of"
    Order ||--o{ Payment : "paid by"
    Order ||--o| Delivery : "delivered by"
    Order ||--o{ SettlementLine : "settled in"

    Driver ||--o{ Delivery : performs

    Settlement ||--|{ SettlementLine : itemises
    JournalEntry ||--|{ LedgerLine : posts
    LedgerAccount ||--o{ LedgerLine : records
    Merchant ||--o{ JournalEntry : "books"
```

## Groups of tables

### Identity
`users`, `refresh_sessions`. A user has one role flag (`CUSTOMER`,
`MERCHANT_USER`, `DRIVER`, `ADMIN`, `SUPPORT`) and may belong to several
merchants through `merchant_members`, each with its own `MerchantRole`.

### Geography (all data, no structure)
`governorates` (27 rows, seeded), `admin_units` (a tree: CITY, MARKAZ, DISTRICT,
NEIGHBORHOOD), `delivery_zones`, `delivery_fee_rules`, `addresses`.
See [06-geo.md](06-geo.md).

### Merchants
`merchants`, `merchant_members`, `merchant_branches`, `store_hours`,
`branch_zones`.

### Catalog
`categories` (self-referencing tree per merchant), `products`, `option_groups`,
`options`, `stock_movements` (append-only stock history).

### Orders
`orders`, `order_items` (with name and price snapshots so a later price change
never rewrites history), `order_status_events`, `deliveries`, `drivers`.

### Finance
`commission_rules`, `ledger_accounts`, `journal_entries`, `ledger_lines`,
`merchant_balances`, `settlements`, `settlement_lines`, `payout_accounts`.
See [04-finance.md](04-finance.md).

### Payments
`payments`, `payment_webhook_events`, `idempotency_keys`.
See [05-payments-kashier.md](05-payments-kashier.md).

### Platform
`outbox_events`, `admin_audit_logs`, `notifications`, `platform_settings`.

## Rules the schema itself enforces

| Rule | How |
| --- | --- |
| A merchant never sees another merchant's rows | row level security, `tenant_isolation` policies |
| A customer sees only their own orders and addresses | `customer_self` policies |
| The ledger cannot be edited or deleted | `reject_mutation` trigger on `journal_entries` and `ledger_lines` |
| Account balances equal the sum of their lines | `apply_ledger_line` trigger, `SECURITY DEFINER` |
| The same business event cannot post twice | unique `(sourceType, sourceId, kind)` on `journal_entries` |
| A webhook delivery is processed once | unique `fingerprint` on `payment_webhook_events` |
| One order retry cannot create two orders | unique `(customerId, idempotencyKey)` on `orders` |
| One default address per customer | partial unique index |
| Product SKUs are unique per merchant | unique `(merchantId, sku)` |
| One settlement per merchant per period | unique `(merchantId, periodStart, periodEnd)` |

## Conventions

- `id` is a `cuid()` string. It is opaque, safe in URLs, and does not leak how
  many orders the platform has taken (an auto-increment integer would).
- `orders.code` is the human number shown to people: `GG-2026-001042`, from the
  `order_code_seq` sequence.
- Timestamps are `timestamptz`, written in UTC, rendered in Africa/Cairo by the
  clients.
- Soft delete only where it matters (`users.deletedAt`). Orders are never
  deleted; they are cancelled or refunded, which is what the books need.
