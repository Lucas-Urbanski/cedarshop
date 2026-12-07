import { createServer } from "node:http";

const stripeKey = process.env.STRIPE_SECRET_KEY;
if (!stripeKey?.startsWith("sk_test_")) {
  throw new Error("Load your Stripe sandbox key in this terminal first.");
}

const appUrl = "http://localhost:3000";
const firestoreUrl =
  "https://firestore.googleapis.com/v1/projects/cedarshoplms/databases/(default)/documents";

function readNumber(field) {
  return Number(field?.integerValue ?? field?.doubleValue ?? NaN);
}

async function readDocument(path, authorization) {
  const response = await fetch(`${firestoreUrl}/${path}`, {
    headers: { Authorization: authorization },
  });
  if (!response.ok) throw new Error(`Firestore read failed (${response.status}).`);
  return (await response.json()).fields;
}

createServer(async (request, response) => {
  response.setHeader("Access-Control-Allow-Origin", appUrl);
  response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  response.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  response.setHeader("Content-Type", "application/json");

  if (request.method === "OPTIONS") {
    response.writeHead(204).end();
    return;
  }

  if (request.method !== "POST" || request.url !== "/checkout") {
    response.writeHead(404).end(JSON.stringify({ error: "Route not found." }));
    return;
  }

  try {
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith("Bearer ")) {
      response.writeHead(401).end(JSON.stringify({ error: "Sign in first." }));
      return;
    }

    let body = "";
    for await (const chunk of request) {
      body += chunk;
      if (body.length > 4096) throw new Error("Request is too large.");
    }

    const { quoteId } = JSON.parse(body);
    if (typeof quoteId !== "string" || !/^[A-Za-z0-9]{20}$/.test(quoteId)) {
      throw new Error("Invalid quote ID.");
    }

    // Firestore applies the existing quote-read rules to the employee's token.
    const quote = await readDocument(`salesQuotes/${quoteId}`, authorization);
    const items = quote.items?.arrayValue?.values ?? [];
    const discount = readNumber(quote.discountPercent);

    if (!items.length || !Number.isFinite(discount) || discount < 0 || discount > 100) {
      throw new Error("The quote has invalid items or discount.");
    }

    let subtotalCents = 0;
    for (const entry of items) {
      const item = entry.mapValue.fields;
      const sku = item.sku?.stringValue;
      const quantity = readNumber(item.quantity);

      if (typeof sku !== "string" || !/^[A-Za-z0-9_-]+$/.test(sku) ||
          !Number.isSafeInteger(quantity) || quantity < 1) {
        throw new Error("Invalid quote item.");
      }

      const product = await readDocument(`products/${sku}`, authorization);
      const priceCents = Math.round(readNumber(product.price) * 100);
      if (!Number.isSafeInteger(priceCents) || priceCents < 0 ||
          priceCents !== Math.round(readNumber(item.unitPrice) * 100)) {
        throw new Error("Product pricing changed. Save a fresh quote.");
      }

      subtotalCents += priceCents * quantity;
    }

    const amountCents = Math.round(subtotalCents * (1 - discount / 100));
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0 ||
        amountCents !== Math.round(readNumber(quote.total) * 100)) {
      throw new Error("The quote total could not be verified.");
    }

    const form = new URLSearchParams({
      mode: "payment",
      "payment_method_types[0]": "card",
      "line_items[0][price_data][currency]": "cad",
      "line_items[0][price_data][product_data][name]": `Cedar Shop quote ${quoteId}`,
      "line_items[0][price_data][unit_amount]": String(amountCents),
      "line_items[0][quantity]": "1",
      "metadata[quoteId]": quoteId,
      success_url: `${appUrl}/sales?checkout=returned`,
      cancel_url: `${appUrl}/sales?checkout=canceled`,
    });

    const stripeResponse = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { Authorization: `Bearer ${stripeKey}` },
      body: form,
    });

    const session = await stripeResponse.json();
    if (!stripeResponse.ok || typeof session.url !== "string") {
      throw new Error(session.error?.message ?? "Stripe did not return a checkout URL.");
    }

    response.end(JSON.stringify({ url: session.url }));
  } catch (error) {
    console.error(error.message);
    response.writeHead(400).end(JSON.stringify({ error: "Could not create checkout." }));
  }
}).listen(4242, "127.0.0.1", () => {
  console.log("Checkout server ready at http://127.0.0.1:4242/checkout");
});