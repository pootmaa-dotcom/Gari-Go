-- A customer must be able to read the lines and payments of their own order.
-- The order itself already has a customer policy; these children inherit it.
CREATE POLICY customer_self ON "order_items"
  USING (
    EXISTS (
      SELECT 1 FROM "orders" o
      WHERE o.id = "order_items"."orderId" AND o."customerId" = app_current_customer()
    )
  );

CREATE POLICY customer_self ON "payments"
  USING (
    EXISTS (
      SELECT 1 FROM "orders" o
      WHERE o.id = "payments"."orderId" AND o."customerId" = app_current_customer()
    )
  );
