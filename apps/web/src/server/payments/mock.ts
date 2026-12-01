import { MOCK_PAYMENTS_LABEL } from "@tencheck/shared";
import { newId, nowIso } from "../ids";
import {
  planAmountCents,
  type PaymentsProvider,
  type PlanId,
  type PurchaseReceipt,
} from "./provider";

/** Clearly labeled MOCK purchase provider. Runs the same unlock path as later adapters. */
export class MockPaymentsProvider implements PaymentsProvider {
  readonly id = "mock" as const;
  readonly label = MOCK_PAYMENTS_LABEL;

  async purchase(input: { userId: string; plan: PlanId }): Promise<PurchaseReceipt> {
    return {
      provider: "mock",
      plan: input.plan,
      mock: true,
      amountCents: planAmountCents(input.plan),
      raw: {
        preview: true,
        label: MOCK_PAYMENTS_LABEL,
        userId: input.userId,
        receiptId: newId(),
        purchasedAt: nowIso(),
      },
    };
  }
}
