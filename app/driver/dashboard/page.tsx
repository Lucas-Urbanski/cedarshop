"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Package, Route, Search, Truck } from "lucide-react";
import DeliveryStopCard from "@/components/driver/DeliveryStopCard";
import DeliveryProofDialog from "@/components/driver/DeliveryProofDialog";
import DeliveryProofViewer from "@/components/driver/DeliveryProofViewer";
import DriverInstallCard from "@/components/driver/DriverInstallCard";
import LocationSharingBar from "@/components/driver/LocationSharingBar";
import {
  deleteField,
  doc,
  runTransaction,
  where,
  type FieldValue,
} from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import useAuthDisplayName from "@/hooks/useAuthDisplayName";
import useDriverLocationSharing from "@/hooks/useDriverLocationSharing";
import type { DeliveryRecord } from "@/types/business";
import type {
  DeliveryProofInput,
  DriverDelivery,
  DriverStatusFilter,
  DriverStopStatus,
} from "@/types/types";
import { auth, db } from "@/utils/firebase";

function describeUpdateError(error: unknown, fallback: string) {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return "You're offline. Reconnect to update this stop.";
  }
  return error instanceof Error ? error.message : fallback;
}

const statusOptions: DriverStatusFilter[] = [
  "All stops",
  "Ready",
  "In Progress",
  "Delivered",
];

