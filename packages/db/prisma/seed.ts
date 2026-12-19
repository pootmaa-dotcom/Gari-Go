/**
 * Seed: the 27 governorates, a realistic slice of Sohag geography, two demo
 * merchants with catalogs, two customers, and the platform's commission rule.
 *
 * Runs as the database owner because seeds are maintenance, not application
 * traffic: row level security is for the API, not for the operator.
 */
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes, scryptSync } from "node:crypto";

const url = process.env.DATABASE_URL_MIGRATE ?? process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL or DATABASE_URL_MIGRATE must be set");

const prisma = new PrismaClient({ datasources: { db: { url } } });

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const key = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${key}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const candidate = scryptSync(password, salt, 64).toString("hex");
  return createHash("sha256").update(candidate).digest("hex") ===
    createHash("sha256").update(key).digest("hex");
}

const GOVERNORATES: Array<[number, string, string, string, "LOWER" | "UPPER" | "CANAL" | "SINAI" | "FRONTIER"]> = [
  [1, "EG-C", "Cairo", "القاهرة", "LOWER"],
  [2, "EG-ALX", "Alexandria", "الإسكندرية", "LOWER"],
  [3, "EG-PTS", "Port Said", "بورسعيد", "CANAL"],
  [4, "EG-SUZ", "Suez", "السويس", "CANAL"],
  [5, "EG-DT", "Damietta", "دمياط", "LOWER"],
  [6, "EG-DK", "Dakahlia", "الدقهلية", "LOWER"],
  [7, "EG-SHR", "Sharqia", "الشرقية", "LOWER"],
  [8, "EG-KB", "Qalyubia", "القليوبية", "LOWER"],
  [9, "EG-KFS", "Kafr El Sheikh", "كفر الشيخ", "LOWER"],
  [10, "EG-GH", "Gharbia", "الغربية", "LOWER"],
  [11, "EG-MNF", "Monufia", "المنوفية", "LOWER"],
  [12, "EG-BH", "Beheira", "البحيرة", "LOWER"],
  [13, "EG-IS", "Ismailia", "الإسماعيلية", "CANAL"],
  [14, "EG-GZ", "Giza", "الجيزة", "LOWER"],
  [15, "EG-BNS", "Beni Suef", "بني سويف", "UPPER"],
  [16, "EG-FYM", "Fayoum", "الفيوم", "UPPER"],
  [17, "EG-MN", "Minya", "المنيا", "UPPER"],
  [18, "EG-AST", "Asyut", "أسيوط", "UPPER"],
  [19, "EG-SHG", "Sohag", "سوهاج", "UPPER"],
  [20, "EG-KN", "Qena", "قنا", "UPPER"],
  [21, "EG-ASN", "Aswan", "أسوان", "UPPER"],
  [22, "EG-LX", "Luxor", "الأقصر", "UPPER"],
  [23, "EG-BA", "Red Sea", "البحر الأحمر", "FRONTIER"],
  [24, "EG-WAD", "New Valley", "الوادي الجديد", "FRONTIER"],
  [25, "EG-MT", "Matrouh", "مطروح", "FRONTIER"],
  [26, "EG-SIN", "North Sinai", "شمال سيناء", "SINAI"],
  [27, "EG-JS", "South Sinai", "جنوب سيناء", "SINAI"],
];

async function ensureAdminUnit(data: {
  governorateId: string;
  parentId: string | null;
  level: "CITY" | "MARKAZ" | "DISTRICT" | "NEIGHBORHOOD";
  nameEn: string;
  nameAr: string;
  slug: string;
  path: string;
  centroidLat?: number;
  centroidLng?: number;
}) {
  const existing = await prisma.adminUnit.findFirst({
    where: { governorateId: data.governorateId, level: data.level, nameEn: data.nameEn, parentId: data.parentId },
  });
  if (existing) return existing;
  return prisma.adminUnit.create({ data });
}

