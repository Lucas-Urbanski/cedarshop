import type { OrderStatus } from "./types/types";

/** Customer actions for a priced order; payment is a simulation only. */
export type QuoteAction = "accept" | "reject" | "simulate-payment";

export function nextQuoteStatus(
  status: OrderStatus,
  action: QuoteAction,
  rejectionReason = "",
): OrderStatus {
  if (status === "Awaiting Approval" && action === "accept") {
    return "Awaiting Demo Payment";
  }

  if (status === "Awaiting Approval" && action === "reject") {
    if (!rejectionReason.trim()) {
      throw new Error("Provide a reason for rejecting the quote.");
    }
    return "Quote Rejected";
  }

  if (status === "Awaiting Demo Payment" && action === "simulate-payment") {
    return "In Progress";
  }

  throw new Error("This action is not available for the current order status.");
}
