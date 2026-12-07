"use client";

import { useMemo, useRef, useState } from "react";
import type {
  InventoryRecord,
  ProductRecord,
  SalesProduct,
  SalesQuoteItem,
  SalesQuoteRecord,
} from "@/utils/types/types";
import { collection, doc, runTransaction } from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import { cardClass, inputClass, primaryButton } from "@/styles/tailwind";
import { auth, db } from "@/utils/firebase";
import SearchField from "@/components/SearchField";
import { buildQuoteEmailLink } from "@/utils/quoteEmail";

const GST_RATE = 0.05;
const GST_LABEL = "GST";

const roundMoney = (amount: number) =>
  Math.round((amount + Number.EPSILON) * 100) / 100;

const taxPercentLabel = (rate = GST_RATE) =>
  `${Number((rate * 100).toFixed(2))}%`;

// GST is charged on the discounted amount of each line, rounded per line, so
// the line items always add up to the tax and total printed underneath them.
function calculateQuoteTotals(
  lines: readonly { unitPrice: number; quantity: number }[],
  discountPercent = 0,
  taxRate = GST_RATE,
) {
  const safeRate = Number.isFinite(taxRate) ? Math.max(0, taxRate) : GST_RATE;
  const safeDiscount = Math.min(
    100,
    Math.max(0, Number.isFinite(discountPercent) ? discountPercent : 0),
  );

  const lineTotals = lines.map(({ unitPrice, quantity }) => {
    const gross = roundMoney(
      (Number.isFinite(unitPrice) ? unitPrice : 0) *
        (Number.isFinite(quantity) ? quantity : 0),
    );
    const net = roundMoney(gross - gross * (safeDiscount / 100));

    return { gross, net, tax: roundMoney(net * safeRate) };
  });

  const subtotal = roundMoney(
    lineTotals.reduce((sum, line) => sum + line.gross, 0),
  );
  const taxable = roundMoney(
    lineTotals.reduce((sum, line) => sum + line.net, 0),
  );
  const tax = roundMoney(lineTotals.reduce((sum, line) => sum + line.tax, 0));

  return {
    subtotal,
    discountAmount: roundMoney(subtotal - taxable),
    taxable,
    tax,
    total: roundMoney(taxable + tax),
    taxRate: safeRate,
    lines: lineTotals,
  };
}

const money = (amount: number) =>
  amount.toLocaleString("en-CA", {
    style: "currency",
    currency: "CAD",
  });

