import type { SalesQuoteRecord } from "./types/types";

/** Prepare a draft in the user's email app from the saved quote. */
export function buildQuoteEmailLink(quote: SalesQuoteRecord): string {
  if (!quote.customerEmail) throw new Error("The quote has no customer email.");
  const money = (amount: number) => amount.toLocaleString("en-CA", { style: "currency", currency: "CAD" });
  const subject = `Your Cedar Shop quote ${quote.id}`;
  const body = [
    `Hello ${quote.customerName},`,
    "",
    "Here is your Cedar Shop quote:",
    "",
    ...quote.items.map((item) => {
      const lineTotal = item.lineTotal ?? item.unitPrice * item.quantity;
      const tax = item.tax === undefined ? "" : ` + GST ${money(item.tax)}`;
      return `${item.name} (${item.sku}): ${item.quantity} × ${money(item.unitPrice)} = ${money(lineTotal)}${tax}`;
    }),
    "",
    `Subtotal: ${money(quote.subtotal)}`,
    `Discount (${quote.discountPercent}%): -${money(quote.discountAmount ?? quote.subtotal * quote.discountPercent / 100)}`,
    ...(quote.taxableSubtotal === undefined
      ? []
      : [`Taxable amount: ${money(quote.taxableSubtotal)}`]),
    ...(quote.tax === undefined
      ? []
      : [`GST (${((quote.taxRate ?? 0.05) * 100).toFixed(2)}%): ${money(quote.tax)}`]),
    `Quote total: ${money(quote.total)}`,
    "",
    "Please contact The Cedar Shop if you have any questions.",
  ].join("\r\n");
  const recipient = encodeURIComponent(quote.customerEmail).replace(/%40/gi, "@");
  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
