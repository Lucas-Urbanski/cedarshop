"use client";

import { useMemo, useState } from "react";
import type { OrderStatus } from "@/utils/types/types";
import { doc, runTransaction, where } from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import type { CustomerOrderRecord } from "@/utils/types/types";
import { auth, db } from "@/utils/firebase";
import SearchField from "@/components/SearchField";
import QuoteResponseActions from "@/components/customer/QuoteResponseActions";
import { nextQuoteStatus, type QuoteAction } from "@/utils/orderQuoteWorkflow";

// Firestore stores order dates as calendar dates ("2026-11-19"). `new Date()`
// reads a date-only string as UTC midnight, which shows the previous day west
// of UTC, so calendar dates are parsed at local noon instead.
function parseCalendarDate(value: string): Date {
  return new Date(value.includes("T") ? value : `${value}T12:00:00`);
}

function formatCalendarDate(value: string): string {
  if (!value) return "";

  const date = parseCalendarDate(value);

  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-CA");
}

function getStatusStyle(status: OrderStatus) {
  switch (status) {
    case "Delivered":
      return "bg-[var(--success-surface)] text-[var(--success)]";
    case "In Progress":
      return "bg-[var(--info-surface)] text-[var(--info)]";
    case "Ready":
      return "bg-[var(--success-surface)] text-[var(--success)]";
    case "Pending":
      return "bg-[var(--warning-surface)] text-[var(--warning)]";
    case "Cancelled":
      return "bg-[var(--danger-surface)] text-[var(--danger)]";
    default:
      return "bg-[var(--surface-raised)] text-[var(--text-primary)]";
  }
}

function displayOrderId(id: string) {
  return `CS-${id.slice(0, 8).toUpperCase()}`;
}

