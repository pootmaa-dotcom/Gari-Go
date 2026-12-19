import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res, UseGuards } from "@nestjs/common";
import { createReadStream } from "node:fs";
import { CurrentMerchant, type MerchantContext } from "../../common/merchant.decorator";
import { CurrentUser, Public, Roles, type AuthUser } from "../../common/context";
import { MerchantContextGuard, RolesGuard } from "../../common/guards";
import { requireInt } from "../../common/validation";
import { FinanceService } from "../finance/finance.service";
import { OrdersService } from "../orders/orders.service";
import { MerchantService } from "./merchant.service";

/** The raw request body is the file, so only the header map and the stream matter. */
type RawUploadRequest = NodeJS.ReadableStream & { headers: Record<string, string | string[] | undefined> };
type RawResponse = { setHeader(name: string, value: string): void; status(code: number): unknown };

@Controller("merchant")
@UseGuards(MerchantContextGuard, RolesGuard)
@Roles("MERCHANT_USER", "ADMIN")
export class MerchantController {
  constructor(
    private readonly merchants: MerchantService,
    private readonly orders: OrdersService,
    private readonly finance: FinanceService,
  ) {}

  @Get("me")
  me(@CurrentMerchant() ctx: MerchantContext) {
    return this.merchants.profile(ctx.merchantId);
  }

  @Get("verifications")
  verifications(@CurrentMerchant() ctx: MerchantContext) {
    return this.merchants.verifications(ctx.merchantId);
  }

  @Post("verifications/:field")
  submitVerification(@CurrentMerchant() ctx: MerchantContext, @Param("field") field: string, @Body() body: Record<string, unknown>) {
    return this.merchants.submitVerification(ctx.merchantId, field, body);
  }

  /**
   * The same document as a file. The body is the file itself and the
   * content-type is its type, so nothing has to be parsed to know what arrived.
   */
  @Post("verifications/:field/file")
  async uploadVerificationFile(
    @CurrentMerchant() ctx: MerchantContext,
    @Param("field") field: string,
    @Req() req: RawUploadRequest,
    @Res({ passthrough: true }) res: RawResponse,
  ) {
    const header = req.headers["content-type"];
    const contentType = Array.isArray(header) ? header[0] : header;
    const result = await this.merchants.uploadVerificationFile(ctx.merchantId, field, contentType, req, req.headers["x-file-name"]);
    res.status(201);
    return result;
  }

  @Get("verifications/:field/file")
  async verificationFile(
    @CurrentMerchant() ctx: MerchantContext,
    @Param("field") field: string,
    @Res() res: RawResponse,
  ) {
    const file = await this.merchants.verificationFile(ctx.merchantId, field);
    res.setHeader("content-type", file.mime);
    res.setHeader("content-disposition", `inline; filename="${file.filename}"`);
    res.setHeader("cache-control", "private, no-store");
    createReadStream(file.path).pipe(res as unknown as NodeJS.WritableStream);
  }

  @Get("categories")
  categories(@CurrentMerchant() ctx: MerchantContext) {
    return this.merchants.categories(ctx.merchantId);
  }

  @Post("categories")
  createCategory(@CurrentMerchant() ctx: MerchantContext, @Body() body: Record<string, unknown>) {
    return this.merchants.createCategory(ctx.merchantId, body);
  }

  @Get("settings")
  settings(@CurrentMerchant() ctx: MerchantContext) {
    return this.merchants.settings(ctx.merchantId);
  }

  @Patch("settings")
  updateSettings(@CurrentMerchant() ctx: MerchantContext, @Body() body: Record<string, unknown>) {
    return this.merchants.updateSettings(ctx.merchantId, body);
  }

  @Get("settlements")
  settlements(@CurrentMerchant() ctx: MerchantContext) {
    return this.merchants.settlements(ctx.merchantId);
  }

  @Get("products")
  products(@CurrentMerchant() ctx: MerchantContext) {
    return this.merchants.products(ctx.merchantId);
  }

  @Post("products")
  createProduct(@CurrentMerchant() ctx: MerchantContext, @Body() body: Record<string, unknown>) {
    return this.merchants.createProduct(ctx.merchantId, body);
  }

  @Post("products/:id/image")
  uploadImage(@CurrentMerchant() ctx: MerchantContext, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    return this.merchants.uploadImage(ctx.merchantId, id, body.dataUrl);
  }

  @Patch("products/:id")
  updateProduct(
    @CurrentMerchant() ctx: MerchantContext,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.merchants.updateProduct(ctx.merchantId, id, body);
  }

  @Get("orders")
  listOrders(@CurrentMerchant() ctx: MerchantContext, @Query("status") status?: string) {
    return this.orders.listForMerchant(ctx.merchantId, status);
  }

  @Patch("orders/:id/status")
  updateOrderStatus(
    @CurrentMerchant() ctx: MerchantContext,
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.orders.updateStatus(
      ctx.merchantId,
      id,
      body.status,
      user.userId,
      typeof body.note === "string" ? body.note : undefined,
    );
  }

  @Get("finance/balance")
  balance(@CurrentMerchant() ctx: MerchantContext) {
    return this.finance.balance(ctx.merchantId);
  }

  @Get("finance/ledger")
  ledger(@CurrentMerchant() ctx: MerchantContext, @Query("limit") limit?: string) {
    return this.finance.ledger(ctx.merchantId, limit ? requireInt(limit, "limit", { min: 1, max: 200 }) : 50);
  }

  @Get("finance/settlements/preview")
  preview(@CurrentMerchant() ctx: MerchantContext, @Query("from") from?: string, @Query("to") to?: string) {
    const { start, end } = this.parsePeriod(from, to);
    return this.finance.settlementPreview(ctx.merchantId, start, end);
  }

  @Post("finance/settlements")
  createSettlement(
    @CurrentMerchant() ctx: MerchantContext,
    @CurrentUser() user: AuthUser,
    @Body() body: Record<string, unknown>,
  ) {
    const { start, end } = this.parsePeriod(
      typeof body.from === "string" ? body.from : undefined,
      typeof body.to === "string" ? body.to : undefined,
    );
    return this.finance.createSettlement(ctx.merchantId, start, end, user.userId);
  }

  private parsePeriod(from?: string, to?: string): { start: Date; end: Date } {
    const end = to ? new Date(to) : new Date();
    const start = from ? new Date(from) : new Date(end.getTime() - 30 * 24 * 3600 * 1000);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new Error("invalid period");
    }
    return { start, end };
  }
}

/** Registration: what each seller type needs, and the application itself. */
@Controller("merchant")
export class MerchantApplyController {
  constructor(private readonly merchants: MerchantService) {}

  @Public()
  @Get("requirements")
  requirements() {
    return this.merchants.requirements();
  }

  @Post("apply")
  apply(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.merchants.apply(user.userId, body);
  }
}
