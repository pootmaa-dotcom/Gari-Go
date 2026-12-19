-- Which file the seller actually sent. The stored name is a uuid, so without
-- this the row cannot tell the seller what they uploaded.
ALTER TABLE "seller_verifications" ADD COLUMN IF NOT EXISTS "fileName" TEXT;
