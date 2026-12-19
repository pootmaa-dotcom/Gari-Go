import { Body, Controller, Get, Param, Post, Req } from "@nestjs/common";
import { CurrentUser, type AuthUser, type RequestWithUser } from "../../common/context";
import { OrdersService } from "./orders.service";

@Controller("orders")
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>, @Req() req: RequestWithUser) {
    const header = req.headers["idempotency-key"];
    const idempotencyKey = typeof header === "string" ? header : undefined;
    return this.orders.create(user.userId, {
      merchantSlug: body.merchantSlug,
      addressId: body.addressId,
      items: body.items,
      paymentMethod: body.paymentMethod,
      customerNote: body.customerNote,
      idempotencyKey,
    });
  }

  @Post("quote")
  quote(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.orders.quote(user.userId, {
      merchantSlug: body.merchantSlug,
      addressId: body.addressId,
      items: body.items,
      paymentMethod: body.paymentMethod,
    });
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.orders.listForCustomer(user.userId);
  }

  @Get(":id")
  get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.orders.forCustomer(user.userId, id);
  }
}
