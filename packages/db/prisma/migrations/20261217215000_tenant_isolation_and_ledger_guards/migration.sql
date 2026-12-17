-- ---------------------------------------------------------------------------
-- Tenant isolation, ledger immutability, balance projection, order numbering.
--
-- The API connects as gari_app: a normal role, NOT a superuser and NOT the
-- table owner, so row level security applies to it. Migrations and seeds run
-- as the owner. This is the difference between "we filter by merchant in the
-- code" and "the database refuses to show another merchant's rows".
-- ---------------------------------------------------------------------------

-- 1. Application role. No password here: deployment sets it out of band.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gari_app') THEN
    CREATE ROLE gari_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO gari_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO gari_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO gari_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gari_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO gari_app;

-- 2. The tenant of the current request. Set per transaction by the API:
--      SET LOCAL app.current_merchant = '<merchant id>'   -- merchant console
--      SET LOCAL app.current_merchant = 'platform'        -- admin / public read
-- Unset means deny everything.
CREATE OR REPLACE FUNCTION app_current_merchant() RETURNS text
LANGUAGE sql STABLE AS $$ SELECT current_setting('app.current_merchant', true) $$;

-- 3. Row level security on every table that owns merchant data.
-- The merchants table IS the tenant: its own id is the tenant id.
ALTER TABLE "merchants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "merchants" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "merchants"
  USING (
    app_current_merchant() = 'platform'
    OR id::text = app_current_merchant()
  )
  WITH CHECK (
    app_current_merchant() = 'platform'
    OR id::text = app_current_merchant()
  );

DO $$
DECLARE
  t text;
  tenant_tables text[] := ARRAY[
    'merchant_members', 'merchant_branches', 'categories', 'products',
    'stock_movements', 'orders', 'commission_rules', 'ledger_accounts',
    'journal_entries', 'ledger_lines', 'merchant_balances', 'settlements',
    'payout_accounts', 'delivery_zones'
  ];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$
      CREATE POLICY tenant_isolation ON %I
      USING (
        app_current_merchant() = 'platform'
        OR "merchantId" = app_current_merchant()
      )
      WITH CHECK (
        app_current_merchant() = 'platform'
        OR "merchantId" = app_current_merchant()
      )
    $f$, t);
  END LOOP;
END
$$;

-- Child rows inherit the order's tenant.
DO $$
DECLARE
  spec record;
BEGIN
  FOR spec IN
    SELECT * FROM (VALUES
      ('order_items', 'orders', 'orderId'),
      ('payments', 'orders', 'orderId'),
      ('deliveries', 'orders', 'orderId'),
      ('settlement_lines', 'settlements', 'settlementId')
    ) AS v(child, parent, fk)
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', spec.child);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', spec.child);
    EXECUTE format($f$
      CREATE POLICY tenant_isolation ON %I
      USING (
        app_current_merchant() = 'platform'
        OR EXISTS (SELECT 1 FROM %I p WHERE p.id = %I.%I AND p."merchantId" = app_current_merchant())
      )
      WITH CHECK (
        app_current_merchant() = 'platform'
        OR EXISTS (SELECT 1 FROM %I p WHERE p.id = %I.%I AND p."merchantId" = app_current_merchant())
      )
    $f$, spec.child, spec.parent, spec.child, spec.fk, spec.parent, spec.child, spec.fk);
  END LOOP;
END
$$;

-- 4. Append-only ledger.
CREATE OR REPLACE FUNCTION reject_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed. Post a reversing entry instead.',
    TG_TABLE_NAME, TG_OP;
END
$$;

CREATE TRIGGER journal_entries_append_only
  BEFORE UPDATE OR DELETE ON "journal_entries"
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();

CREATE TRIGGER ledger_lines_append_only
  BEFORE UPDATE OR DELETE ON "ledger_lines"
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- 5. Account balances are a projection of the lines, maintained by the database
--    so application code cannot drift them.
CREATE OR REPLACE FUNCTION apply_ledger_line() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "ledger_accounts"
     SET "balanceMinor" = "balanceMinor" + CASE
           WHEN NEW."direction" = 'CREDIT' THEN NEW."amountMinor"
           ELSE -NEW."amountMinor"
         END,
         "updatedAt" = now()
   WHERE id = NEW."accountId";

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ledger line % references unknown account %', NEW.id, NEW."accountId";
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER ledger_line_apply
  AFTER INSERT ON "ledger_lines"
  FOR EACH ROW EXECUTE FUNCTION apply_ledger_line();

-- 6. One default address per customer.
CREATE UNIQUE INDEX one_default_address_per_customer
  ON "addresses" ("customerId") WHERE "isDefault" = true;

-- 7. Human readable order numbers.
CREATE SEQUENCE IF NOT EXISTS order_code_seq START WITH 1000;
GRANT USAGE, SELECT ON SEQUENCE order_code_seq TO gari_app;