async function main() {
  console.log("seeding governorates...");
  for (const [code, isoCode, nameEn, nameAr, region] of GOVERNORATES) {
    // Only Sohag starts visible and open. Every other governorate is seeded but
    // hidden until the owner switches it on from the admin console.
    const enabled = code === 19;
    await prisma.governorate.upsert({
      where: { code },
      update: { isoCode, nameEn, nameAr, region, isVisible: enabled, isOpen: enabled },
      create: { code, isoCode, nameEn, nameAr, region, isVisible: enabled, isOpen: enabled },
    });
  }
  const count = await prisma.governorate.count();
  if (count !== 27) throw new Error(`expected 27 governorates, found ${count}`);

  const sohag = await prisma.governorate.findUniqueOrThrow({ where: { code: 19 } });

  console.log("seeding Sohag geography...");
  // Three levels, all data: governorate -> markaz (قسم/مركز) -> neighborhood (حي).
  // Visibility and open/closed are the owner's switches, never derived from
  // whether merchants exist. Starter data, editable from the admin console.
  const sohagMarkaz = await ensureAdminUnit({
    governorateId: sohag.id,
    parentId: null,
    level: "MARKAZ",
    nameEn: "Sohag Markaz",
    nameAr: "قسم سوهاج",
    slug: "sohag-markaz",
    path: "/sohag/sohag-markaz",
    centroidLat: 26.5591,
    centroidLng: 31.6957,
  });
  const manshaaMarkaz = await ensureAdminUnit({
    governorateId: sohag.id,
    parentId: null,
    level: "MARKAZ",
    nameEn: "El Manshaa Markaz",
    nameAr: "مركز المنشأة",
    slug: "el-manshaa-markaz",
    path: "/sohag/el-manshaa-markaz",
    centroidLat: 26.4769,
    centroidLng: 31.8031,
  });

  for (const markaz of [sohagMarkaz, manshaaMarkaz]) {
    await prisma.adminUnit.update({ where: { id: markaz.id }, data: { isVisible: true, isOpen: true } });
  }

  const neighborhoods: Array<[string, string, string, string, boolean]> = [
    ["Al Kawthar", "حي الكوثر", "al-kawthar", sohagMarkaz.id, true],
    ["Al Zohour", "حي الزهور", "al-zohour", sohagMarkaz.id, true],
    ["Al Shahid", "حي الشهيد", "al-shahid", sohagMarkaz.id, false],
    ["El Manshaa El Gedida", "حي المنشأة الجديدة", "el-manshaa-gedida", manshaaMarkaz.id, true],
    ["Al Thawra", "حي الثورة", "al-thawra", manshaaMarkaz.id, false],
  ];
  for (const [nameEn, nameAr, slug, parentId, isVisible] of neighborhoods) {
    const unit = await ensureAdminUnit({
      governorateId: sohag.id,
      parentId,
      level: "NEIGHBORHOOD",
      nameEn,
      nameAr,
      slug,
      path: `/sohag/${slug}`,
    });
    await prisma.adminUnit.update({ where: { id: unit.id }, data: { isVisible, isOpen: true } });
  }

  const kawthar = await prisma.adminUnit.findFirstOrThrow({
    where: { slug: "al-kawthar", governorateId: sohag.id },
  });

  console.log("seeding commission rule...");
  // No commission rule is seeded. Every rate in this system is a number the
  // owner types in; a shipped 10% default would be an invented price.

  console.log("seeding merchants...");
  const merchantSeeds = [
    {
      slug: "sohag-fresh-market",
      legalName: "Sohag Fresh Market LLC",
      nameEn: "Sohag Fresh Market",
      nameAr: "سوق سوهاج الطازج",
      phone: "+201000000001",
      email: "fresh@example.com",
      adminUnitId: sohagMarkaz.id,
      products: [
        // Latin digits in names: Arabic-Indic digits in a product name read as
        // "0" in the app font next to a quantity, which looks like a wrong number
        { sku: "FR-001", nameEn: "Tomatoes 1kg", nameAr: "طماطم 1 كجم", price: 2500n, stock: 120 },
        { sku: "FR-002", nameEn: "Potatoes 1kg", nameAr: "بطاطس 1 كجم", price: 1800n, stock: 200 },
        { sku: "FR-003", nameEn: "Baladi Bread 5 pack", nameAr: "عيش بلدي 5 أرغفة", price: 1000n, stock: 80 },
      ],
    },
    {
      slug: "manshaa-pharmacy",
      legalName: "El Manshaa Pharmacy",
      nameEn: "El Manshaa Pharmacy",
      nameAr: "صيدلية المنشأة",
      phone: "+201000000002",
      email: "pharmacy@example.com",
      adminUnitId: manshaaMarkaz.id,
      products: [
        { sku: "PH-001", nameEn: "Paracetamol 500mg", nameAr: "باراسيتامول 500 مجم", price: 1500n, stock: 300 },
        { sku: "PH-002", nameEn: "Vitamin C 1000mg", nameAr: "فيتامين سي 1000", price: 6500n, stock: 60 },
      ],
    },
  ];

  const merchantIds: string[] = [];
  for (const seed of merchantSeeds) {
    const merchant = await prisma.merchant.upsert({
      where: { slug: seed.slug },
      update: {},
      create: {
        slug: seed.slug,
        legalName: seed.legalName,
        nameEn: seed.nameEn,
        nameAr: seed.nameAr,
        phone: seed.phone,
        email: seed.email,
        status: "ACTIVE",
        governorateId: sohag.id,
        adminUnitId: seed.adminUnitId,
        approvedAt: new Date(),
      },
    });
    merchantIds.push(merchant.id);

    const branch = await prisma.merchantBranch.upsert({
      where: { id: `${merchant.id}-main` },
      update: {},
      create: {
        id: `${merchant.id}-main`,
        merchantId: merchant.id,
        adminUnitId: seed.adminUnitId,
        nameEn: `${seed.nameEn} - Main`,
        nameAr: `${seed.nameAr} - الفرع الرئيسي`,
        addressLine: "شارع الثورة",
        phone: seed.phone,
      },
    });

    const zone = await prisma.deliveryZone.create({
      data: {
        merchantId: merchant.id,
        nameEn: `${seed.nameEn} zone`,
        nameAr: `منطقة ${seed.nameAr}`,
        type: "ADMIN_UNIT",
        adminUnitId: seed.adminUnitId,
        feeRules: {
          create: [
            { minOrderMinor: 0n, maxOrderMinor: 20000n, feeMinor: 1500n, etaMinMinutes: 30, etaMaxMinutes: 45 },
            { minOrderMinor: 20001n, feeMinor: 0n, etaMinMinutes: 35, etaMaxMinutes: 60 },
          ],
        },
        branches: { create: [{ branchId: branch.id }] },
      },
    });
    void zone;

    const category = await prisma.category.create({
      data: { merchantId: merchant.id, nameEn: "Essentials", nameAr: "أساسيات", sortOrder: 1 },
    });

    for (const p of seed.products) {
      await prisma.product.upsert({
        where: { merchantId_sku: { merchantId: merchant.id, sku: p.sku } },
        update: {},
        create: {
          merchantId: merchant.id,
          categoryId: category.id,
          sku: p.sku,
          nameEn: p.nameEn,
          nameAr: p.nameAr,
          priceMinor: p.price,
          status: "ACTIVE",
          trackStock: true,
          stockQty: p.stock,
        },
      });
    }

    const balance = await prisma.merchantBalance.findFirst({ where: { merchantId: merchant.id } });
    if (!balance) {
      await prisma.merchantBalance.create({ data: { merchantId: merchant.id } });
    }
    const account = await prisma.ledgerAccount.findFirst({ where: { merchantId: merchant.id, type: "MERCHANT_PAYABLE" } });
    if (!account) {
      await prisma.ledgerAccount.create({
        data: {
          key: `MERCHANT_PAYABLE:${merchant.id}:EGP`,
          type: "MERCHANT_PAYABLE",
          merchantId: merchant.id,
        },
      });
    }
  }

  for (const type of ["PLATFORM_REVENUE", "CASH_IN_TRANSIT", "DELIVERY_PAYABLE", "CUSTOMER_REFUND_CLEARING"] as const) {
    const key = `${type}:platform:EGP`;
    const exists = await prisma.ledgerAccount.findUnique({ where: { key } });
    if (!exists) {
      await prisma.ledgerAccount.create({ data: { key, type } });
    }
  }

  console.log("seeding users...");
  const customer = await prisma.user.upsert({
    where: { phone: "+201200000001" },
    update: {},
    create: {
      phone: "+201200000001",
      email: "customer@example.com",
      fullName: "عميل تجريبي",
      passwordHash: hashPassword("Passw0rd!23"),
      role: "CUSTOMER",
      isPhoneVerified: true,
    },
  });

  const ownerOne = await prisma.user.upsert({
    where: { phone: "+201000000001" },
    update: {},
    create: {
      phone: "+201000000001",
      fullName: "صاحب سوق سوهاج الطازج",
      passwordHash: hashPassword("Passw0rd!23"),
      role: "MERCHANT_USER",
      isPhoneVerified: true,
    },
  });
  const ownerTwo = await prisma.user.upsert({
    where: { phone: "+201000000002" },
    update: {},
    create: {
      phone: "+201000000002",
      fullName: "صاحب صيدلية المنشأة",
      passwordHash: hashPassword("Passw0rd!23"),
      role: "MERCHANT_USER",
      isPhoneVerified: true,
    },
  });

  await prisma.merchantMember.upsert({
    where: { merchantId_userId: { merchantId: merchantIds[0]!, userId: ownerOne.id } },
    update: {},
    create: { merchantId: merchantIds[0]!, userId: ownerOne.id, role: "OWNER" },
  });
  await prisma.merchantMember.upsert({
    where: { merchantId_userId: { merchantId: merchantIds[1]!, userId: ownerTwo.id } },
    update: {},
    create: { merchantId: merchantIds[1]!, userId: ownerTwo.id, role: "OWNER" },
  });

  await prisma.user.upsert({
    where: { phone: "+201200000009" },
    update: {},
    create: {
      phone: "+201200000009",
      fullName: "مدير المنصة",
      passwordHash: hashPassword("Passw0rd!23"),
      role: "ADMIN",
      isPhoneVerified: true,
    },
  });

  const existingAddress = await prisma.address.findFirst({ where: { customerId: customer.id } });
  if (!existingAddress) {
    await prisma.address.create({
      data: {
        customerId: customer.id,
        adminUnitId: kawthar.id,
        label: "Home",
        street: "شارع الثورة",
        building: "12",
        floor: "3",
        apartment: "7",
        phone: customer.phone,
        isDefault: true,
        lat: 26.5591,
        lng: 31.6957,
      },
    });
  }

  console.log("seeding staff roles...");
  const roleSeeds: Array<[string, string, string, string[]]> = [
    ["orders-clerk", "موظف طلبات", "Orders clerk", ["ORDERS_VIEW", "ORDERS_MANAGE"]],
    ["merchant-reviewer", "مراجع متاجر", "Merchant reviewer", ["MERCHANTS_REVIEW", "ORDERS_VIEW"]],
    ["support", "دعم فني", "Support", ["ORDERS_VIEW", "MERCHANTS_REVIEW", "ACCOUNTS_VIEW", "ACCOUNTS_MANAGE"]],
    ["accountant", "محاسب", "Accountant", ["FINANCE_VIEW", "SETTLEMENTS_MANAGE"]],
  ];
  for (const [key, nameAr, nameEn, permissions] of roleSeeds) {
    await prisma.staffRole.upsert({
      where: { key },
      update: { nameAr, nameEn, permissions },
      create: { key, nameAr, nameEn, permissions, isSystem: true },
    });
  }

  await prisma.platformSetting.upsert({
    where: { key: "platform.name" },
    update: { value: { en: "Gari Go", ar: "جاري جو" } },
    create: { key: "platform.name", value: { en: "Gari Go", ar: "جاري جو" } },
  });

  // A few demo orders so the console and the merchant screen have something to
  // show on a fresh install. They are demo data, not test residue: three orders
  // in flight, none delivered, so no money is owed and no ledger entry exists
  // for them yet. The smoke test's own rows are wiped by the reset in
  // scripts/verify.sh, which is why this block lives here and not there.
  console.log("seeding demo orders...");
  const demoCustomer = await prisma.user.findUnique({ where: { phone: "+201200000001" } });
  const demoAddress = demoCustomer
    ? await prisma.address.findFirst({ where: { customerId: demoCustomer.id } })
    : null;
  if (demoCustomer && demoAddress) {
    const demoOrders: Array<{
      code: string;
      merchantIndex: number;
      status: "AWAITING_MERCHANT" | "CONFIRMED" | "OUT_FOR_DELIVERY";
      lines: Array<{ sku: string; quantity: number }>;
      note?: string;
    }> = [
      { code: "GG-1001", merchantIndex: 0, status: "AWAITING_MERCHANT", lines: [{ sku: "FR-001", quantity: 2 }, { sku: "FR-003", quantity: 1 }] },
      { code: "GG-1002", merchantIndex: 0, status: "OUT_FOR_DELIVERY", lines: [{ sku: "FR-002", quantity: 3 }], note: "اتصل قبل الوصول" },
      { code: "GG-1003", merchantIndex: 1, status: "CONFIRMED", lines: [{ sku: "PH-001", quantity: 1 }, { sku: "PH-002", quantity: 1 }] },
    ];

    for (const demo of demoOrders) {
      const existing = await prisma.order.findUnique({ where: { code: demo.code } });
      if (existing) continue;
      const merchantId = merchantIds[demo.merchantIndex]!;
      const branch = await prisma.merchantBranch.findFirst({ where: { merchantId } });
      const zone = await prisma.deliveryZone.findFirst({ where: { merchantId } });
      const products = await prisma.product.findMany({ where: { merchantId, sku: { in: demo.lines.map((l) => l.sku) } } });
      if (!branch || products.length === 0) continue;

      const lines = demo.lines
        .map((line) => {
          const product = products.find((p) => p.sku === line.sku);
          if (!product) return null;
          return {
            productId: product.id,
            nameArSnapshot: product.nameAr,
            nameEnSnapshot: product.nameEn,
            unitPriceMinor: product.priceMinor,
            quantity: line.quantity,
            lineTotalMinor: product.priceMinor * BigInt(line.quantity),
          };
        })
        .filter((line): line is NonNullable<typeof line> => line !== null);

      const subtotal = lines.reduce((sum, line) => sum + line.lineTotalMinor, 0n);
      const deliveryFeeMinor = subtotal >= 20000n ? 0n : 1500n;
      // no commission is written on demo orders: there is no configured rate,
      // and a made-up one here would be exactly the invented number we forbid
      const commissionBps = 0;
      const commissionMinor = 0n;

      await prisma.order.create({
        data: {
          code: demo.code,
          customerId: demoCustomer.id,
          merchantId,
          branchId: branch.id,
          addressId: demoAddress.id,
          zoneId: zone?.id ?? null,
          status: demo.status,
          itemsSubtotalMinor: subtotal,
          deliveryFeeMinor,
          totalMinor: subtotal + deliveryFeeMinor,
          commissionRateBps: commissionBps,
          commissionMinor,
          merchantNetMinor: subtotal - commissionMinor,
          customerNote: demo.note ?? null,
          confirmedAt: demo.status === "AWAITING_MERCHANT" ? null : new Date(),
          items: { create: lines },
          statusEvents: {
            create: [
              { toStatus: "AWAITING_MERCHANT", actorType: "CUSTOMER", actorId: demoCustomer.id, note: "تم استلام الطلب" },
              ...(demo.status === "AWAITING_MERCHANT"
                ? []
                : [{ toStatus: demo.status, actorType: "MERCHANT" as const, note: null }]),
            ],
          },
        },
      });
    }
  }

  // Seller types are chosen by the seller at registration; the demo merchants
  // are businesses because that is what their paperwork says. Nothing is
  // inferred for a real seller: the column stays null until they pick.
  await prisma.merchant.updateMany({ where: { slug: "sohag-fresh-market" }, data: { sellerType: "BUSINESS" } });
  await prisma.merchant.updateMany({ where: { slug: "manshaa-pharmacy" }, data: { sellerType: "BUSINESS" } });

  // What each kind of seller has to hand over before they can sell. This is
  // data: the owner edits it from the console, and changing it changes the
  // registration flow without a deploy.
  console.log("seeding seller requirements...");
  const requirementSeeds: Array<[string, string, string, string, number]> = [
    ["BUSINESS", "COMMERCIAL_REGISTER", "السجل التجاري", "Commercial register", 1],
    ["BUSINESS", "TAX_CARD", "البطاقة الضريبية", "Tax card", 2],
    ["BUSINESS", "NATIONAL_ID", "بطاقة الرقم القومي للمالك", "Owner national ID", 3],
    ["BUSINESS", "BANK_ACCOUNT", "حساب بنكي باسم النشاط", "Business bank account", 4],
    ["INDIVIDUAL", "NATIONAL_ID", "بطاقة الرقم القومي", "National ID", 1],
    ["INDIVIDUAL", "BANK_ACCOUNT", "حساب بنكي أو محفظة باسمك", "Bank account or wallet", 2],
  ];
  for (const [sellerType, field, labelAr, labelEn, sortOrder] of requirementSeeds) {
    await prisma.sellerVerificationRequirement.upsert({
      where: { sellerType_field: { sellerType: sellerType as never, field: field as never } },
      update: { labelAr, labelEn, sortOrder, isActive: true },
      create: {
        sellerType: sellerType as never,
        field: field as never,
        labelAr,
        labelEn,
        sortOrder,
        isRequired: true,
        isActive: true,
      },
    });
  }

  // No fee or tax rule is seeded on purpose. Every rate in this system is a
  // number the owner types in; a shipped default would be an invented rate.

  console.log("seed complete");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