export default function DriverDashboardPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<DriverStatusFilter>("All stops");
  const [actionError, setActionError] = useState("");
  const [updatingStop, setUpdatingStop] = useState<string | null>(null);
  const [proofStop, setProofStop] = useState<DriverDelivery | null>(null);
  const [proofError, setProofError] = useState("");
  const [viewingProof, setViewingProof] = useState<DriverDelivery | null>(
    null,
  );
  const [today, setToday] = useState("");
  const [todayLabel, setTodayLabel] = useState("");
  const driverName = useAuthDisplayName("Driver");
  const userId = auth.currentUser?.uid ?? "";

  useEffect(() => {
    const now = new Date();
    const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 10);
    const dateLabel = now.toLocaleDateString("en-CA", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
    setToday(localDate);
    setTodayLabel(dateLabel.toUpperCase());
  }, []);

  const assignedFilters = useMemo(
    () => [
      where("driverUid", "==", userId),
      where("deliveryDate", "==", today),
    ],
    [today, userId],
  );
  const demoFilters = useMemo(
    () => [where("isDemo", "==", true), where("deliveryDate", "==", today)],
    [today],
  );
  const assigned = useFirestoreCollection<DeliveryRecord>(
    "deliveries",
    assignedFilters,
    !!userId && !!today,
  );
  const demo = useFirestoreCollection<DeliveryRecord>(
    "deliveries",
    demoFilters,
    !!userId && !!today,
  );
  const route = useMemo(() => {
    const records = new Map<string, DeliveryRecord>();
    [...assigned.items, ...demo.items].forEach((item) =>
      records.set(item.id, item),
    );
    return [...records.values()].map(
      ({ customerUid, driverUid, ...delivery }) => delivery,
    );
  }, [assigned.items, demo.items]);
  const activeStopIds = useMemo(
    () =>
      route
        .filter((stop) => stop.status === "In Progress")
        .map((stop) => stop.id),
    [route],
  );
  const locationSharing = useDriverLocationSharing(activeStopIds);
  const loading = !today || assigned.loading || demo.loading;
  const loadError = assigned.error || demo.error;

  const visibleStops = useMemo(() => {
    const term = search.trim().toLowerCase();
    return route.filter((stop) => {
      const matchesStatus =
        statusFilter === "All stops" || stop.status === statusFilter;
      const searchableText = [
        stop.id,
        stop.orderId,
        stop.customer,
        stop.address,
        stop.city,
        ...stop.items.map((item) => item.name),
      ]
        .join(" ")
        .toLowerCase();
      return matchesStatus && searchableText.includes(term);
    });
  }, [route, search, statusFilter]);

  const completedStops = route.filter(
    (stop) => stop.status === "Delivered",
  ).length;
  const remainingPieces = route
    .filter((stop) => stop.status !== "Delivered")
    .flatMap((stop) => stop.items)
    .reduce((total, item) => total + item.quantity, 0);

  /**
   * Updates a delivery and, when it is linked to a customer order, the order
   * status in the same transaction so the customer portal stays in sync.
   */
  async function updateStop(
    deliveryId: string,
    expectedStatus: DriverStopStatus,
    deliveryChanges: Record<string, string | number | FieldValue>,
    orderStatus: "In Progress" | "Delivered",
    now: string,
  ) {
    await runTransaction(db, async (transaction) => {
      const reference = doc(db, "deliveries", deliveryId);
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists()) {
        throw new Error("This delivery stop no longer exists.");
      }
      if (snapshot.data().status !== expectedStatus) {
        throw new Error(
          "This stop was already updated. The list has been refreshed.",
        );
      }

      const orderDocId = snapshot.data().orderDocId;
      const orderReference =
        typeof orderDocId === "string" && orderDocId
          ? doc(db, "orders", orderDocId)
          : null;
      const orderSnapshot = orderReference
        ? await transaction.get(orderReference)
        : null;

      // Stock leaves inventory only here: in the same transaction that marks
      // the stop Delivered with proof. If any part fails, nothing is deducted,
      // and a stop that is already Delivered was rejected above, so a load is
      // never deducted twice.
      const stockId = snapshot.data().stockId;
      const stockQuantity = snapshot.data().stockQuantity;
      const stockReference =
        orderStatus === "Delivered" &&
        typeof stockId === "string" &&
        stockId &&
        typeof stockQuantity === "number" &&
        stockQuantity > 0
          ? doc(db, "inventory", stockId)
          : null;
      const stockSnapshot = stockReference
        ? await transaction.get(stockReference)
        : null;

      let changes = deliveryChanges;
      if (stockReference) {
        const onHand = stockSnapshot?.exists()
          ? Number(stockSnapshot.data().quantity) || 0
          : 0;
        // Never take stock below zero; a shortfall shows up as
        // stockDeducted < stockQuantity so the item can be recounted.
        const deducted = Math.min(stockQuantity as number, Math.max(0, onHand));
        changes = { ...deliveryChanges, stockDeducted: deducted };
        if (stockSnapshot?.exists()) {
          transaction.update(stockReference, {
            quantity: onHand - deducted,
            lastDeliveryId: deliveryId,
          });
        }
      }

      transaction.update(reference, changes);

      if (
        orderReference &&
        orderSnapshot?.exists() &&
        orderSnapshot.data().status !== "Cancelled"
      ) {
        transaction.update(orderReference, {
          status: orderStatus,
          updatedAt: now,
          ...(orderStatus === "Delivered" ? { deliveredAt: now } : {}),
        });
      }
    });
  }

  async function startDelivery(delivery: DriverDelivery) {
    setUpdatingStop(delivery.id);
    setActionError("");
    const now = new Date().toISOString();
    try {
      await updateStop(
        delivery.id,
        "Ready",
        {
          status: "In Progress",
          startedAt: now,
          updatedAt: now,
          trackingNote: "Your driver is on the way.",
        },
        "In Progress",
        now,
      );
    } catch (error) {
      console.error("Could not start delivery.", error);
      setActionError(
        describeUpdateError(error, "Delivery status could not be updated."),
      );
    } finally {
      setUpdatingStop(null);
    }
  }

  async function confirmDelivered(proof: DeliveryProofInput) {
    if (!proofStop) return;
    setUpdatingStop(proofStop.id);
    setProofError("");
    const now = new Date().toISOString();
    try {
      await updateStop(
        proofStop.id,
        "In Progress",
        {
          status: "Delivered",
          deliveredAt: now,
          updatedAt: now,
          proofPhoto: proof.photo,
          proofReceivedBy: proof.receivedBy,
          proofNote: proof.note,
          trackingNote: `Delivered and received by ${proof.receivedBy}.`,
          // Stop showing the driver's position once the load is handed off.
          driverLocation: deleteField(),
        },
        "Delivered",
        now,
      );
      setProofStop(null);
    } catch (error) {
      console.error("Could not save proof of delivery.", error);
      setProofError(
        describeUpdateError(error, "Proof of delivery could not be saved."),
      );
    } finally {
      setUpdatingStop(null);
    }
  }

  const closeProofDialog = useCallback(() => {
    setProofStop(null);
    setProofError("");
  }, []);
  const closeProofViewer = useCallback(() => setViewingProof(null), []);

  return (
    <section className="driver-dashboard" aria-labelledby="driver-title">
      <div className="driver-welcome">
        <div>
          <p className="driver-eyebrow">{todayLabel}</p>
          <h1 id="driver-title">Welcome, {driverName.split(/\s+/)[0]}</h1>
        </div>
        <div className="driver-welcome-icon" aria-hidden="true">
          <Truck size={42} strokeWidth={1.4} />
        </div>
      </div>

      <div className="driver-metrics" aria-label="Today's route summary">
        <article>
          <span className="driver-metric-icon">
            <Route size={19} />
          </span>
          <div>
            <p>Total stops</p>
            <strong>{route.length}</strong>
          </div>
        </article>
        <article>
          <span className="driver-metric-icon">
            <Package size={19} />
          </span>
          <div>
            <p>Pieces to deliver</p>
            <strong>{remainingPieces}</strong>
          </div>
        </article>
        <article>
          <span className="driver-metric-icon">
            <CheckCircle2 size={19} />
          </span>
          <div>
            <p>Stops completed</p>
            <strong>
              {completedStops}
              <span> / {route.length}</span>
            </strong>
          </div>
        </article>
      </div>

      {loadError && <p role="alert">{loadError}</p>}
      {actionError && <p role="alert">{actionError}</p>}
      {loading && <p role="status">Loading assigned delivery stops…</p>}
      <LocationSharingBar
        status={locationSharing.status}
        lastSent={locationSharing.lastSent}
        activeStops={locationSharing.activeStops}
        onPause={locationSharing.pause}
        onResume={locationSharing.resume}
      />
      {route.some((stop) => stop.id.startsWith("DEMO-")) && (
        <p className="driver-prototype-note" role="status">
          Demonstration route records are shown.
        </p>
      )}

      <section
        id="stops"
        className="driver-route-section"
        aria-labelledby="route-title"
      >
        <div className="driver-route-heading">
          <div>
            <p className="driver-eyebrow">YOUR DELIVERY PLAN</p>
            <h2 id="route-title">Today's route</h2>
            <p>Check each load and destination before heading out.</p>
          </div>
          <span className="driver-route-count">
            {route.length} stops <span aria-hidden="true">·</span> Calgary
          </span>
        </div>

        <div className="driver-toolbar">
          <label className="driver-search">
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search customer, order, address, or item"
              aria-label="Search delivery stops"
            />
          </label>
          <label className="driver-filter">
            <span>Show</span>
            <select
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as DriverStatusFilter)
              }
              aria-label="Filter stops by status"
            >
              {statusOptions.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </label>
        </div>

        {visibleStops.length > 0 ? (
          <div className="driver-stop-list">
            {visibleStops.map((delivery) => (
              <DeliveryStopCard
                key={delivery.id}
                delivery={delivery}
                onStartDelivery={startDelivery}
                onCompleteDelivery={(stop) => {
                  setProofError("");
                  setProofStop(stop);
                }}
                onViewProof={setViewingProof}
                disabled={updatingStop === delivery.id}
              />
            ))}
          </div>
        ) : (
          !loading && (
            <div className="driver-empty-state">
              <Package size={26} aria-hidden="true" />
              <strong>No stops found</strong>
              <p>Try a different search or status filter.</p>
            </div>
          )
        )}
      </section>

      <DriverInstallCard />

      {proofStop && (
        <DeliveryProofDialog
          delivery={proofStop}
          saving={updatingStop === proofStop.id}
          error={proofError}
          onCancel={closeProofDialog}
          onSubmit={confirmDelivered}
        />
      )}
      {viewingProof && (
        <DeliveryProofViewer
          delivery={viewingProof}
          onClose={closeProofViewer}
        />
      )}
    </section>
  );
}
