import type { SalesQuoteRecord } from "../types/business";

/** Prepare a draft in the user's email app from the saved quote. */
export function buildQuoteEmailLink(quote: SalesQuoteRecord, checkoutUrl?: string): string {
  if (!quote.customerEmail) throw new Error("The quote has no customer email.");
  const money = (amount: number) => amount.toLocaleString("en-CA", { style: "currency", currency: "CAD" });
  const subject = `Your Cedar Shop quote ${quote.id}`;
  const body = [
    `Hello ${quote.customerName},`, "", "Here is your Cedar Shop quote:", "",
    ...quote.items.map((item) => `${item.name} (${item.sku}): ${item.quantity} × ${money(item.unitPrice)} = ${money(item.quantity * item.unitPrice)}`),
    "", `Subtotal: ${money(quote.subtotal)}`, `Discount: ${quote.discountPercent}%`,
    `Quote total: ${money(quote.total)}`, "",
    ...(checkoutUrl ? [`Pay online: ${checkoutUrl}`, ""] : []),
    "Please contact The Cedar Shop if you have any questions.",
  ].join("\r\n");
  const recipient = encodeURIComponent(quote.customerEmail).replace(/%40/gi, "@");
  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
