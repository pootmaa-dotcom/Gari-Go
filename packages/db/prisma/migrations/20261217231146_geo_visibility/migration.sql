-- AlterTable
ALTER TABLE "admin_units" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "isOpen" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "isVisible" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "governorates" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "isOpen" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "isVisible" BOOLEAN NOT NULL DEFAULT false;
