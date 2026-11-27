import { planAmountCents, type PaymentsProvider, type PlanId, type PurchaseReceipt } from "./provider";

/**
 * Stripe test-mode adapter seam for the companion web paywall.
 * Drop in `STRIPE_SECRET_KEY` (test) later. No live keys in this preview.
 */
export class StripeTestPaymentsProvider implements PaymentsProvider {
  readonly id = "stripe" as const;
  readonly label = "Stripe test mode (not configured)";

  async purchase(input: { userId: string; plan: PlanId }): Promise<PurchaseReceipt> {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) {
      throw new Error(
        "Stripe adapter is selected but STRIPE_SECRET_KEY is not set. Use PAYMENTS_PROVIDER=mock for the preview.",
      );
    }
    void input;
    void planAmountCents;
    throw new Error("Stripe test-mode checkout is not wired in this preview. Keep PAYMENTS_PROVIDER=mock.");
  }
}
