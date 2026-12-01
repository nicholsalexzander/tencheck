export type PlanId = "monthly" | "annual";

export type PurchaseReceipt = {
  provider: "mock" | "revenuecat" | "stripe";
  plan: PlanId;
  mock: boolean;
  amountCents: number;
  raw: Record<string, unknown>;
};

export interface PaymentsProvider {
  readonly id: "mock" | "revenuecat" | "stripe";
  readonly label: string;
  purchase(input: { userId: string; plan: PlanId }): Promise<PurchaseReceipt>;
}

export function planAmountCents(plan: PlanId): number {
  return plan === "annual" ? 7900 : 999;
}

export function selectPaymentsProvider(): "mock" | "revenuecat" | "stripe" {
  const v = process.env.PAYMENTS_PROVIDER?.trim().toLowerCase();
  if (v === "stripe" || v === "revenuecat") return v;
  return "mock";
}
