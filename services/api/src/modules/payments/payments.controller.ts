import { Body, Controller, HttpCode, Post, Req } from "@nestjs/common";
import { Public, type RequestWithUser } from "../../common/context";
import { PaymentsService } from "./payments.service";

@Controller("webhooks")
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Public()
  @Post("kashier")
  @HttpCode(200)
  kashier(@Body() body: Record<string, unknown>, @Req() req: RequestWithUser) {
    return this.payments.handleKashier(body ?? {}, req.ip);
  }
}
