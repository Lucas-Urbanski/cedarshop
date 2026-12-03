"use client";

import { useMemo, useState } from "react";
import type { Delivery, DeliveryStatus } from "@/utils/types/types";
import { where } from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import type { DeliveryRecord } from "@/utils/types/types";
import { formatDeliveryTime } from "@/utils/deliveryProof";
import { auth } from "@/utils/firebase";
import dynamic from "next/dynamic";

// MapLibre is large, so it is fetched only when a customer opens an in-transit
// delivery rather than shipping with the deliveries route.
const CustomerDeliveryMap = dynamic(
  () => import("@/components/customer/CustomerDeliveryMap"),
  {
    ssr: false,
    loading: () => (
      <div className="grid h-[450px] w-full place-items-center rounded-xl border border-[var(--border)] text-sm text-[var(--text-muted)]">
        Loading live map…
      </div>
    ),
  },
);

const deliverySteps: { status: DeliveryStatus; label: string }[] = [
  { status: "Scheduled", label: "Scheduled" },
  { status: "In Transit", label: "On the way" },
  { status: "Delivered", label: "Delivered" },
];

function DeliveryProgress({ delivery }: { delivery: Delivery }) {
  const currentIndex = deliverySteps.findIndex(
    (step) => step.status === delivery.status,
  );
  const timestamps: Partial<Record<DeliveryStatus, string>> = {
    "In Transit": formatDeliveryTime(delivery.startedAt),
    Delivered: formatDeliveryTime(delivery.deliveredAt),
  };

  return (
    <ol className="mt-5 grid grid-cols-3 gap-2" aria-label="Delivery progress">
      {deliverySteps.map((step, index) => {
        const reached = currentIndex >= index;
        return (
          <li
            key={step.status}
            aria-current={index === currentIndex ? "step" : undefined}
            className="text-center"
          >
            <span
              className={`mx-auto block h-1.5 rounded-full ${reached ? "bg-green-700" : "bg-[var(--border)]"}`}
            />
            <span
              className={`mt-2 block text-xs font-semibold ${reached ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"}`}
            >
              {step.label}
            </span>
            {timestamps[step.status] && (
              <span className="block text-[11px] text-[var(--text-muted)]">
                {timestamps[step.status]}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function getStatusStyle(status: DeliveryStatus) {
  switch (status) {
    case "Scheduled":
      return "bg-purple-100 text-purple-800";
    case "In Transit":
      return "bg-[var(--info-surface)] text-[var(--info)]";
    case "Delivered":
      return "bg-[var(--success-surface)] text-[var(--success)]";
    case "Delayed":
      return "bg-[var(--danger-surface)] text-[var(--danger)]";
    default:
      return "bg-[var(--surface-raised)] text-[var(--text-primary)]";
  }
}

export default function DeliveriesPage() {
  const userId = auth.currentUser?.uid ?? "";
  const filters = useMemo(
    () => (userId ? [where("customerUid", "==", userId)] : []),
    [userId],
  );
  const {
    items: deliveryRecords,
    loading,
    error,
  } = useFirestoreCollection<DeliveryRecord>("deliveries", filters, !!userId);
  const deliveries: Delivery[] = useMemo(
    () =>
      deliveryRecords.map((record) => ({
        id: record.id,
        orderId: record.orderId,
        date: record.deliveryDate,
        address: `${record.address}, ${record.city}`,
        items: record.itemsSummary,
        status:
          record.status === "Ready"
            ? "Scheduled"
            : record.status === "In Progress"
              ? "In Transit"
              : record.status,
        driver: record.driverName,
        trackingNote: record.trackingNote,
        scheduledTime: record.scheduledTime,
        startedAt: record.startedAt,
        deliveredAt: record.deliveredAt,
        proofPhoto: record.proofPhoto,
        proofReceivedBy: record.proofReceivedBy,
        proofNote: record.proofNote,
      })),
    [deliveryRecords],
  );
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<DeliveryStatus | "All">(
    "All",
  );
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(
    null,
  );
  // Look the selection up from live data so the open dialog updates in real
  // time when the driver changes the status or uploads proof.
  const selectedDelivery =
    deliveries.find((delivery) => delivery.id === selectedDeliveryId) ?? null;
  const setSelectedDelivery = (delivery: Delivery | null) =>
    setSelectedDeliveryId(delivery?.id ?? null);

  const { filteredDeliveries, activeCount, deliveredCount, delayedCount } =
    useMemo(() => {
      const searchTerm = search.trim().toLowerCase();
      let active = 0;
      let delivered = 0;
      let delayed = 0;

      for (const delivery of deliveries) {
        if (delivery.status === "Delivered") delivered += 1;
        else if (delivery.status === "Delayed") delayed += 1;
        else if (
          delivery.status === "Scheduled" ||
          delivery.status === "In Transit"
        )
          active += 1;
      }

      return {
        filteredDeliveries: deliveries.filter((delivery) => {
          const matchesSearch =
            delivery.id.toLowerCase().includes(searchTerm) ||
            delivery.orderId.toLowerCase().includes(searchTerm) ||
            delivery.items.toLowerCase().includes(searchTerm);

          return (
            matchesSearch &&
            (statusFilter === "All" || delivery.status === statusFilter)
          );
        }),
        activeCount: active,
        deliveredCount: delivered,
        delayedCount: delayed,
      };
    }, [deliveries, search, statusFilter]);

  return (
    <div className="min-h-screen bg-[var(--surface-muted)] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-[var(--text-primary)]">My Deliveries</h1>
        </div>

        {error && (
          <p role="alert" className="mb-5 text-sm text-[var(--danger)]">
            {error}
          </p>
        )}

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-sm text-[var(--text-muted)]">Active Deliveries</p>
            <p className="mt-2 text-2xl font-bold text-[var(--info)]">
              {activeCount}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-sm text-[var(--text-muted)]">Delivered</p>
            <p className="mt-2 text-2xl font-bold text-[var(--success)]">
              {deliveredCount}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-sm text-[var(--text-muted)]">Delayed</p>
            <p className="mt-2 text-2xl font-bold text-[var(--danger)]">
              {delayedCount}
            </p>
          </div>
        </div>

        <div className="mb-6 flex flex-col gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:flex-row sm:items-center sm:justify-between">
          <input
            type="text"
            placeholder="Search delivery, order ID, or product..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-full rounded-lg border border-[var(--border-hover)] bg-[var(--surface)] px-4 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-green-700 focus:ring-2 focus:ring-green-100 sm:max-w-md"
          />

          <select
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as DeliveryStatus | "All")
            }
            className="rounded-lg border border-[var(--border-hover)] bg-[var(--surface)] px-4 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-green-700 focus:ring-2 focus:ring-green-100"
          >
            <option value="All">All statuses</option>
            <option value="Scheduled">Scheduled</option>
            <option value="In Transit">In Transit</option>
            <option value="Delivered">Delivered</option>
            <option value="Delayed">Delayed</option>
          </select>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {filteredDeliveries.map((delivery) => (
            <article
              key={delivery.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">
                    {delivery.id}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">
                    Order {delivery.orderId}
                  </p>
                </div>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${getStatusStyle(delivery.status)}`}
                >
                  {delivery.status}
                </span>
              </div>

              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-[var(--text-muted)]">Product</p>
                  <p className="font-medium text-[var(--text-primary)]">{delivery.items}</p>
                </div>

                <div>
                  <p className="text-[var(--text-muted)]">Delivery date</p>
                  <p className="font-medium text-[var(--text-primary)]">
                    {delivery.date}
                    {delivery.scheduledTime && ` · ${delivery.scheduledTime}`}
                  </p>
                </div>

                <div>
                  <p className="text-[var(--text-muted)]">Delivery address</p>
                  <p className="font-medium text-[var(--text-primary)]">
                    {delivery.address}
                  </p>
                </div>
              </div>

              <DeliveryProgress delivery={delivery} />

              <div className="mt-5 border-t border-[var(--border)] pt-4">
                <button
                  type="button"
                  onClick={() => setSelectedDelivery(delivery)}
                  className="rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-green-800 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2"
                >
                  {delivery.status === "Delivered"
                    ? "View Proof of Delivery"
                    : "Track Delivery"}
                </button>
              </div>
            </article>
          ))}

          {loading && (
            <div
              role="status"
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center text-[var(--text-muted)] lg:col-span-2"
            >
              Loading deliveries…
            </div>
          )}
          {!loading && filteredDeliveries.length === 0 && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center text-[var(--text-muted)] lg:col-span-2">
              No deliveries are available for this account.
            </div>
          )}
        </div>

        <p className="mt-5 text-sm text-[var(--text-muted)]">
          Showing {filteredDeliveries.length} of {deliveries.length} deliveries
        </p>

        {selectedDelivery && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delivery-details-title"
              className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-xl bg-[var(--surface)] p-6 shadow-xl text-[var(--text-secondary)]"
            >
              <div className="mb-5 flex items-center justify-between gap-3">
                <h2
                  id="delivery-details-title"
                  className="text-xl font-bold text-[var(--text-primary)]"
                >
                  Delivery Details
                </h2>

                <button
                  type="button"
                  onClick={() => setSelectedDelivery(null)}
                  aria-label="Close delivery details"
                  className="text-xl text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-4 text-sm">
                <p>
                  <strong>Delivery ID:</strong> {selectedDelivery.id}
                </p>
                <p>
                  <strong>Order ID:</strong> {selectedDelivery.orderId}
                </p>
                <p>
                  <strong>Status:</strong>{" "}
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${getStatusStyle(selectedDelivery.status)}`}
                  >
                    {selectedDelivery.status}
                  </span>
                </p>
                <p>
                  <strong>Scheduled date:</strong> {selectedDelivery.date}
                  {selectedDelivery.scheduledTime &&
                    ` · ${selectedDelivery.scheduledTime}`}
                </p>
                <p>
                  <strong>Product:</strong> {selectedDelivery.items}
                </p>
                <p>
                  <strong>Driver:</strong> {selectedDelivery.driver}
                </p>
                <p>
                  <strong>Address:</strong> {selectedDelivery.address}
                </p>
              </div>

              <DeliveryProgress delivery={selectedDelivery} />

              <div className="mt-5 rounded-lg bg-[var(--surface-muted)] p-4">
                <p className="font-semibold text-[var(--text-primary)]">Latest update</p>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  {selectedDelivery.trackingNote}
                </p>
              </div>

              {selectedDelivery.status === "In Transit" && (
                <section className="mt-5" aria-label="Live delivery tracking">
                  <CustomerDeliveryMap deliveryId={selectedDelivery.id} />
                </section>
              )}

              {selectedDelivery.status === "Delivered" && (
                <section
                  className="mt-5 rounded-lg border border-[var(--border)] p-4"
                  aria-labelledby="delivery-proof-title"
                >
                  <h3
                    id="delivery-proof-title"
                    className="font-semibold text-[var(--text-primary)]"
                  >
                    Proof of delivery
                  </h3>
                  {selectedDelivery.proofPhoto ? (
                    // eslint-disable-next-line @next/next/no-img-element -- stored data URL
                    <img
                      src={selectedDelivery.proofPhoto}
                      alt={`Photo of the delivered load for order ${selectedDelivery.orderId}`}
                      className="mt-3 max-h-80 w-full rounded-lg bg-[var(--surface-raised)] object-contain"
                    />
                  ) : (
                    <p className="mt-2 text-sm text-[var(--text-muted)]">
                      No photo was recorded for this delivery.
                    </p>
                  )}
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-[var(--text-muted)]">Received by</dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {selectedDelivery.proofReceivedBy || "Not recorded"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Delivered at</dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {formatDeliveryTime(selectedDelivery.deliveredAt) ||
                          "Not recorded"}
                      </dd>
                    </div>
                    {selectedDelivery.proofNote && (
                      <div className="col-span-2">
                        <dt className="text-[var(--text-muted)]">Driver note</dt>
                        <dd className="text-[var(--text-primary)]">
                          {selectedDelivery.proofNote}
                        </dd>
                      </div>
                    )}
                  </dl>
                </section>
              )}

              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() => setSelectedDelivery(null)}
                  className="rounded-lg border border-[var(--border-hover)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
