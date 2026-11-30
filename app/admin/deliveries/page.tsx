"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  collection,
  doc,
  getDoc,
  runTransaction,
  where,
} from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import type {
  CustomerOrderRecord,
  DeliveryRecord,
  DriverProfileRecord,
} from "@/types/business";
import type { Identified } from "@/types/types";
import { formatDeliveryTime } from "@/utils/deliveryProof";
import { db } from "@/utils/firebase";

const cardClass =
  "rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm";

const inputClass =
  "w-full rounded-lg border border-[var(--border-hover)] bg-[var(--surface-muted)] px-3 py-2.5 text-[var(--text-primary)] outline-none focus:border-[var(--accent)]";

const primaryButton =
  "rounded-lg bg-[var(--accent-strong)] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50";

const secondaryButton =
  "rounded-lg border border-[var(--border-hover)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent)] disabled:opacity-50";

const timeWindows = [
  "8:00 – 10:00 AM",
  "10:00 AM – 12:00 PM",
  "12:00 – 2:00 PM",
  "2:00 – 4:00 PM",
  "4:00 – 6:00 PM",
];

const driverRoleValues = ["Driver", "driver"];

const statusStyles: Record<string, string> = {
  Ready: "border-amber-500/30 bg-amber-500/10 text-amber-500",
  "In Progress": "border-sky-500/30 bg-sky-500/10 text-sky-500",
  Delivered: "border-green-500/30 bg-green-500/10 text-green-500",
};

function displayOrderId(id: string) {
  return `CS-${id.slice(0, 8).toUpperCase()}`;
}

function localToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

interface ScheduleForm {
  driverUid: string;
  deliveryDate: string;
  scheduledTime: string;
  customer: string;
  phone: string;
  address: string;
  city: string;
  instructions: string;
}