export default function SalesDashboard() {
  const {
    items: productRecords,
    loading,
    error: productsError,
  } = useFirestoreCollection<ProductRecord>("products");
  const {
    items: inventoryRecords,
    loading: inventoryLoading,
    error: inventoryError,
  } = useFirestoreCollection<InventoryRecord>("inventory");
  const [search, setSearch] = useState("");
  const [quoteItems, setQuoteItems] = useState<SalesQuoteItem[]>([]);
  const [discount, setDiscount] = useState(0);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const emailInput = useRef<HTMLInputElement>(null);
  const [savingQuote, setSavingQuote] = useState(false);
  const [quoteMessage, setQuoteMessage] = useState("");
  const [savedQuote, setSavedQuote] = useState<SalesQuoteRecord | null>(null);
  const inventoryBySku = useMemo(
    () => new Map(inventoryRecords.map((record) => [record.id, record])),
    [inventoryRecords],
  );
  const products: SalesProduct[] = useMemo(
    () =>
      productRecords.map((product) => ({
        id: product.id,
        sku: product.id,
        name: product.name,
        price: product.price,
        quantity: inventoryBySku.get(product.id)?.quantity ?? 0,
      })),
    [inventoryBySku, productRecords],
  );

  const filteredProducts = products.filter((product) => {
    const term = search.trim().toLowerCase();

    return (
      product.name.toLowerCase().includes(term) ||
      product.sku.toLowerCase().includes(term)
    );
  });

  const totalUnits = products.reduce(
    (sum, product) => sum + product.quantity,
    0,
  );

  const safeDiscount = Math.min(100, Math.max(0, discount || 0));
  // GST is calculated per line on the discounted amount, so the line items
  // shown to the customer add up to the tax and total.
  const totals = useMemo(
    () =>
      calculateQuoteTotals(
        quoteItems.map((item) => ({
          unitPrice: item.product.price,
          quantity: item.quantity,
        })),
        safeDiscount,
      ),
    [quoteItems, safeDiscount],
  );

  function addToQuote(product: SalesProduct) {
    setQuoteItems((current) => {
      const existing = current.find((item) => item.product.id === product.id);

      if (existing) {
        return current.map((item) =>
          item.product.id === product.id
            ? {
                ...item,
                quantity: Math.min(item.quantity + 1, item.product.quantity),
              }
            : item,
        );
      }

      if (product.quantity === 0) return current;

      return [...current, { product, quantity: 1 }];
    });
  }

  function updateQuantity(productId: string, value: number) {
    if (!Number.isFinite(value)) return;

    setQuoteItems((current) =>
      current.map((item) =>
        item.product.id === productId
          ? {
              ...item,
              quantity: Math.min(
                item.product.quantity,
                Math.max(1, Math.trunc(value)),
              ),
            }
          : item,
      ),
    );
  }

  function removeFromQuote(productId: string) {
    setQuoteItems((current) =>
      current.filter((item) => item.product.id !== productId),
    );
  }

  async function saveQuote() {
    const user = auth.currentUser;
    if (!user || quoteItems.length === 0 || !customerName.trim()) return;
    const email = customerEmail.trim();
    if (email && (!emailInput.current?.validity.valid || email.length > 200)) {
      setEmailError("Enter a valid email address, or leave this field blank.");
      emailInput.current?.focus();
      return;
    }
    setEmailError("");

    setSavingQuote(true);
    setQuoteMessage("");
    const quoteRef = doc(collection(db, "salesQuotes"));
    const quoteData = {
      customerName: customerName.trim(),
      ...(email ? { customerEmail: email } : {}),
      createdBy: user.uid,
      createdAt: new Date().toISOString(),
      items: quoteItems.map(({ product, quantity }, index) => ({
        sku: product.sku,
        name: product.name,
        unitPrice: product.price,
        quantity,
        lineTotal: totals.lines[index]?.net ?? 0,
        tax: totals.lines[index]?.tax ?? 0,
      })),
      subtotal: totals.subtotal,
      discountPercent: safeDiscount,
      discountAmount: totals.discountAmount,
      taxableSubtotal: totals.taxable,
      taxRate: totals.taxRate,
      tax: totals.tax,
      total: totals.total,
    };
    const saved: SalesQuoteRecord = { id: quoteRef.id, ...quoteData };
    try {
      await runTransaction(db, async (transaction) => {
        const latestRecords = await Promise.all(
          quoteItems.map((item) =>
            Promise.all([
              transaction.get(doc(db, "products", item.product.id)),
              transaction.get(doc(db, "inventory", item.product.id)),
            ]),
          ),
        );

        latestRecords.forEach(([productSnapshot, inventorySnapshot], index) => {
          const item = quoteItems[index];
          if (!productSnapshot.exists() || !inventorySnapshot.exists()) {
            throw new Error(`${item.product.name} is no longer available.`);
          }
          const latest = productSnapshot.data();
          const latestInventory = inventorySnapshot.data();
          if (
            latest.price !== item.product.price ||
            typeof latestInventory.quantity !== "number" ||
            latestInventory.quantity < item.quantity
          ) {
            throw new Error(
              "Inventory or prices changed. Review the quote and try again.",
            );
          }
        });

        transaction.set(quoteRef, quoteData);
      });

      setSavedQuote(saved);
      setQuoteItems([]);
      setDiscount(0);
      setCustomerName("");
      setCustomerEmail("");
      setQuoteMessage("Quote saved.");
    } catch (error) {
      console.error("Could not save sales quote.", error);
      setQuoteMessage(
        error instanceof Error
          ? error.message
          : "Quote could not be saved. Check your connection and try again.",
      );
    } finally {
      setSavingQuote(false);
    }
  }

  return (
      <main className="workspace-page flex-1 space-y-7 text-[var(--text-primary)]">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            Sales Staff Dashboard
          </h1>
        </div>

        {(productsError || inventoryError) && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {productsError || inventoryError}
          </p>
        )}
        {quoteMessage && (
          <p
            role={quoteMessage === "Quote saved." ? "status" : "alert"}
            className={`text-sm ${
              quoteMessage === "Quote saved."
                ? "text-[var(--success)]"
                : "text-[var(--danger)]"
            }`}
          >
            {quoteMessage}
          </p>
        )}

        <section className="grid gap-4 sm:grid-cols-3">
          <div className={cardClass}>
            <p className="text-sm text-[var(--text-muted)]">Lumber Products</p>
            <p className="mt-2 text-3xl font-bold">{products.length}</p>
          </div>

          <div className={cardClass}>
            <p className="text-sm text-[var(--text-muted)]">Available Units</p>
            <p className="mt-2 text-3xl font-bold">
              {totalUnits.toLocaleString()}
            </p>
          </div>

          <div className={cardClass}>
            <p className="text-sm text-[var(--text-muted)]">Items in Quote</p>
            <p className="mt-2 text-3xl font-bold">
              {quoteItems.reduce((sum, item) => sum + item.quantity, 0)}
            </p>
          </div>
        </section>

        {savedQuote && (
          <section className={cardClass} aria-label="Saved quote">
            <h2 className="text-xl font-bold">Saved Quote</h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">Quote ID: {savedQuote.id}</p>
            <p className="mt-2">Customer: {savedQuote.customerName}</p>
            <p>Email: {savedQuote.customerEmail || "Not provided"}</p>
            <ul className="my-3 space-y-1 text-sm">
              {savedQuote.items.map((item) => (
                <li key={item.sku}>{item.name} ({item.sku}) — {item.quantity} × {money(item.unitPrice)}</li>
              ))}
            </ul>
            <p>Subtotal: {money(savedQuote.subtotal)}</p>
            <p>
              Discount ({savedQuote.discountPercent}%): -
              {money(savedQuote.discountAmount ?? 0)}
            </p>
            {savedQuote.taxableSubtotal !== undefined && (
              <p>Taxable amount: {money(savedQuote.taxableSubtotal)}</p>
            )}
            {savedQuote.tax !== undefined && (
              <p>
                GST ({taxPercentLabel(savedQuote.taxRate)}):{" "}
                {money(savedQuote.tax)}
              </p>
            )}
            <p className="font-semibold">Total: {money(savedQuote.total)}</p>
            {savedQuote.customerEmail && (
              <div className="mt-4">
                <a href={buildQuoteEmailLink(savedQuote)} className={`inline-block ${primaryButton}`}>Open email draft</a>
                <p className="mt-2 text-sm text-[var(--text-muted)]">Review and send the draft in your email app. This app cannot confirm delivery.</p>
              </div>
            )}
          </section>
        )}

        <section className={cardClass}>
          <div className="mb-5">
            <h2 className="text-xl font-bold">Lumber Inventory</h2>
          </div>

          <label
            htmlFor="inventory-search"
            className="mb-2 block text-sm font-semibold"
          >
            Search Inventory
          </label>
          <SearchField
            id="inventory-search"
            value={search}
            onChange={setSearch}
            placeholder="Search by product name or SKU..."
            ariaLabel="Search Inventory"
          />

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="bg-[var(--surface-muted)] text-[var(--text-secondary)]">
                <tr>
                  <th className="p-3">SKU</th>
                  <th className="p-3">Product</th>
                  <th className="p-3">Price</th>
                  <th className="p-3">Available</th>
                  <th className="p-3">Action</th>
                </tr>
              </thead>

              <tbody>
                {filteredProducts.map((product) => (
                  <tr
                    key={product.id}
                    className="border-t border-[var(--border)]"
                  >
                    <td className="p-3 font-medium">{product.sku}</td>
                    <td className="p-3">{product.name}</td>
                    <td className="p-3">{money(product.price)}</td>
                    <td className="p-3">{product.quantity.toLocaleString()}</td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => addToQuote(product)}
                        disabled={product.quantity === 0}
                        className={`${primaryButton} disabled:cursor-not-allowed disabled:opacity-50`}
                      >
                        Add to Quote
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {(loading || inventoryLoading) && (
              <p
                role="status"
                className="py-4 text-sm text-[var(--text-muted)]"
              >
                Loading inventory…
              </p>
            )}
            {filteredProducts.length === 0 && (
              <p className="py-8 text-center text-sm text-[var(--text-muted)]">
                {loading || inventoryLoading
                  ? " "
                  : "No matching products found."}
              </p>
            )}
          </div>
        </section>

        <section className={cardClass}>
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">Customer Quote Builder</h2>
            </div>

            <button
              type="button"
              onClick={() => {
                setQuoteItems([]);
                setDiscount(0);
                setCustomerName("");
                setCustomerEmail("");
                setEmailError("");
              }}
              className="rounded-lg border border-[var(--border-hover)] px-4 py-2 text-sm font-semibold hover:bg-[var(--surface-raised)]"
            >
              Clear Quote
            </button>
          </div>

          <div className="mb-5 max-w-md">
            <label
              htmlFor="customer-name"
              className="mb-2 block text-sm font-semibold"
            >
              Customer Name
            </label>
            <input
              id="customer-name"
              value={customerName}
              required
              onChange={(event) => setCustomerName(event.target.value)}
              placeholder="Enter customer name"
              className={inputClass}
            />
          </div>
          <div className="mb-5 max-w-md">
            <label
              htmlFor="customer-email"
              className="mb-2 block text-sm font-semibold"
            >
              Customer Email <span className="font-normal text-[var(--text-muted)]">(optional)</span>
            </label>
            <input
              ref={emailInput}
              id="customer-email"
              type="email"
              autoComplete="email"
              maxLength={200}
              value={customerEmail}
              onChange={(event) => {
                setCustomerEmail(event.target.value);
                setEmailError("");
              }}
              placeholder="customer@example.com"
              aria-invalid={!!emailError}
              aria-describedby={emailError ? "customer-email-error" : undefined}
              className={inputClass}
            />
            {emailError && (
              <p
                id="customer-email-error"
                role="alert"
                className="mt-2 text-sm text-red-500"
              >
                {emailError}
              </p>
            )}
          </div>

          {quoteItems.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--border-hover)] bg-[var(--surface-muted)] px-4 py-10 text-center text-sm text-[var(--text-muted)]">
              Your quote is empty. Add a product from the inventory table.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead className="bg-[var(--surface-muted)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="p-3">Product</th>
                    <th className="p-3">Unit Price</th>
                    <th className="p-3">Quantity</th>
                    <th className="p-3">Line Total</th>
                    <th className="p-3">
                      {GST_LABEL} {taxPercentLabel()}
                    </th>
                    <th className="p-3">Action</th>
                  </tr>
                </thead>

                <tbody>
                  {quoteItems.map((item, index) => (
                    <tr
                      key={item.product.id}
                      className="border-t border-[var(--border)]"
                    >
                      <td className="p-3">
                        <p className="font-medium">{item.product.name}</p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {item.product.sku}
                        </p>
                      </td>
                      <td className="p-3">{money(item.product.price)}</td>
                      <td className="p-3">
                        <input
                          type="number"
                          min={1}
                          max={item.product.quantity}
                          step={1}
                          value={item.quantity}
                          onChange={(event) =>
                            updateQuantity(
                              item.product.id,
                              Number(event.target.value),
                            )
                          }
                          aria-label={`Quantity for ${item.product.name}`}
                          className="w-20 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-muted)] px-2 py-2 text-[var(--text-primary)]"
                        />
                      </td>
                      <td className="p-3 font-semibold">
                        {money(totals.lines[index]?.net ?? 0)}
                      </td>
                      <td className="p-3 text-[var(--text-secondary)]">
                        {money(totals.lines[index]?.tax ?? 0)}
                      </td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => removeFromQuote(item.product.id)}
                          className="rounded-lg border border-[var(--border-hover)] px-3 py-2 text-sm hover:bg-[var(--surface-raised)]"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-6 flex flex-col gap-5 border-t border-[var(--border)] pt-5 md:flex-row md:items-end md:justify-between">
            <div className="w-full max-w-48">
              <label
                htmlFor="discount"
                className="mb-2 block text-sm font-semibold"
              >
                Discount (%)
              </label>
              <input
                id="discount"
                type="number"
                min={0}
                max={100}
                step={1}
                value={discount}
                onChange={(event) => {
                  setDiscount(
                    Math.min(100, Math.max(0, Number(event.target.value) || 0)),
                  );
                }}
                className={inputClass}
              />
            </div>

            <div className="w-full max-w-sm space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-[var(--text-secondary)]">Subtotal</span>
                <span>{money(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[var(--text-secondary)]">
                  Discount ({safeDiscount}%)
                </span>
                <span>-{money(totals.discountAmount)}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[var(--text-secondary)]">
                  Taxable amount
                </span>
                <span>{money(totals.taxable)}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[var(--text-secondary)]">
                  {GST_LABEL} ({taxPercentLabel(totals.taxRate)})
                </span>
                <span>{money(totals.tax)}</span>
              </div>
              <div className="flex justify-between gap-4 border-t border-[var(--border)] pt-3 text-lg font-bold">
                <span>Quote Total</span>
                <span className="text-[var(--accent)]">{money(totals.total)}</span>
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={saveQuote}
              disabled={
                savingQuote || !quoteItems.length || !customerName.trim()
              }
              className={`${primaryButton} disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {savingQuote ? "Saving quote…" : "Save Quote"}
            </button>
          </div>
        </section>
      </main>
  );
}
