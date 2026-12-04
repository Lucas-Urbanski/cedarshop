import assert from "node:assert/strict";
import { test } from "node:test";
import { buildQuoteEmailLink } from "./quoteEmail.ts";

const quote = {
  id: "Q-1", customerName: "Alex & Co", customerEmail: "alex+quote@example.com",
  items: [{ sku: "CED-001", name: "Cedar & pine", unitPrice: 12.5, quantity: 2 }],
  subtotal: 25, discountPercent: 10, total: 22.5,
};

test("creates an encoded draft with the saved recipient and quote details", () => {
  const link = buildQuoteEmailLink(quote);
  const [address, query] = link.slice("mailto:".length).split("?");
  const params = new URLSearchParams(query);
  assert.equal(decodeURIComponent(address), quote.customerEmail);
  assert.match(params.get("subject"), /Q-1/);
  assert.match(params.get("body"), /Alex & Co/);
  assert.match(params.get("body"), /Cedar & pine/);
  assert.match(params.get("body"), /22\.50/);
});

test("does not create a draft without a recipient", () => {
  assert.throws(() => buildQuoteEmailLink({ ...quote, customerEmail: undefined }));
});
