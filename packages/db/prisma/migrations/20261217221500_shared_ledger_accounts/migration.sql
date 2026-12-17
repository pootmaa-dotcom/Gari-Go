-- The chart of accounts has two kinds of account:
--   * per-merchant accounts (MERCHANT_PAYABLE, ...), isolated per tenant
--   * shared platform accounts (CASH_IN_TRANSIT, PLATFORM_REVENUE, ...), which
--     every order posting touches and which belong to nobody in particular
--
-- Shared accounts must be visible to a merchant transaction (otherwise posting
-- a sale is impossible), and the balance projection trigger must run as the
-- system, not as the tenant.

CREATE OR REPLACE FUNCTION apply_ledger_line() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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

-- Shared accounts are readable and updatable by any tenant; a tenant still
-- cannot see another tenant's account.
DROP POLICY IF EXISTS tenant_isolation ON "ledger_accounts";
CREATE POLICY tenant_isolation ON "ledger_accounts"
  USING (
    app_current_merchant() = 'platform'
    OR "merchantId" = app_current_merchant()
    OR "merchantId" IS NULL
  )
  WITH CHECK (
    app_current_merchant() = 'platform'
    OR "merchantId" = app_current_merchant()
    OR "merchantId" IS NULL
  );

-- A merchant transaction may write lines against shared accounts (the platform
-- side of its own sale). It may never write a line owned by another merchant.
CREATE POLICY shared_account_lines ON "ledger_lines"
  FOR INSERT
  WITH CHECK (
    "merchantId" IS NULL
    AND EXISTS (
      SELECT 1 FROM "ledger_accounts" a
      WHERE a.id = "ledger_lines"."accountId" AND a."merchantId" IS NULL
    )
  );
