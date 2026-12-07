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

test("includes discounted line totals and GST when present", () => {
  const gstQuote = {
    ...quote,
    items: [{ ...quote.items[0], lineTotal: 22.5, tax: 1.13 }],
    discountAmount: 2.5,
    taxableSubtotal: 22.5,
    taxRate: 0.05,
    tax: 1.13,
    total: 23.63,
  };
  const params = new URLSearchParams(
    buildQuoteEmailLink(gstQuote).slice("mailto:".length).split("?")[1],
  );
  const body = params.get("body");

  assert.match(body, /22\.50 \+ GST \$1\.13/);
  assert.match(body, /Taxable amount: \$22\.50/);
  assert.match(body, /GST \(5\.00%\): \$1\.13/);
  assert.match(body, /Quote total: \$23\.63/);
});

test("does not create a draft without a recipient", () => {
  assert.throws(() => buildQuoteEmailLink({ ...quote, customerEmail: undefined }));
});