export default function OrdersPage() {
  const userId = auth.currentUser?.uid ?? "";
  const orderFilters = useMemo(
    () => (userId ? [where("customerUid", "==", userId)] : []),
    [userId],
  );
  const {
    items: orders,
    loading,
    error: loadError,
  } = useFirestoreCollection<CustomerOrderRecord>(
    "orders",
    orderFilters,
    !!userId,
  );
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const [selectedOrder, setSelectedOrder] =
    useState<CustomerOrderRecord | null>(null);
  const [editingOrder, setEditingOrder] = useState<CustomerOrderRecord | null>(
    null,
  );
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const filteredOrders = useMemo(() => {
    const term = search.trim().toLowerCase();

    return orders.filter((order) => {
      const matchesSearch =
        order.id.toLowerCase().includes(term) ||
        order.items.toLowerCase().includes(term);

      return (
        matchesSearch && (statusFilter === "All" || order.status === statusFilter)
      );
    });
  }, [orders, search, statusFilter]);

  async function saveOrder() {
    if (!editingOrder) return;

    if (
      !editingOrder.items.trim() ||
      !Number.isSafeInteger(editingOrder.quantity) ||
      editingOrder.quantity < 1 ||
      editingOrder.quantity > 1000000
    ) {
      setMessage("Enter a product and a valid quantity.");
      return;
    }

    setSaving(true);
    try {
      await runTransaction(db, async (transaction) => {
        const orderRef = doc(db, "orders", editingOrder.id);
        const snapshot = await transaction.get(orderRef);
        if (!snapshot.exists() || snapshot.data().status !== "Pending") {
          throw new Error("Only pending orders can be edited.");
        }
        transaction.update(orderRef, {
          items: editingOrder.items.trim(),
          quantity: editingOrder.quantity,
          unit: editingOrder.unit,
        });
      });

      setEditingOrder(null);
      setMessage(
        `Order ${displayOrderId(editingOrder.id)} updated successfully.`,
      );
    } catch (error) {
      console.error("Could not update order.", error);
      setMessage(
        error instanceof Error
          ? error.message
          : "Order could not be updated. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function cancelOrder(order: CustomerOrderRecord) {
    if (order.status !== "Pending" || order.deliveryId) {
      setMessage(
        order.deliveryId
          ? "This order is already scheduled for delivery. Contact the Cedar Shop team to change it."
          : "Only pending orders can be cancelled directly. Please contact the Cedar Shop team for assistance.",
      );
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to cancel order ${displayOrderId(order.id)}?`,
    );

    if (!confirmed) return;

    setSaving(true);
    try {
      await runTransaction(db, async (transaction) => {
        const orderRef = doc(db, "orders", order.id);
        const snapshot = await transaction.get(orderRef);
        const current = snapshot.data();
        if (!snapshot.exists() || current?.status !== "Pending" || current?.deliveryId) {
          throw new Error(
            "This order can no longer be cancelled. Refresh the page and try again.",
          );
        }
        transaction.update(orderRef, { status: "Cancelled" });
      });
      setSelectedOrder(null);
      setMessage(`Order ${displayOrderId(order.id)} has been cancelled.`);
    } catch (error) {
      console.error("Could not cancel order.", error);
      setMessage(
        error instanceof Error
          ? error.message
          : "Order could not be cancelled. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function respondToQuote(action: QuoteAction, reason = "") {
    if (!selectedOrder || saving) return;
    if (action === "simulate-payment" && !window.confirm("This is a demo: no money will be charged. Release this order for processing?")) return;
    setSaving(true);
    try {
      await runTransaction(db, async (transaction) => {
        const orderRef = doc(db, "orders", selectedOrder.id);
        const snapshot = await transaction.get(orderRef);
        if (!snapshot.exists()) throw new Error("This order no longer exists.");
        const order = snapshot.data();
        if (order.customerUid !== userId) throw new Error("This order does not belong to your account.");
        const status = nextQuoteStatus(order.status, action, reason);
        const now = new Date().toISOString();
        if (action === "reject") {
          const reserved = order.reservedQuantity ?? 0;
          if (reserved > 0) {
            const stockRef = doc(db, "inventory", order.sku);
            const stock = await transaction.get(stockRef);
            if (!stock.exists() || !Number.isSafeInteger(stock.data().reserved) || stock.data().reserved < reserved) {
              throw new Error("The stock reservation could not be released. Please contact Cedar Shop.");
            }
            transaction.update(stockRef, { reserved: stock.data().reserved - reserved, lastQuoteRejectionOrderId: selectedOrder.id });
          }
          transaction.update(orderRef, { status, quoteRespondedAt: now, quoteRejectionReason: reason.trim() });
        } else if (action === "accept") {
          transaction.update(orderRef, { status, quoteRespondedAt: now });
        } else {
          transaction.update(orderRef, { status, paymentMode: "demo", demoPaymentAt: now });
        }
      });
      setSelectedOrder(null);
      setMessage(action === "reject" ? "Quote rejected and request closed." : action === "accept" ? "Quote accepted. Open the order to simulate payment." : "Demo payment recorded; no money was charged. The order is ready for processing.");
    } catch (error) {
      console.error("Could not update quote response.", error);
      setMessage(error instanceof Error ? error.message : "Could not update this quote. Please try again.");
      setSelectedOrder(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--surface-muted)] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-[var(--text-primary)]">My Orders</h1>
          </div>
        </div>

        {message && (
          <div
            role="status"
            className="mb-5 flex items-start justify-between gap-4 rounded-lg border border-green-200 bg-[var(--success-surface)] px-4 py-3 text-sm text-[var(--success)]"
          >
            <p>{message}</p>
            <button
              type="button"
              onClick={() => setMessage("")}
              className="font-semibold"
              aria-label="Dismiss message"
            >
              ✕
            </button>
          </div>
        )}
        {loadError && (
          <p role="alert" className="mb-5 text-sm text-[var(--danger)]">
            {loadError}
          </p>
        )}

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-sm text-[var(--text-muted)]">Total Orders</p>
            <p className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
              {orders.length}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-sm text-[var(--text-muted)]">In Progress</p>
            <p className="mt-2 text-2xl font-bold text-[var(--info)]">
              {orders.filter((order) => order.status === "In Progress").length}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-sm text-[var(--text-muted)]">Delivered</p>
            <p className="mt-2 text-2xl font-bold text-[var(--success)]">
              {orders.filter((order) => order.status === "Delivered").length}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <SearchField
              placeholder="Search by order ID or product..."
              value={search}
              onChange={setSearch}
              ariaLabel="Search orders"
              className="sm:max-w-sm"
            />

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="rounded-lg border border-[var(--border-hover)] bg-[var(--surface)] px-4 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-green-700 focus:ring-2 focus:ring-green-100"
            >
              <option value="All">All statuses</option>
              <option value="Pending">Pending</option>
              <option value="Awaiting Approval">Awaiting Approval</option>
              <option value="Awaiting Demo Payment">Awaiting Demo Payment</option>
              <option value="Quote Rejected">Quote Rejected</option>
              <option value="In Progress">In Progress</option>
              <option value="Ready">Ready for delivery</option>
              <option value="Delivered">Delivered</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Order ID</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Items</th>
                  <th className="px-4 py-3 font-semibold">Quantity</th>
                  <th className="px-4 py-3 font-semibold">Total</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {filteredOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-[var(--surface-muted)]">
                    <td className="whitespace-nowrap px-4 py-4 font-medium text-[var(--success)]">
                      {displayOrderId(order.id)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-[var(--text-secondary)]">
                      {formatCalendarDate(order.date)}
                    </td>
                    <td className="px-4 py-4 text-[var(--text-primary)]">{order.items}</td>
                    <td className="whitespace-nowrap px-4 py-4 text-[var(--text-secondary)]">
                      {order.quantity} {order.unit}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 font-medium text-[var(--text-primary)]">
                      {order.total > 0
                        ? order.total.toLocaleString("en-CA", {
                            style: "currency",
                            currency: "CAD",
                          })
                        : "Awaiting quote"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${getStatusStyle(order.status)}`}
                      >
                        {order.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(order)}
                          className="font-medium text-[var(--info)] hover:underline"
                        >
                          View
                        </button>

                        {order.status === "Pending" && !order.deliveryId && (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditingOrder({ ...order })}
                              className="font-medium text-[var(--success)] hover:underline"
                            >
                              Edit
                            </button>

                            <button
                              type="button"
                              onClick={() => cancelOrder(order)}
                              className="font-medium text-[var(--danger)] hover:underline"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}

                {loading && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-6 text-center text-[var(--text-muted)]"
                    >
                      Loading your orders…
                    </td>
                  </tr>
                )}
                {!loading && filteredOrders.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-10 text-center text-[var(--text-muted)]"
                    >
                      No orders match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <p className="mt-4 text-sm text-[var(--text-muted)]">
            Showing {filteredOrders.length} of {orders.length} orders
          </p>
        </div>

        {/* View order details */}
        {selectedOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="view-order-title"
              className="w-full max-w-lg rounded-xl bg-[var(--surface)] p-6 shadow-xl"
            >
              <div className="mb-5 flex items-center justify-between">
                <h2
                  id="view-order-title"
                  className="text-xl font-bold text-[var(--text-primary)]"
                >
                  Order Details
                </h2>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="text-xl text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  aria-label="Close order details"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-4 text-sm text-[var(--text-secondary)]">
                <p>
                  <strong>Order ID:</strong> {displayOrderId(selectedOrder.id)}
                </p>
                <p>
                  <strong>Date:</strong> {selectedOrder.date}
                </p>
                <p>
                  <strong>Product:</strong> {selectedOrder.items}
                </p>
                <p>
                  <strong>Quantity:</strong> {selectedOrder.quantity}{" "}
                  {selectedOrder.unit}
                </p>
                <p>
                  <strong>Total:</strong>{" "}
                  {selectedOrder.total > 0
                    ? selectedOrder.total.toLocaleString("en-CA", {
                        style: "currency",
                        currency: "CAD",
                      })
                    : "Awaiting quote"}
                </p>
                <p>
                  <strong>Status:</strong> {selectedOrder.status}
                </p>
                {selectedOrder.quoteRejectionReason && <p><strong>Rejection reason:</strong> {selectedOrder.quoteRejectionReason}</p>}
                {selectedOrder.paymentMode === "demo" && <p><strong>Payment:</strong> Demo only — no money charged.</p>}
              </div>

              <QuoteResponseActions status={selectedOrder.status} saving={saving} onAccept={() => respondToQuote("accept")} onReject={(reason) => respondToQuote("reject", reason)} onSimulatePayment={() => respondToQuote("simulate-payment")} />

              <div className="mt-6 flex flex-wrap justify-end gap-3">
                {selectedOrder.status === "Pending" && !selectedOrder.deliveryId && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingOrder({ ...selectedOrder });
                        setSelectedOrder(null);
                      }}
                      className="rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800"
                    >
                      Edit Order
                    </button>
                    <button
                      type="button"
                      onClick={() => cancelOrder(selectedOrder)}
                      className="rounded-lg bg-[var(--danger-strong)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--danger-strong)]"
                    >
                      Cancel Order
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="rounded-lg border border-[var(--border-hover)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Edit order form */}
        {editingOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                saveOrder();
              }}
              className="w-full max-w-lg rounded-xl bg-[var(--surface)] p-6 shadow-xl"
            >
              <div className="mb-5 flex items-center justify-between">
                <h2 className="text-xl font-bold text-[var(--text-primary)]">
                  Edit Order {displayOrderId(editingOrder.id)}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingOrder(null)}
                  className="text-xl text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  aria-label="Close edit form"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="order-product"
                    className="mb-1 block text-sm font-medium text-[var(--text-secondary)]"
                  >
                    Product
                  </label>
                  <input
                    id="order-product"
                    type="text"
                    required
                    value={editingOrder.items}
                    onChange={(event) =>
                      setEditingOrder({
                        ...editingOrder,
                        items: event.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-[var(--border-hover)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="order-quantity"
                    className="mb-1 block text-sm font-medium text-[var(--text-secondary)]"
                  >
                    Quantity ({editingOrder.unit})
                  </label>
                  <input
                    id="order-quantity"
                    type="number"
                    min="1"
                    required
                    value={editingOrder.quantity}
                    onChange={(event) =>
                      setEditingOrder({
                        ...editingOrder,
                        quantity: Number(event.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-[var(--border-hover)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-100"
                  />
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingOrder(null)}
                  disabled={saving}
                  className="rounded-lg border border-[var(--border-hover)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"
                >
                  Discard
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800 disabled:opacity-50"
                >
                  {saving ? "Saving…" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
