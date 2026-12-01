import { MockPaymentsProvider } from "./mock";
import { RevenueCatPaymentsProvider } from "./revenuecat";
import { StripeTestPaymentsProvider } from "./stripe";
import { selectPaymentsProvider, type PaymentsProvider } from "./provider";

export type { PaymentsProvider, PlanId, PurchaseReceipt } from "./provider";
export { selectPaymentsProvider } from "./provider";
export { MockPaymentsProvider } from "./mock";
export { StripeTestPaymentsProvider } from "./stripe";
export { RevenueCatPaymentsProvider } from "./revenuecat";

export function getPaymentsProvider(): PaymentsProvider {
  const id = selectPaymentsProvider();
  if (id === "stripe") return new StripeTestPaymentsProvider();
  if (id === "revenuecat") return new RevenueCatPaymentsProvider();
  return new MockPaymentsProvider();
}
