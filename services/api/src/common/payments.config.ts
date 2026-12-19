/**
 * Card payments are a switch, and the switch is off unless the deployment
 * turns it on and gives it a secret. Nothing here reads a key: the values come
 * from the environment, and an API with none of them still starts and serves
 * cash orders exactly as before.
 */
export function cardPaymentsEnabled(): boolean {
  const flag = String(process.env.PAYMENTS_CARD_ENABLED ?? "false").toLowerCase() === "true";
  const mode = String(process.env.KASHIER_MODE ?? "disabled").toLowerCase();
  const secret = String(process.env.KASHIER_WEBHOOK_SECRET ?? "");
  return flag && mode !== "disabled" && secret.length > 0;
}

/** Why card payments are off, for the error a customer sees. */
export function cardPaymentsOffReason(): string {
  if (String(process.env.PAYMENTS_CARD_ENABLED ?? "false").toLowerCase() !== "true") {
    return "card payments are switched off on this deployment";
  }
  if (String(process.env.KASHIER_MODE ?? "disabled").toLowerCase() === "disabled") {
    return "the payment gateway is not configured on this deployment";
  }
  return "the payment gateway has no webhook secret on this deployment";
}