export default function AdminDeliveriesPage() {
  const pendingFilters = useMemo(
    () => [where("status", "in", ["Pending", "In Progress"])],
    [],
  );
  const driverFilters = useMemo(
    () => [where("role", "in", driverRoleValues)],
    [],
  );
  const orders = useFirestoreCollection<CustomerOrderRecord>(
    "orders",
    pendingFilters,
  );
  const drivers = useFirestoreCollection<DriverProfileRecord>(
    "users",
    driverFilters,
  );
  const deliveries = useFirestoreCollection<DeliveryRecord>("deliveries");

  const [schedulingOrder, setSchedulingOrder] =
    useState<Identified<CustomerOrderRecord> | null>(null);
  const [form, setForm] = useState<ScheduleForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [proofDelivery, setProofDelivery] =
    useState<Identified<DeliveryRecord> | null>(null);

  const unscheduledOrders = orders.items
    .filter((order) => !order.deliveryId)
    .sort((a, b) => (a.deliveryDate || "").localeCompare(b.deliveryDate || ""));

  const scheduledDeliveries = [...deliveries.items]
    .filter((delivery) => !delivery.isDemo)
    .sort((a, b) =>
      `${b.deliveryDate}${b.scheduledTime}`.localeCompare(
        `${a.deliveryDate}${a.scheduledTime}`,
      ),
    );

  const driverName = (uid: string) => {
    const driver = drivers.items.find((item) => item.id === uid);
    return driver?.fullName?.trim() || driver?.email || "Driver";
  };

  async function openScheduler(order: Identified<CustomerOrderRecord>) {
    setError("");
    setMessage("");
    setSchedulingOrder(order);
    const initial: ScheduleForm = {
      driverUid: drivers.items[0]?.id ?? "",
      deliveryDate:
        order.deliveryDate && order.deliveryDate >= localToday()
          ? order.deliveryDate
          : localToday(),
      scheduledTime: timeWindows[0],
      customer: "",
      phone: "",
      address: order.deliveryAddress ?? "",
      city: "",
      instructions: order.notes ?? "",
    };
    setForm(initial);

    try {
      const profile = await getDoc(doc(db, "users", order.customerUid));
      const data = profile.data();
      if (!data) return;
      const shipping = data.shippingAddress ?? {};
      setForm((current) =>
        current
          ? {
              ...current,
              customer:
                [data.company, data.fullName]
                  .filter((part) => typeof part === "string" && part.trim())
                  .join(" · ") || current.customer,
              phone: typeof data.phone === "string" ? data.phone : "",
              address: current.address || shipping.street || "",
              city: [shipping.city, shipping.province, shipping.postalCode]
                .filter((part) => typeof part === "string" && part.trim())
                .join(", "),
            }
          : current,
      );
    } catch (caughtError) {
      console.error("Could not load the customer profile.", caughtError);
    }
  }

  function closeScheduler() {
    setSchedulingOrder(null);
    setForm(null);
    setError("");
  }

  function updateField(field: keyof ScheduleForm, value: string) {
    setForm((current) => (current ? { ...current, [field]: value } : current));
  }

  async function scheduleDelivery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!schedulingOrder || !form) return;

    if (
      !form.driverUid ||
      !form.deliveryDate ||
      !form.customer.trim() ||
      !form.address.trim()
    ) {
      setError("Choose a driver and date, and enter the customer and address.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const order = schedulingOrder;
      const deliveryRef = doc(collection(db, "deliveries"));
      const now = new Date().toISOString();

      await runTransaction(db, async (transaction) => {
        const orderRef = doc(db, "orders", order.id);
        const snapshot = await transaction.get(orderRef);
        if (!snapshot.exists()) {
          throw new Error("This order no longer exists.");
        }
        const current = snapshot.data();
        if (current.deliveryId) {
          throw new Error("This order already has a scheduled delivery.");
        }
        if (!["Pending", "In Progress"].includes(current.status)) {
          throw new Error(`Orders that are ${current.status} cannot be scheduled.`);
        }

        const items = [
          {
            name: String(current.items ?? ""),
            quantity: Number(current.quantity) || 0,
            unit: String(current.unit ?? "pieces"),
          },
        ];
        const delivery: Omit<DeliveryRecord, "id"> = {
          orderId: displayOrderId(order.id),
          orderDocId: order.id,
          customer: form.customer.trim(),
          phone: form.phone.trim(),
          address: form.address.trim(),
          city: form.city.trim(),
          scheduledTime: form.scheduledTime,
          status: "Ready",
          items,
          customerUid: current.customerUid,
          driverUid: form.driverUid,
          driverName: driverName(form.driverUid),
          deliveryDate: form.deliveryDate,
          itemsSummary: items
            .map((item) => `${item.quantity} ${item.unit} ${item.name}`)
            .join(", "),
          trackingNote: `Scheduled for ${form.deliveryDate}, ${form.scheduledTime}.`,
          ...(form.instructions.trim()
            ? { instructions: form.instructions.trim() }
            : {}),
        };

        transaction.set(deliveryRef, {
          ...delivery,
          createdAt: now,
          updatedAt: now,
        });
        transaction.update(orderRef, {
          status: "In Progress",
          deliveryId: deliveryRef.id,
          updatedAt: now,
        });
      });

      setMessage(
        `Order ${displayOrderId(order.id)} was scheduled for ${form.deliveryDate} with ${driverName(form.driverUid)}.`,
      );
      closeScheduler();
    } catch (caughtError) {
      console.error("Could not schedule delivery.", caughtError);
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "The delivery could not be scheduled.",
      );
    } finally {
      setSaving(false);
    }
  }

  const loadError = orders.error || drivers.error || deliveries.error;

  return (
    <main className="workspace-page flex-1 space-y-7 text-[var(--text-primary)]">
      <header>
        <p className="eyebrow">The Cedar Shop</p>
        <h1 className="text-3xl font-bold tracking-tight">Delivery scheduling</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Assign customer orders to a driver. Drivers&apos; status changes and
          proof photos update the customer&apos;s order automatically.
        </p>
      </header>

      {loadError && (
        <p role="alert" className="text-sm text-red-500">
          {loadError}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-green-600">
          {message}
        </p>
      )}

      <section className={cardClass} aria-labelledby="unscheduled-title">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="unscheduled-title" className="text-xl font-bold">
              Orders awaiting delivery
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Customer orders that do not have a delivery yet.
            </p>
          </div>
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-sm font-semibold text-amber-500">
            {unscheduledOrders.length} to schedule
          </span>
        </div>

        {!drivers.loading && drivers.items.length === 0 && (
          <p className="mb-4 text-sm text-amber-500">
            No driver accounts were found. Assign the Driver role to a user
            before scheduling deliveries.
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-[var(--text-muted)]">
              <tr>
                <th className="py-2 pr-4 font-medium">Order</th>
                <th className="py-2 pr-4 font-medium">Product</th>
                <th className="py-2 pr-4 font-medium">Requested date</th>
                <th className="py-2 pr-4 font-medium">Address</th>
                <th className="py-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {unscheduledOrders.map((order) => (
                <tr key={order.id} className="border-t border-[var(--border)]">
                  <td className="py-3 pr-4 font-semibold">
                    {displayOrderId(order.id)}
                  </td>
                  <td className="py-3 pr-4">
                    {order.quantity} {order.unit} · {order.items}
                  </td>
                  <td className="py-3 pr-4">{order.deliveryDate || "—"}</td>
                  <td className="py-3 pr-4">{order.deliveryAddress || "—"}</td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      className={primaryButton}
                      onClick={() => openScheduler(order)}
                      disabled={drivers.items.length === 0}
                    >
                      Schedule
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {orders.loading && (
            <p role="status" className="py-4 text-sm text-[var(--text-muted)]">
              Loading orders…
            </p>
          )}
          {!orders.loading && unscheduledOrders.length === 0 && (
            <p className="py-4 text-sm text-[var(--text-muted)]">
              Every open order has a delivery.
            </p>
          )}
        </div>
      </section>

      <section className={cardClass} aria-labelledby="scheduled-title">
        <h2 id="scheduled-title" className="text-xl font-bold">
          Scheduled deliveries
        </h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Live status from drivers. Demonstration route records are hidden.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-[var(--text-muted)]">
              <tr>
                <th className="py-2 pr-4 font-medium">Date</th>
                <th className="py-2 pr-4 font-medium">Order</th>
                <th className="py-2 pr-4 font-medium">Customer</th>
                <th className="py-2 pr-4 font-medium">Driver</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 font-medium">Proof</th>
              </tr>
            </thead>
            <tbody>
              {scheduledDeliveries.map((delivery) => (
                <tr
                  key={delivery.id}
                  className="border-t border-[var(--border)]"
                >
                  <td className="py-3 pr-4">
                    {delivery.deliveryDate}
                    <span className="block text-xs text-[var(--text-muted)]">
                      {delivery.scheduledTime}
                    </span>
                  </td>
                  <td className="py-3 pr-4 font-semibold">{delivery.orderId}</td>
                  <td className="py-3 pr-4">{delivery.customer}</td>
                  <td className="py-3 pr-4">{delivery.driverName}</td>
                  <td className="py-3 pr-4">
                    <span
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${statusStyles[delivery.status] ?? ""}`}
                    >
                      {delivery.status}
                    </span>
                  </td>
                  <td className="py-3">
                    {delivery.status === "Delivered" ? (
                      <button
                        type="button"
                        className={secondaryButton}
                        onClick={() => setProofDelivery(delivery)}
                      >
                        View proof
                      </button>
                    ) : (
                      <span className="text-[var(--text-muted)]">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!deliveries.loading && scheduledDeliveries.length === 0 && (
            <p className="py-4 text-sm text-[var(--text-muted)]">
              No deliveries have been scheduled yet.
            </p>
          )}
        </div>
      </section>

      {schedulingOrder && form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="schedule-title"
            onSubmit={scheduleDelivery}
            className={`${cardClass} max-h-[calc(100dvh-2rem)] w-full max-w-xl space-y-4 overflow-y-auto`}
          >
            <div>
              <h2 id="schedule-title" className="text-xl font-bold">
                Schedule {displayOrderId(schedulingOrder.id)}
              </h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {schedulingOrder.quantity} {schedulingOrder.unit} ·{" "}
                {schedulingOrder.items}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                Driver
                <select
                  className={inputClass}
                  value={form.driverUid}
                  onChange={(event) => updateField("driverUid", event.target.value)}
                  required
                >
                  {drivers.items.map((driver) => (
                    <option key={driver.id} value={driver.id}>
                      {driver.fullName?.trim() || driver.email || driver.id}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                Delivery date
                <input
                  type="date"
                  className={inputClass}
                  value={form.deliveryDate}
                  min={localToday()}
                  onChange={(event) =>
                    updateField("deliveryDate", event.target.value)
                  }
                  required
                />
              </label>
              <label className="grid gap-1 text-sm">
                Time window
                <select
                  className={inputClass}
                  value={form.scheduledTime}
                  onChange={(event) =>
                    updateField("scheduledTime", event.target.value)
                  }
                >
                  {timeWindows.map((window) => (
                    <option key={window}>{window}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                Customer phone
                <input
                  type="tel"
                  className={inputClass}
                  value={form.phone}
                  onChange={(event) => updateField("phone", event.target.value)}
                />
              </label>
              <label className="grid gap-1 text-sm sm:col-span-2">
                Customer / company
                <input
                  className={inputClass}
                  value={form.customer}
                  onChange={(event) => updateField("customer", event.target.value)}
                  required
                />
              </label>
              <label className="grid gap-1 text-sm">
                Street address
                <input
                  className={inputClass}
                  value={form.address}
                  onChange={(event) => updateField("address", event.target.value)}
                  required
                />
              </label>
              <label className="grid gap-1 text-sm">
                City, province, postal code
                <input
                  className={inputClass}
                  value={form.city}
                  onChange={(event) => updateField("city", event.target.value)}
                />
              </label>
              <label className="grid gap-1 text-sm sm:col-span-2">
                Instructions for the driver
                <textarea
                  className={inputClass}
                  rows={3}
                  value={form.instructions}
                  onChange={(event) =>
                    updateField("instructions", event.target.value)
                  }
                />
              </label>
            </div>

            {error && (
              <p role="alert" className="text-sm text-red-500">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-3">
              <button
                type="button"
                className={secondaryButton}
                onClick={closeScheduler}
                disabled={saving}
              >
                Cancel
              </button>
              <button type="submit" className={primaryButton} disabled={saving}>
                {saving ? "Scheduling…" : "Schedule delivery"}
              </button>
            </div>
          </form>
        </div>
      )}

      {proofDelivery && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setProofDelivery(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="proof-title"
            className={`${cardClass} max-h-[calc(100dvh-2rem)] w-full max-w-lg space-y-4 overflow-y-auto`}
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="proof-title" className="text-xl font-bold">
              Proof of delivery · {proofDelivery.orderId}
            </h2>
            {proofDelivery.proofPhoto ? (
              // eslint-disable-next-line @next/next/no-img-element -- stored data URL
              <img
                src={proofDelivery.proofPhoto}
                alt={`Delivery proof for order ${proofDelivery.orderId}`}
                className="max-h-96 w-full rounded-lg bg-[var(--surface-muted)] object-contain"
              />
            ) : (
              <p className="text-sm text-[var(--text-muted)]">No photo recorded.</p>
            )}
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-[var(--text-muted)]">Received by</dt>
                <dd>{proofDelivery.proofReceivedBy || "Not recorded"}</dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">Delivered at</dt>
                <dd>{formatDeliveryTime(proofDelivery.deliveredAt) || "Not recorded"}</dd>
              </div>
              {proofDelivery.proofNote && (
                <div className="col-span-2">
                  <dt className="text-[var(--text-muted)]">Driver note</dt>
                  <dd>{proofDelivery.proofNote}</dd>
                </div>
              )}
            </dl>
            <div className="flex justify-end">
              <button
                type="button"
                className={secondaryButton}
                onClick={() => setProofDelivery(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
