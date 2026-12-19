-- Account administration: a support person can set a password for someone else,
-- so the account needs to remember that the password it holds is not the
-- person's own. Sign-in then refuses to hand out a session until they choose a
-- new one, which is what stops an admin reset from being a permanent copy of
-- everybody's password.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "staff_accounts" ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
