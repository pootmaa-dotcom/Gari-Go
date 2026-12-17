import { createParamDecorator, ExecutionContext } from "@nestjs/common";

export interface MerchantContext {
  merchantId: string;
  role: string;
}

/** The merchant this request acts for, resolved and verified by MerchantContextGuard. */
export const CurrentMerchant = createParamDecorator((_data: unknown, ctx: ExecutionContext): MerchantContext => {
  const req = ctx.switchToHttp().getRequest();
  return { merchantId: req.merchantId as string, role: req.merchantRole as string };
});
