import {
  ALLOWED_UPLOAD_TYPES,
  assertUploadType,
  photosRoot,
  readBodyWithLimit,
  resolveUpload,
  safeOriginalName,
  storeUpload,
} from "../../common/uploads";
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PrismaService } from "../../common/prisma.service";
import { money, iso } from "../../common/serialize";
import { requireEnum, requireInt, requireMinor, requireString } from "../../common/validation";

@Injectable()
export class MerchantService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * What a seller of each type has to hand over. Data, not code: the owner
   * edits these rows from the console and the registration screen follows.
   */
  async requirements() {
    const rows = await this.prisma.runAsPlatform((tx) =>
      tx.sellerVerificationRequirement.findMany({
        where: { isActive: true },
        orderBy: [{ sellerType: "asc" }, { sortOrder: "asc" }],
      }),
    );
    const byType = (type: string) =>
      rows
        .filter((row) => row.sellerType === type)
        .map((row) => ({ field: row.field, labelAr: row.labelAr, isRequired: row.isRequired }));
    return {
      BUSINESS: byType("BUSINESS"),
      INDIVIDUAL: byType("INDIVIDUAL"),
    };
  }

  /**
   * A seller applies: the merchant exists as a draft with the type they chose,
   * and the documents they must provide are created as MISSING rows. Nothing is
   * approved here, and nothing can be sold until review.
   */
  async apply(userId: string, input: Record<string, unknown>) {
    const sellerType = requireEnum(input.sellerType, "sellerType", ["BUSINESS", "INDIVIDUAL"] as const);
    const nameAr = requireString(input.nameAr, "nameAr", { max: 120 });
    const phone = requireString(input.phone, "phone", { max: 20 });
    // The public location list exposes the governorate code (1..27), not an
    // internal id, so that is what a registration form can send.
    const governorateCode = requireInt(input.governorateCode, "governorateCode", { min: 1, max: 27 });
    const governorate = await this.prisma.runAsPlatform((tx) =>
      tx.governorate.findUnique({ where: { code: governorateCode }, select: { id: true } }),
    );
    if (!governorate) throw new BadRequestException("governorate not found");
    const governorateId = governorate.id;
    const existing = await this.prisma.runAsPlatform((tx) =>
      tx.merchantMember.findFirst({ where: { userId }, include: { merchant: true } }),
    );
    if (existing) throw new BadRequestException("this account already has a store application");

    const requirements = await this.prisma.runAsPlatform((tx) =>
      tx.sellerVerificationRequirement.findMany({
        where: { isActive: true, sellerType },
        orderBy: { sortOrder: "asc" },
      }),
    );

    const slug = `${nameAr
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "store"}-${randomUUID().slice(0, 6)}`;

    const merchant = await this.prisma.runAsPlatform(async (tx) => {
      const created = await tx.merchant.create({
        data: {
          slug,
          legalName: nameAr,
          nameEn: nameAr,
          nameAr,
          phone,
          status: "DRAFT",
          sellerType,
          governorateId,
          // no commission rate is copied onto the merchant: rates live in fee
          // rules, and none exist until the owner enters one
        },
      });
      await tx.merchantMember.create({ data: { merchantId: created.id, userId, role: "OWNER" } });
      if (requirements.length > 0) {
        await tx.sellerVerification.createMany({
          data: requirements.map((requirement) => ({
            merchantId: created.id,
            field: requirement.field,
            status: "MISSING" as const,
          })),
        });
      }
      return created;
    });

    return {
      id: merchant.id,
      status: merchant.status,
      sellerType: merchant.sellerType,
      requirements: requirements.map((requirement) => ({
        field: requirement.field,
        labelAr: requirement.labelAr,
        isRequired: requirement.isRequired,
      })),
    };
  }

  /**
   * Every paper this seller owes, whether or not they have submitted it yet:
   * the list comes from the requirements for their seller type, merged with
   * whatever they have actually sent. A paper with no row shows as MISSING.
   */
  async verifications(merchantId: string) {
    const [rows, requirements, merchant] = await Promise.all([
      this.prisma.runAsMerchant(merchantId, (tx) =>
        tx.sellerVerification.findMany({ where: { merchantId } }),
      ),
      this.prisma.runAsPlatform((tx) =>
        tx.sellerVerificationRequirement.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
      ),
      this.prisma.runAsPlatform((tx) =>
        tx.merchant.findUnique({ where: { id: merchantId }, select: { sellerType: true } }),
      ),
    ]);
    const sellerType = merchant?.sellerType ?? "BUSINESS";
    const required = requirements.filter((requirement) => requirement.sellerType === sellerType);
    const byField = new Map(rows.map((row) => [row.field as string, row]));

    const listed = required.map((requirement) => {
      const row = byField.get(requirement.field);
      return {
        field: requirement.field as string,
        labelAr: requirement.labelAr,
        isRequired: requirement.isRequired,
        status: row?.status ?? "MISSING",
        value: row?.value ?? null,
        documentUrl: row?.documentUrl ?? null,
        hasFile: Boolean(row?.filePath),
        fileName: row?.fileName ?? null,
        fileMime: row?.fileMime ?? null,
        fileSizeBytes: row?.fileSizeBytes ?? null,
        note: row?.note ?? null,
        submittedAt: iso(row?.submittedAt ?? null),
        reviewedAt: iso(row?.reviewedAt ?? null),
      };
    });
    // anything submitted that is not on today's list still shows, so a paper
    // does not vanish from the seller's screen when the list changes
    for (const row of rows) {
      if (!listed.some((item) => item.field === row.field)) {
        listed.push({
          field: row.field as string,
          labelAr: row.field,
          isRequired: false,
          status: row.status,
          value: row.value,
          documentUrl: row.documentUrl,
          hasFile: Boolean(row.filePath),
          fileName: row.fileName,
          fileMime: row.fileMime,
          fileSizeBytes: row.fileSizeBytes,
          note: row.note,
          submittedAt: iso(row.submittedAt),
          reviewedAt: iso(row.reviewedAt),
        });
      }
    }
    return listed;
  }

  /**
   * The seller submits one paper. It goes back to PENDING even if it was
   * rejected before, so a corrected document is reviewed again rather than
   * staying refused.
   */
  async submitVerification(merchantId: string, field: string, input: Record<string, unknown>) {
    const allowed = ["NATIONAL_ID", "COMMERCIAL_REGISTER", "TAX_CARD", "BANK_ACCOUNT", "STORE_FRONT_PHOTO", "BUSINESS_LICENSE"] as const;
    const kind = requireEnum(field, "field", allowed);
    const value = input.value === undefined || input.value === null ? null : requireString(input.value, "value", { max: 200 });
    const documentUrl = input.documentUrl === undefined || input.documentUrl === null ? null : requireString(input.documentUrl, "documentUrl", { max: 500 });
    if (!value && !documentUrl) throw new BadRequestException("send a value or a document link");

    const updated = await this.prisma.runAsMerchant(merchantId, async (tx) => {
      const existing = await tx.sellerVerification.findFirst({ where: { merchantId, field: kind } });
      if (!existing) {
        return tx.sellerVerification.create({
          data: { merchantId, field: kind, status: "PENDING", value, documentUrl, submittedAt: new Date() },
        });
      }
      return tx.sellerVerification.update({
        where: { id: existing.id },
        data: {
          status: "PENDING",
          value,
          documentUrl,
          // one document, one representation: sending a link replaces a file
          filePath: null,
          fileName: null,
          fileMime: null,
          fileSizeBytes: null,
          note: null,
          submittedAt: new Date(),
          reviewedAt: null,
          reviewedBy: null,
        },
      });
    });
    return { field: updated.field, status: updated.status };
  }

  /**
   * A seller document as a file rather than a link. The type is checked before
   * a byte is read, the size while it is being read, and the path recorded on
   * the row is the only thing that ties the row to the bytes.
   */
  async uploadVerificationFile(
    merchantId: string,
    field: string,
    contentType: string | undefined,
    body: NodeJS.ReadableStream,
    originalName?: string | string[],
  ) {
    const allowed = ["NATIONAL_ID", "COMMERCIAL_REGISTER", "TAX_CARD", "BANK_ACCOUNT", "STORE_FRONT_PHOTO", "BUSINESS_LICENSE"] as const;
    const kind = requireEnum(field, "field", allowed);
    const { mime, ext } = assertUploadType(contentType);
    const bytes = await readBodyWithLimit(body);
    const fileName = safeOriginalName(originalName);
    const filePath = await storeUpload("sellers", merchantId, ext, bytes);

    const updated = await this.prisma.runAsMerchant(merchantId, async (tx) => {
      const existing = await tx.sellerVerification.findFirst({ where: { merchantId, field: kind } });
      const data = {
        status: "PENDING" as never,
        filePath,
        fileName,
        fileMime: mime,
        fileSizeBytes: bytes.byteLength,
        // the file is the submission now, so a link from before does not linger
        documentUrl: null,
        note: null,
        submittedAt: new Date(),
        reviewedAt: null,
        reviewedBy: null,
      };
      if (!existing) {
        return tx.sellerVerification.create({ data: { merchantId, field: kind, ...data } });
      }
      return tx.sellerVerification.update({ where: { id: existing.id }, data });
    });
    return {
      field: updated.field,
      status: updated.status,
      filePath: updated.filePath,
      fileName: updated.fileName,
      fileMime: updated.fileMime,
      fileSizeBytes: updated.fileSizeBytes,
    };
  }

  /** The stored file for one document, for the seller who uploaded it. */
  async verificationFile(merchantId: string, field: string) {
    const allowed = ["NATIONAL_ID", "COMMERCIAL_REGISTER", "TAX_CARD", "BANK_ACCOUNT", "STORE_FRONT_PHOTO", "BUSINESS_LICENSE"] as const;
    if (!allowed.includes(field as (typeof allowed)[number])) throw new NotFoundException("no document for that field");
    const row = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.sellerVerification.findFirst({ where: { merchantId, field: field as never } }),
    );
    if (!row) throw new NotFoundException("no document for that field");
    if (!row.filePath) throw new NotFoundException("this document was sent as a link, not a file");
    const full = resolveUpload(row.filePath);
    if (!full) throw new NotFoundException("the stored file is missing");
    return { path: full, mime: row.fileMime ?? "application/octet-stream", filename: row.filePath.split("/").pop() ?? "document" };
  }

  async profile(merchantId: string) {
    const merchant = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.merchant.findFirst({
        where: { id: merchantId },
        include: { branches: true, members: { include: { user: { select: { fullName: true, phone: true } } } } },
      }),
    );
    if (!merchant) throw new NotFoundException("merchant not found");
    return {
      id: merchant.id,
      slug: merchant.slug,
      nameEn: merchant.nameEn,
      nameAr: merchant.nameAr,
      status: merchant.status,
      branches: merchant.branches.map((b) => ({ id: b.id, nameEn: b.nameEn, nameAr: b.nameAr, isActive: b.isActive })),
      team: merchant.members.map((m) => ({
        userId: m.userId,
        name: m.user.fullName,
        phone: m.user.phone,
        role: m.role,
        isActive: m.isActive,
      })),
      createdAt: iso(merchant.createdAt),
    };
  }

  async products(merchantId: string) {
    const products = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.product.findMany({
        where: { merchantId },
        orderBy: [{ createdAt: "desc" }],
        include: { category: { select: { nameEn: true, nameAr: true } } },
      }),
    );
    return products.map((p) => ({
      id: p.id,
      sku: p.sku,
      nameEn: p.nameEn,
      nameAr: p.nameAr,
      priceMinor: money(p.priceMinor),
      status: p.status,
      isActive: p.isActive,
      stockQty: p.stockQty,
      trackStock: p.trackStock,
      categoryNameEn: p.category?.nameEn ?? null,
      categoryNameAr: p.category?.nameAr ?? null,
    }));
  }

  async categories(merchantId: string) {
    const rows = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.category.findMany({
        where: { merchantId },
        orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }],
        include: { _count: { select: { products: true } } },
      }),
    );
    return rows.map((c) => ({
      id: c.id,
      nameEn: c.nameEn,
      nameAr: c.nameAr,
      isActive: c.isActive,
      productCount: c._count.products,
    }));
  }

  async createCategory(merchantId: string, body: Record<string, unknown>) {
    const nameEn = requireString(body.nameEn, "nameEn", { max: 120 });
    const nameAr = requireString(body.nameAr, "nameAr", { max: 120 });
    const created = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.category.create({ data: { merchantId, nameEn, nameAr } }),
    );
    return { id: created.id, nameEn: created.nameEn, nameAr: created.nameAr };
  }

  /** Store settings: open/closed, prep time, delivery fee and minimum order. */
  async settings(merchantId: string) {
    return this.prisma.runAsMerchant(merchantId, async (tx) => {
      const branch = await tx.merchantBranch.findFirst({ where: { merchantId } });
      const zone = await tx.deliveryZone.findFirst({
        where: { merchantId, isActive: true },
        include: { feeRules: { orderBy: { minOrderMinor: "asc" } } },
      });
      const rule = zone?.feeRules[0];
      return {
        branchId: branch?.id ?? null,
        isOpen: branch?.isActive ?? false,
        prepTimeMinutes: branch?.prepTimeMinutes ?? 20,
        zoneId: zone?.id ?? null,
        deliveryFeeMinor: money(rule?.feeMinor ?? 0n),
        minOrderMinor: money(rule?.minOrderMinor ?? 0n),
        etaMinMinutes: rule?.etaMinMinutes ?? 30,
        etaMaxMinutes: rule?.etaMaxMinutes ?? 60,
      };
    });
  }

  async updateSettings(merchantId: string, body: Record<string, unknown>) {
    return this.prisma.runAsMerchant(merchantId, async (tx) => {
      const branch = await tx.merchantBranch.findFirst({ where: { merchantId } });
      if (!branch) throw new NotFoundException("branch not found");
      if (body.isOpen !== undefined) {
        const wanted = Boolean(body.isOpen);
        if (wanted) {
          // Opening the store to customers is the moment the papers matter, so
          // this is where they are enforced: every paper the seller type
          // requires must be approved. The list is data, so changing it changes
          // the gate without a deploy.
          const [requirements, submitted, merchant] = await Promise.all([
            tx.sellerVerificationRequirement.findMany({ where: { isActive: true, isRequired: true } }),
            tx.sellerVerification.findMany({ where: { merchantId } }),
            tx.merchant.findUnique({ where: { id: merchantId }, select: { sellerType: true } }),
          ]);
          const sellerType = merchant?.sellerType ?? "BUSINESS";
          const required = requirements.filter((requirement) => requirement.sellerType === sellerType);
          const approved = new Set(
            submitted.filter((row) => row.status === "APPROVED").map((row) => row.field as string),
          );
          const outstanding = required.filter((requirement) => !approved.has(requirement.field as string));
          if (outstanding.length > 0) {
            throw new BadRequestException(
              `the store cannot be opened before these papers are approved: ${outstanding
                .map((requirement) => requirement.labelAr)
                .join(", ")}`,
            );
          }
        }
        await tx.merchantBranch.update({ where: { id: branch.id }, data: { isActive: wanted } });
      }
      if (body.prepTimeMinutes !== undefined) {
        await tx.merchantBranch.update({
          where: { id: branch.id },
          data: { prepTimeMinutes: requireInt(body.prepTimeMinutes, "prepTimeMinutes", { min: 1, max: 240 }) },
        });
      }
      const zone = await tx.deliveryZone.findFirst({
        where: { merchantId, isActive: true },
        include: { feeRules: { orderBy: { minOrderMinor: "asc" } } },
      });
      const rule = zone?.feeRules[0];
      if (rule && (body.deliveryFeeMinor !== undefined || body.minOrderMinor !== undefined)) {
        await tx.deliveryFeeRule.update({
          where: { id: rule.id },
          data: {
            feeMinor: body.deliveryFeeMinor === undefined ? rule.feeMinor : requireMinor(body.deliveryFeeMinor, "deliveryFeeMinor"),
            minOrderMinor:
              body.minOrderMinor === undefined ? rule.minOrderMinor : requireMinor(body.minOrderMinor, "minOrderMinor"),
          },
        });
      }
      return this.settings(merchantId);
    });
  }

  async settlements(merchantId: string) {
    const rows = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.settlement.findMany({ where: { merchantId }, orderBy: { createdAt: "desc" }, take: 50 }),
    );
    return rows.map((s) => ({
      id: s.id,
      code: s.code,
      status: s.status,
      netMinor: money(s.netMinor),
      orderCount: s.orderCount,
      periodStart: iso(s.periodStart),
      periodEnd: iso(s.periodEnd),
    }));
  }

  async createProduct(merchantId: string, body: Record<string, unknown>) {
    const nameEn = requireString(body.nameEn, "nameEn", { max: 200 });
    const nameAr = requireString(body.nameAr, "nameAr", { max: 200 });
    const priceMinor = requireMinor(body.priceMinor, "priceMinor");
    const status = requireEnum(body.status ?? "DRAFT", "status", ["DRAFT", "ACTIVE", "ARCHIVED"] as const);
    const stockQty = body.stockQty === undefined ? 0 : requireInt(body.stockQty, "stockQty", { min: 0 });
    const sku = body.sku === undefined ? null : requireString(body.sku, "sku", { max: 60 });

    const created = await this.prisma.runAsMerchant(merchantId, (tx) =>
      tx.product.create({
        data: {
          merchantId,
          sku,
          nameEn,
          nameAr,
          priceMinor,
          status,
          trackStock: body.trackStock === true,
          stockQty,
        },
      }),
    );
    return { id: created.id, nameEn: created.nameEn, priceMinor: money(created.priceMinor), status: created.status };
  }

  /** Stores a product photo as a file on disk and points the product at it. */
  async uploadImage(merchantId: string, productId: string, dataUrl: unknown) {
    if (typeof dataUrl !== "string") throw new BadRequestException("dataUrl is required");
    const match = /^data:(image\/(png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) throw new BadRequestException("image must be a base64 png, jpeg or webp data URL");
    const [, mime, ext, base64] = match;
    const buffer = Buffer.from(base64!, "base64");
    if (buffer.byteLength > 400_000) throw new BadRequestException("image must be smaller than 400 KB");

    // catalogue images are public by nature; they get their own route, and the
    // directory they sit in is not served wholesale
    const dir = photosRoot();
    await mkdir(dir, { recursive: true });
    const filename = `${productId}-${randomUUID().slice(0, 8)}.${ext}`;
    await writeFile(join(dir, filename), buffer);

    const imageUrl = `/media/products/${filename}`;
    await this.prisma.runAsMerchant(merchantId, async (tx) => {
      const product = await tx.product.findFirst({ where: { id: productId, merchantId } });
      if (!product) throw new NotFoundException("product not found");
      await tx.product.update({ where: { id: productId }, data: { imageUrl } });
    });
    void mime;
    return { imageUrl };
  }

  async updateProduct(merchantId: string, productId: string, body: Record<string, unknown>) {
    return this.prisma.runAsMerchant(merchantId, async (tx) => {
      const product = await tx.product.findFirst({ where: { id: productId, merchantId } });
      if (!product) throw new NotFoundException("product not found");

      const data: Record<string, unknown> = {};
      if (body.nameEn !== undefined) data.nameEn = requireString(body.nameEn, "nameEn", { max: 200 });
      if (body.nameAr !== undefined) data.nameAr = requireString(body.nameAr, "nameAr", { max: 200 });
      if (body.priceMinor !== undefined) data.priceMinor = requireMinor(body.priceMinor, "priceMinor");
      if (body.status !== undefined) {
        data.status = requireEnum(body.status, "status", ["DRAFT", "ACTIVE", "ARCHIVED"] as const);
      }
      if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
      if (body.stockQty !== undefined) data.stockQty = requireInt(body.stockQty, "stockQty", { min: 0 });
      if (Object.keys(data).length === 0) throw new BadRequestException("nothing to update");

      const updated = await tx.product.update({ where: { id: product.id }, data });
      return { id: updated.id, nameEn: updated.nameEn, priceMinor: money(updated.priceMinor), status: updated.status };
    });
  }
}
