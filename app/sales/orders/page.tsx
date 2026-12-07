"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  addDoc,
  collection,
  doc,
  runTransaction,
  where,
} from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import type {
  CustomerOrderRecord,
  ProductRecord,
  SalesCustomerProfile,
} from "@/utils/types/types";
import { auth, db } from "@/utils/firebase";

const GST_RATE = 0.05;

function money(amount: number) {
  return amount.toLocaleString("en-CA", {
    style: "currency",
    currency: "CAD",
  });
}

function roundedMoney(amount: number) {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

function displayOrderId(id: string) {
  return `CS-${id.slice(0, 8).toUpperCase()}`;
}

export default function SalesOrdersPage() {
  const pendingFilters = useMemo(
    () => [where("status", "==", "Pending")],
    [],
  );
  const orders = useFirestoreCollection<CustomerOrderRecord>(
    "orders",
    pendingFilters,
  );
  const rejectedFilters = useMemo(() => [where("status", "==", "Quote Rejected")], []);
  const rejectedOrders = useFirestoreCollection<CustomerOrderRecord>("orders", rejectedFilters);
  const customers = useFirestoreCollection<SalesCustomerProfile>("users");
  const products = useFirestoreCollection<ProductRecord>("products");
  const [selectedOrder, setSelectedOrder] =
    useState<CustomerOrderRecord & { id: string } | null>(null);
  const [subtotalInput, setSubtotalInput] = useState("");
  const [discountInput, setDiscountInput] = useState("0");
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createMessage, setCreateMessage] = useState("");
  const [createError, setCreateError] = useState("");
  const [orderSku, setOrderSku] = useState("");
  const [orderItems, setOrderItems] = useState("");
  const customerOptions = useMemo(
    () =>
      customers.items.filter(
        (customer) => (customer.role ?? "customer").toLowerCase() === "customer",
      ),
    [customers.items],
  );
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [emailDraft, setEmailDraft] = useState("");
  const customerById = useMemo(
    () => new Map(customers.items.map((customer) => [customer.id, customer])),
    [customers.items],
  );
  const subtotal = Number(subtotalInput);
  const discount = Number(discountInput || 0);
  const net = Number.isFinite(subtotal)
    ? roundedMoney(Math.max(0, subtotal - (Number.isFinite(discount) ? discount : 0)))
    : 0;
  const tax = roundedMoney(net * GST_RATE);
  const total = roundedMoney(net + tax);
  const loadError = orders.error || customers.error;

  function openPricing(order: CustomerOrderRecord & { id: string }) {
    // Default the subtotal to catalogue price x quantity so staff only change
    // it when the order was quoted differently.
    const product = products.items.find((item) => item.id === order.sku);
    const suggested =
      product && Number.isFinite(product.price)
        ? roundedMoney(product.price * order.quantity)
        : null;

    setSelectedOrder(order);
    setSubtotalInput(suggested !== null ? suggested.toFixed(2) : "");
    setDiscountInput("0");
    setError("");
    setMessage("");
    setEmailDraft("");
  }

  async function priceOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const user = auth.currentUser;

    if (!selectedOrder || !user) {
      setError("Sign in again before pricing this order.");
      return;
    }

    if (
      subtotalInput.trim() === "" ||
      !Number.isFinite(subtotal) ||
      subtotal <= 0 ||
      subtotal > 100_000_000
    ) {
      setError("Enter a positive subtotal no greater than $100,000,000.");
      return;
    }

    if (!Number.isFinite(discount) || discount < 0 || discount > subtotal) {
      setError("Enter a discount between $0 and the subtotal.");
      return;
    }

    const safeSubtotal = roundedMoney(subtotal);
    const safeDiscount = roundedMoney(discount);
    const safeNet = roundedMoney(safeSubtotal - safeDiscount);
    const safeTax = roundedMoney(safeNet * GST_RATE);
    const safeTotal = roundedMoney(safeNet + safeTax);
    const now = new Date().toISOString();
    const customerEmail = customerById.get(selectedOrder.customerUid)?.email;

    setSaving(true);
    setError("");
    setMessage("");
    try {
      await runTransaction(db, async (transaction) => {
        const orderRef = doc(db, "orders", selectedOrder.id);
        const snapshot = await transaction.get(orderRef);
        if (!snapshot.exists()) {
          throw new Error("This order no longer exists.");
        }
        if (snapshot.data().status !== "Pending") {
          throw new Error("This order is no longer awaiting pricing.");
        }

        // Pricing promises stock to the customer, so reserve it here; the
        // driver's delivery then draws the pieces down.
        const { sku, quantity, unit } = snapshot.data();
        let reservedQuantity = 0;
        if (
          typeof sku === "string" &&
          sku &&
          unit === "pieces" &&
          Number.isSafeInteger(quantity) &&
          quantity > 0
        ) {
          const stockRef = doc(db, "inventory", sku);
          const stockSnapshot = await transaction.get(stockRef);

          if (stockSnapshot.exists()) {
            const stock = stockSnapshot.data();
            const onHand = Number(stock.quantity ?? 0);
            const reserved = Number(stock.reserved ?? 0);
            const available = onHand - reserved;

            if (available < quantity) {
              throw new Error(
                `Only ${available} unreserved ${available === 1 ? "piece" : "pieces"} of ${stock.name ?? sku} on hand.`,
              );
            }

            transaction.update(stockRef, { reserved: reserved + quantity });
            reservedQuantity = quantity;
          }
        }

        transaction.update(orderRef, {
          subtotal: safeSubtotal,
          discount: safeDiscount,
          tax: safeTax,
          taxRate: GST_RATE,
          total: safeTotal,
          status: "Awaiting Approval",
          reservedQuantity,
          pricedAt: now,
          pricedBy: user.uid,
        });
      });

      if (customerEmail) {
        const body = [
          `Hello ${customerById.get(selectedOrder.customerUid)?.fullName || "there"},`,
          "",
          `Your Cedar Shop order request ${displayOrderId(selectedOrder.id)} has been priced:`,
          `${selectedOrder.quantity} ${selectedOrder.unit} · ${selectedOrder.items}`,
          "",
          `Subtotal: ${money(safeSubtotal)}`,
          ...(safeDiscount > 0 ? [`Discount: -${money(safeDiscount)}`] : []),
          `GST (5%): ${money(safeTax)}`,
          `Total: ${money(safeTotal)}`,
          "",
          "Please sign in to review and accept or reject your quote.",
        ].join("\n");
        setEmailDraft(
          `mailto:${encodeURIComponent(customerEmail)}?subject=${encodeURIComponent(`Cedar Shop order ${displayOrderId(selectedOrder.id)}`)}&body=${encodeURIComponent(body)}`,
        );
      }

      setMessage(`Order ${displayOrderId(selectedOrder.id)} was priced and is awaiting customer approval.`);
      setSelectedOrder(null);
    } catch (caughtError: unknown) {
      console.error("Could not price customer order.", caughtError);
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "The order could not be priced.",
      );
    } finally {
      setSaving(false);
    }
  }

  // Staff take bulk and jobsite orders by phone, so they create the record on
  // the customer's behalf; it lands in the same pending queue as a web order.
  async function createOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const customerUid = String(values.get("customerUid") ?? "").trim();
    const sku = String(values.get("sku") ?? "").trim();
    const items = String(values.get("items") ?? "").trim();
    const quantity = Number(values.get("quantity"));
    const unit = String(values.get("unit") ?? "pieces").trim();
    const deliveryAddress = String(values.get("deliveryAddress") ?? "").trim();
    const deliveryDate = String(values.get("deliveryDate") ?? "").trim();

    setCreateError("");
    setCreateMessage("");

    if (!customerUid) {
      setCreateError("Choose the customer this order belongs to.");
      return;
    }
    if (!items) {
      setCreateError("Describe the lumber being ordered.");
      return;
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1_000_000) {
      setCreateError("Enter a whole quantity between 1 and 1,000,000.");
      return;
    }
    if (!deliveryAddress) {
      setCreateError("Enter the delivery address.");
      return;
    }

    setCreating(true);
    try {
      const today = new Date();
      const date = new Date(today.getTime() - today.getTimezoneOffset() * 60_000)
        .toISOString()
        .slice(0, 10);

      await addDoc(collection(db, "orders"), {
        customerUid,
        date,
        productType: items,
        dimensions: "",
        items,
        quantity,
        unit,
        deliveryDate,
        deliveryAddress,
        notes: "Created by sales staff",
        requestType: "Order",
        total: 0,
        status: "Pending",
        createdAt: new Date().toISOString(),
        ...(sku ? { sku } : {}),
      });

      setCreateMessage(
        `Order created for ${customerById.get(customerUid)?.fullName || "the customer"}.`,
      );
      form.reset();
      setOrderSku("");
      setOrderItems("");
    } catch (error) {
      console.error("Could not create the order.", error);
      setCreateError(
        error instanceof Error
          ? error.message
          : "The order could not be created.",
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <main className="workspace-page flex-1 space-y-7 text-[var(--text-primary)]">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">
          Create Orders
        </h1>
      </header>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Create an order for a customer</h2>
        <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={createOrder}>
          <label className="text-sm font-medium sm:col-span-2">
            Customer
            <select
              name="customerUid"
              required
              defaultValue=""
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[var(--text-primary)]"
            >
              <option value="">Select a customer...</option>
              {customerOptions.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.fullName || customer.email || customer.id}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Catalogue product
            <select
              name="sku"
              value={orderSku}
              onChange={(event) => {
                const sku = event.target.value;
                setOrderSku(sku);
                const product = products.items.find((item) => item.id === sku);
                if (product) setOrderItems(product.name);
              }}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[var(--text-primary)]"
            >
              <option value="">Not from the catalogue</option>
              {products.items.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Items
            <input
              name="items"
              required
              maxLength={1000}
              placeholder="Cedar 2x4 — 8 ft"
              value={orderItems}
              onChange={(event) => setOrderItems(event.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[var(--text-primary)]"
            />
          </label>
          <label className="text-sm font-medium">
            Quantity
            <input
              name="quantity"
              type="number"
              min={1}
              max={1000000}
              step={1}
              required
              defaultValue={1}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[var(--text-primary)]"
            />
          </label>
          <label className="text-sm font-medium">
            Unit
            <select
              name="unit"
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[var(--text-primary)]"
            >
              <option value="pieces">pieces</option>
              <option value="board feet">board feet</option>
              <option value="linear feet">linear feet</option>
            </select>
          </label>
          <label className="text-sm font-medium">
            Delivery date
            <input
              name="deliveryDate"
              type="date"
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[var(--text-primary)]"
            />
          </label>
          <label className="text-sm font-medium sm:col-span-2">
            Delivery address
            <input
              name="deliveryAddress"
              required
              maxLength={300}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[var(--text-primary)]"
            />
          </label>
          <div className="flex items-center gap-3 sm:col-span-2">
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-[var(--accent-strong)] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {creating ? "Creating..." : "Create order"}
            </button>
            {createMessage && <p role="status" className="text-sm">{createMessage}</p>}
            {createError && (
              <p role="alert" className="text-sm text-[var(--danger)]">{createError}</p>
            )}
          </div>
        </form>
      </section>

      {loadError && <p role="alert">{loadError}</p>}
      {message && <p role="status">{message}</p>}
      {emailDraft && (
        <a
          className="inline-flex rounded-lg bg-[var(--accent-strong)] px-4 py-2 text-sm font-semibold text-white"
          href={emailDraft}
        >
          Open customer email draft
        </a>
      )}

      <section className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="text-[var(--text-muted)]">
            <tr>
              <th className="py-2 pr-4 font-medium">Order</th>
              <th className="py-2 pr-4 font-medium">Request</th>
              <th className="py-2 pr-4 font-medium">Customer</th>
              <th className="py-2 pr-4 font-medium">Items</th>
              <th className="py-2 pr-4 font-medium">Requested date</th>
              <th className="py-2 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {orders.items.map((order) => {
              const customer = customerById.get(order.customerUid);
              return (
                <tr key={order.id} className="border-t border-[var(--border)]">
                  <td className="py-3 pr-4 font-semibold">
                    {displayOrderId(order.id)}
                  </td>
                  <td className="py-3 pr-4">{order.requestType || "Order"}</td>
                  <td className="py-3 pr-4">
                    {customer?.fullName || customer?.email || "Customer"}
                  </td>
                  <td className="py-3 pr-4">
                    {order.quantity} {order.unit} · {order.items}
                  </td>
                  <td className="py-3 pr-4">
                    {order.deliveryDate || "Not specified"}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      className="rounded-lg bg-[var(--accent-strong)] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110"
                      onClick={() => openPricing(order)}
                    >
                      Price quote
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {(orders.loading || customers.loading) && (
          <p role="status" className="py-4 text-sm text-[var(--text-muted)]">
            Loading pending orders…
          </p>
        )}
        {!orders.loading && !orders.error && orders.items.length === 0 && (
          <p className="py-4 text-sm text-[var(--text-muted)]">
            No customer orders are awaiting pricing.
          </p>
        )}
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h2 className="font-semibold">Rejected quotes</h2>
        {rejectedOrders.error && <p role="alert">{rejectedOrders.error}</p>}
        {!rejectedOrders.loading && rejectedOrders.items.length === 0 && <p className="mt-2 text-sm">No rejected quotes.</p>}
        {rejectedOrders.items.map((order) => <p key={order.id} className="mt-3 text-sm"><strong>{displayOrderId(order.id)}</strong> — {order.items}: {order.quoteRejectionReason || "No reason provided"}</p>)}
      </section>

      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="price-order-title"
            onSubmit={priceOrder}
            className="w-full max-w-lg space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 text-[var(--text-primary)] shadow-xl"
          >
            <div>
              <h2 id="price-order-title" className="text-xl font-bold">
                Price {displayOrderId(selectedOrder.id)}
              </h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {selectedOrder.quantity} {selectedOrder.unit} · {selectedOrder.items}
              </p>
            </div>
            <label className="grid gap-1 text-sm">
              Subtotal before GST (CAD)
              <input
                type="number"
                min="0.01"
                max="100000000"
                step="0.01"
                required
                value={subtotalInput}
                onChange={(event) => setSubtotalInput(event.target.value)}
                className="w-full rounded-lg border border-[var(--border-hover)] bg-[var(--surface-muted)] px-3 py-2.5"
              />
            </label>
            <label className="grid gap-1 text-sm">
              Discount (CAD)
              <input
                type="number"
                min="0"
                max={Number.isFinite(subtotal) ? subtotal : 100000000}
                step="0.01"
                value={discountInput}
                onChange={(event) => setDiscountInput(event.target.value)}
                className="w-full rounded-lg border border-[var(--border-hover)] bg-[var(--surface-muted)] px-3 py-2.5"
              />
            </label>
            <dl className="space-y-2 border-t border-[var(--border)] pt-3 text-sm">
              <div className="flex justify-between">
                <dt>Subtotal</dt>
                <dd>{money(Number.isFinite(subtotal) ? subtotal : 0)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Discount</dt>
                <dd>-{money(Number.isFinite(discount) ? discount : 0)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>GST (5%)</dt>
                <dd>{money(tax)}</dd>
              </div>
              <div className="flex justify-between font-bold">
                <dt>Total</dt>
                <dd>{money(total)}</dd>
              </div>
            </dl>
            {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => setSelectedOrder(null)}
                className="rounded-lg border border-[var(--border-hover)] px-4 py-2 text-sm font-semibold disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[var(--accent-strong)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {saving ? "Saving…" : "Price quote"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
