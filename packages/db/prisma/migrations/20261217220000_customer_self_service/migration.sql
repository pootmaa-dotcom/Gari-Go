-- Customers are a second kind of tenant: they may read and write only their
-- own orders and addresses. Same mechanism as merchants, different scope.
CREATE OR REPLACE FUNCTION app_current_customer() RETURNS text
LANGUAGE sql STABLE AS $$ SELECT current_setting('app.current_customer', true) $$;

CREATE POLICY customer_self ON "orders"
  USING ("customerId" = app_current_customer())
  WITH CHECK ("customerId" = app_current_customer());

CREATE POLICY customer_self ON "addresses"
  USING ("customerId" = app_current_customer())
  WITH CHECK ("customerId" = app_current_customer());
