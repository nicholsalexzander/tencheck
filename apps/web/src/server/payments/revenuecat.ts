import type { PaymentsProvider, PlanId, PurchaseReceipt } from "./provider";

/**
 * RevenueCat adapter seam for a later Expo / store IAP path.
 * Expo Go cannot do native IAP; do not call this from the preview client.
 */
export class RevenueCatPaymentsProvider implements PaymentsProvider {
  readonly id = "revenuecat" as const;
  readonly label = "RevenueCat (not configured)";

  async purchase(input: { userId: string; plan: PlanId }): Promise<PurchaseReceipt> {
    if (!process.env.REVENUECAT_API_KEY) {
      throw new Error(
        "RevenueCat adapter is selected but REVENUECAT_API_KEY is not set. Use PAYMENTS_PROVIDER=mock for the preview.",
      );
    }
    void input;
    throw new Error("RevenueCat is not wired in this preview. Keep PAYMENTS_PROVIDER=mock.");
  }
}
