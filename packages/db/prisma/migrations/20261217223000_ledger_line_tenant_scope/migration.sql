-- A ledger line belongs to the tenant whose transaction produced it, even when
-- the account it touches is a shared platform account (platform revenue, cash
-- in transit). That keeps every line of an order readable by that merchant and
-- invisible to every other merchant, and removes the need for a null-tenant
-- escape hatch.
DROP POLICY IF EXISTS shared_account_lines ON "ledger_lines";
