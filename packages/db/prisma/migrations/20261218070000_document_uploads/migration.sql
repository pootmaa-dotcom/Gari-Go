-- Seller documents can now be uploaded instead of linked. The row keeps where
-- the file sits and what it is; the bytes stay on disk, inside the directory
-- the backup script already archives.
ALTER TABLE "seller_verifications" ADD COLUMN IF NOT EXISTS "filePath" TEXT;
ALTER TABLE "seller_verifications" ADD COLUMN IF NOT EXISTS "fileMime" TEXT;
ALTER TABLE "seller_verifications" ADD COLUMN IF NOT EXISTS "fileSizeBytes" INTEGER;
