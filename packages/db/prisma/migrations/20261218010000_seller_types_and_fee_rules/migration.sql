-- CreateEnum
CREATE TYPE "SellerType" AS ENUM ('BUSINESS', 'INDIVIDUAL');

-- CreateEnum
CREATE TYPE "FeeKind" AS ENUM ('PLATFORM_COMMISSION', 'SERVICE_FEE', 'PAYMENT_FEE', 'DELIVERY', 'TAX');

-- CreateEnum
CREATE TYPE "FeeBorneBy" AS ENUM ('CUSTOMER', 'SELLER', 'SPLIT');

-- CreateEnum
CREATE TYPE "FeeAppliesTo" AS ENUM ('GOODS', 'GOODS_PLUS_DELIVERY');

-- CreateEnum
CREATE TYPE "VerificationField" AS ENUM ('NATIONAL_ID', 'COMMERCIAL_REGISTER', 'TAX_CARD', 'BANK_ACCOUNT', 'STORE_FRONT_PHOTO', 'BUSINESS_LICENSE');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('MISSING', 'PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "merchants" ADD COLUMN     "sellerType" "SellerType";

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "pricingSnapshot" JSONB,
ADD COLUMN     "sellerTypeAtOrder" "SellerType";

-- CreateTable
CREATE TABLE "fee_rules" (
    "id" TEXT NOT NULL,
    "kind" "FeeKind" NOT NULL,
    "labelAr" TEXT NOT NULL,
    "merchantId" TEXT,
    "categoryId" TEXT,
    "sellerType" "SellerType",
    "rateBps" INTEGER,
    "fixedMinor" BIGINT,
    "borneBy" "FeeBorneBy" NOT NULL DEFAULT 'SELLER',
    "customerShareBps" INTEGER,
    "appliesTo" "FeeAppliesTo" NOT NULL DEFAULT 'GOODS',
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveTo" TIMESTAMP(3),
    "notesAr" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fee_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_verification_requirements" (
    "id" TEXT NOT NULL,
    "sellerType" "SellerType" NOT NULL,
    "field" "VerificationField" NOT NULL,
    "labelAr" TEXT NOT NULL,
    "labelEn" TEXT NOT NULL,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "seller_verification_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_verifications" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "field" "VerificationField" NOT NULL,
    "status" "VerificationStatus" NOT NULL DEFAULT 'MISSING',
    "value" TEXT,
    "documentUrl" TEXT,
    "note" TEXT,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seller_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fee_rules_kind_isEnabled_effectiveFrom_idx" ON "fee_rules"("kind", "isEnabled", "effectiveFrom");

-- CreateIndex
CREATE INDEX "fee_rules_merchantId_idx" ON "fee_rules"("merchantId");

-- CreateIndex
CREATE UNIQUE INDEX "seller_verification_requirements_sellerType_field_key" ON "seller_verification_requirements"("sellerType", "field");

-- CreateIndex
CREATE UNIQUE INDEX "seller_verifications_merchantId_field_key" ON "seller_verifications"("merchantId", "field");

-- AddForeignKey
ALTER TABLE "fee_rules" ADD CONSTRAINT "fee_rules_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_rules" ADD CONSTRAINT "fee_rules_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_verifications" ADD CONSTRAINT "seller_verifications_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

