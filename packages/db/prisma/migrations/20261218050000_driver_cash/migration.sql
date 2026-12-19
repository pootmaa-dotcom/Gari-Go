-- AlterTable
ALTER TABLE "drivers" ADD COLUMN     "adminUnitId" TEXT,
ADD COLUMN     "cashHeldMinor" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "driver_cash_ins" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "note" TEXT,
    "recordedBy" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_cash_ins_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "driver_cash_ins_driverId_occurredAt_idx" ON "driver_cash_ins"("driverId", "occurredAt");

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_adminUnitId_fkey" FOREIGN KEY ("adminUnitId") REFERENCES "admin_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_cash_ins" ADD CONSTRAINT "driver_cash_ins_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

