"use client";

import { useMemo, useState } from "react";
import { doc, runTransaction, where, type DocumentData } from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import type { CustomerOrderRecord } from "@/utils/types/types";
import { auth, db } from "@/utils/firebase";

const GST_RATE = 0.05;

interface CustomerProfile extends DocumentData {
  email?: string;
  fullName?: string;
}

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
  const customers = useFirestoreCollection<CustomerProfile>("users");
  const [selectedOrder, setSelectedOrder] =
    useState<CustomerOrderRecord & { id: string } | null>(null);
  const [subtotalInput, setSubtotalInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [emailDraft, setEmailDraft] = useState("");
  const customerById = useMemo(
    () => new Map(customers.items.map((customer) => [customer.id, customer])),
    [customers.items],
  );
  const subtotal = Number(subtotalInput);
  const tax = Number.isFinite(subtotal) ? roundedMoney(subtotal * GST_RATE) : 0;
  const total = Number.isFinite(subtotal) ? roundedMoney(subtotal + tax) : 0;
  const loadError = orders.error || customers.error;

  function openPricing(order: CustomerOrderRecord & { id: string }) {
    setSelectedOrder(order);
    setSubtotalInput("");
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

    const safeSubtotal = roundedMoney(subtotal);
    const safeTax = roundedMoney(safeSubtotal * GST_RATE);
    const safeTotal = roundedMoney(safeSubtotal + safeTax);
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

        transaction.update(orderRef, {
          subtotal: safeSubtotal,
          tax: safeTax,
          taxRate: GST_RATE,
          total: safeTotal,
          status: "In Progress",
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
          `GST (5%): ${money(safeTax)}`,
          `Total: ${money(safeTotal)}`,
          "",
          "Please sign in to review your order. Contact Cedar Shop to arrange payment.",
        ].join("\n");
        setEmailDraft(
          `mailto:${encodeURIComponent(customerEmail)}?subject=${encodeURIComponent(`Cedar Shop order ${displayOrderId(selectedOrder.id)}`)}&body=${encodeURIComponent(body)}`,
        );
      }

      setMessage(`Order ${displayOrderId(selectedOrder.id)} was priced and staged.`);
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

  return (
    <main className="workspace-page flex-1 space-y-7 text-[var(--text-primary)]">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">
          Pending orders & quotes
        </h1>
      </header>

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
                      Price & stage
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
            <dl className="space-y-2 border-t border-[var(--border)] pt-3 text-sm">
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
                {saving ? "Saving…" : "Price & stage"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
