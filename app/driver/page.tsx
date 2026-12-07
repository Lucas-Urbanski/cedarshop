"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  Camera,
  Check,
  CheckCircle2,
  Clock3,
  Image as ImageIcon,
  MapPin,
  Package,
  Phone,
  RotateCcw,
  Route,
  Truck,
  X,
} from "lucide-react";
import SearchField from "@/components/SearchField";
import { doc, runTransaction, where } from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import useAuthDisplayName from "@/hooks/useAuthDisplayName";
import { useDriverTracking } from "@/hooks/useDriverTracking";
import type {
  DeliveryProofDialogProps,
  DeliveryProofInput,
  DeliveryProofViewerProps,
  DeliveryRecord,
  DeliveryStopCardProps,
  DriverDelivery,
  DriverStatusFilter,
  DriverStopStatus,
} from "@/utils/types/types";
import CameraCaptureDialog from "@/components/cameraCaptureDialog";
import { auth, db } from "@/utils/firebase";
import {
  compressProofPhoto,
  formatDeliveryTime,
} from "@/utils/deliveryProof";
import { loadSignedInAccount } from "@/utils/userProfile";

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

function DeliveryStopCard({
  delivery,
  onStartDelivery,
  onCompleteDelivery,
  onViewProof,
  disabled = false,
}: DeliveryStopCardProps) {
  const itemCount = delivery.items.reduce((total, item) => total + item.quantity, 0);

  return (
    <article
      className={`driver-stop-card${delivery.status === "Delivered" ? " is-delivered" : ""}`}
      aria-labelledby={`stop-${delivery.id}`}
    >
      <div className="driver-stop-head">
        <div>
          <p className="driver-stop-kicker">ORDER {delivery.orderId}</p>
          <h3 id={`stop-${delivery.id}`}>{delivery.customer}</h3>
        </div>
        <span className={`driver-status status-${delivery.status.toLowerCase().replace(" ", "-")}`}>
          {delivery.status}
        </span>
      </div>

      <div className="driver-stop-time">
        <Clock3 size={16} aria-hidden="true" />
        <span>{delivery.scheduledTime}</span>
        <span className="driver-stop-separator">·</span>
        <span>Stop {delivery.id}</span>
      </div>

      <div className="driver-stop-address">
        <span className="driver-detail-icon"><MapPin size={18} aria-hidden="true" /></span>
        <div>
          <strong>{delivery.address}</strong>
          <span>{delivery.city}</span>
        </div>
        <a
          className="driver-map-link"
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${delivery.address}, ${delivery.city}`)}`}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open map to ${delivery.address}, ${delivery.city}`}
        >
          Directions
        </a>
      </div>

      <div className="driver-items">
        <div className="driver-items-heading">
          <span><Package size={16} aria-hidden="true" /> Load details</span>
          <strong>{itemCount} pieces</strong>
        </div>
        <ul>
          {delivery.items.map((item) => (
            <li key={`${item.name}-${item.unit}`}>
              <span>{item.name}</span>
              <strong>{item.quantity} {item.unit}</strong>
            </li>
          ))}
        </ul>
      </div>

      {delivery.instructions && (
        <p className="driver-instructions">
          <strong>Delivery note</strong>
          {delivery.instructions}
        </p>
      )}
      <div className="driver-stop-actions">
        <a
          className="driver-call-link"
          href={`tel:${delivery.phone}`}
          aria-label={`Call ${delivery.customer}`}
        >
          <Phone size={16} aria-hidden="true" /> Call customer
        </a>
        {delivery.status === "Ready" && (
          <button
            type="button"
            className="driver-complete-button"
            onClick={() => onStartDelivery(delivery)}
            disabled={disabled}
          >
            <Truck size={17} aria-hidden="true" />
            {disabled ? "Updating…" : "Start delivery"}
          </button>
        )}
        {delivery.status === "In Progress" && (
          <button
            type="button"
            className="driver-complete-button"
            onClick={() => onCompleteDelivery(delivery)}
            disabled={disabled}
          >
            <Camera size={17} aria-hidden="true" />
            Mark delivered
          </button>
        )}
        {delivery.status === "Delivered" && (
          <button
            type="button"
            className="driver-secondary-button"
            onClick={() => onViewProof(delivery)}
          >
            {delivery.proofPhoto ? (
              <ImageIcon size={16} aria-hidden="true" />
            ) : (
              <Check size={16} aria-hidden="true" />
            )}
            View proof
          </button>
        )}
      </div>

      {(delivery.startedAt || delivery.deliveredAt) && (
        <p className="driver-stop-timeline">
          {delivery.startedAt && (
            <span>Started {formatDeliveryTime(delivery.startedAt)}</span>
          )}
          {delivery.deliveredAt && (
            <span>
              Delivered {formatDeliveryTime(delivery.deliveredAt)}
              {delivery.proofReceivedBy && ` · ${delivery.proofReceivedBy}`}
            </span>
          )}
        </p>
      )}
    </article>
  );
}

function DriverTrackingSession({ delivery }: { delivery: DriverDelivery }) {
  const { error } = useDriverTracking({
    deliveryId: delivery.id,
    isActive: true,
  });

  if (!error) return null;

  return (
    <p role="alert" className="mb-3 text-sm text-red-700">
      Live tracking for {delivery.customer}: {error}
    </p>
  );
}


function DeliveryProofDialog({
  delivery,
  saving,
  error,
  onCancel,
  onSubmit,
}: DeliveryProofDialogProps) {
  const titleId = useId();
  const photoInput = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState("");
  const [processing, setProcessing] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [receivedBy, setReceivedBy] = useState("");
  const [note, setNote] = useState("");
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) onCancel();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onCancel, saving]);

  async function processPhoto(file: File) {
    setLocalError("");
    setProcessing(true);
    try {
      setPhoto(await compressProofPhoto(file));
    } catch (caughtError) {
      console.error("Could not process delivery proof photo.", caughtError);
      setLocalError(
        caughtError instanceof Error
          ? caughtError.message
          : "The photo could not be processed. Please try again.",
      );
    } finally {
      setProcessing(false);
    }
  }

  function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void processPhoto(file);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = receivedBy.trim();

    if (!photo) {
      setLocalError("Take a photo of the delivered load first.");
      return;
    }
    if (!name) {
      setLocalError("Enter the name of the person who received the delivery.");
      return;
    }

    setLocalError("");
    onSubmit({ photo, receivedBy: name, note: note.trim() });
  }

  const message = localError || error;

  function takePhoto() {
    setLocalError("");
    setCameraOpen(true);
  }

  return (
    <>
      <div className="driver-dialog-backdrop">
        <form
          className="driver-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onSubmit={submit}
        >
          <div className="driver-dialog-head">
            <div>
              <p className="driver-stop-kicker">ORDER {delivery.orderId}</p>
              <h2 id={titleId}>Proof of delivery</h2>
              <p>{delivery.customer}</p>
            </div>
            <button
              type="button"
              className="driver-dialog-close"
              onClick={onCancel}
              disabled={saving}
              aria-label="Close proof of delivery"
            >
              <X size={18} />
            </button>
          </div>

          <input
            ref={photoInput}
            type="file"
            accept="image/*"
            onChange={selectPhoto}
            hidden
          />

          {photo ? (
            <figure className="driver-proof-preview">
              {/* eslint-disable-next-line @next/next/no-img-element -- local data URL preview */}
              <img src={photo} alt="Captured delivery proof" />
              <div className="driver-proof-photo-actions driver-proof-photo-actions-capture">
                <button
                  type="button"
                  className="driver-secondary-button"
                  onClick={takePhoto}
                  disabled={processing || saving}
                >
                  <RotateCcw size={16} aria-hidden="true" /> Retake photo
                </button>
                <button
                  type="button"
                  className="driver-secondary-button"
                  onClick={() => photoInput.current?.click()}
                  disabled={processing || saving}
                >
                  Choose existing photo
                </button>
              </div>
            </figure>
          ) : (
            <div className="driver-proof-photo-actions">
              <button
                type="button"
                className="driver-proof-capture"
                onClick={takePhoto}
                disabled={processing || saving}
              >
                <Camera size={30} aria-hidden="true" />
                <strong>{processing ? "Processing photo…" : "Take photo"}</strong>
                <span>Show the load at the drop-off spot</span>
              </button>
              <button
                type="button"
                className="driver-secondary-button"
                onClick={() => photoInput.current?.click()}
                disabled={processing || saving}
              >
                Choose existing photo
              </button>
            </div>
          )}

          <label className="driver-field">
            <span>Received by</span>
            <input
              type="text"
              value={receivedBy}
              onChange={(event) => setReceivedBy(event.target.value)}
              placeholder="Name of the person on site"
              maxLength={120}
              autoComplete="off"
              required
            />
          </label>

          <label className="driver-field">
            <span>Note (optional)</span>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="e.g. Left beside the garage, customer not home"
              maxLength={500}
              rows={3}
            />
          </label>

          {message && (
            <p className="driver-form-error" role="alert">
              {message}
            </p>
          )}

          <div className="driver-dialog-actions">
            <button
              type="button"
              className="driver-secondary-button"
              onClick={onCancel}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="driver-complete-button"
              disabled={saving || processing}
            >
              <Check size={17} aria-hidden="true" />
              {saving ? "Saving…" : "Confirm delivered"}
            </button>
          </div>
        </form>
      </div>
      {cameraOpen && (
        <CameraCaptureDialog
          onCapture={(file) => void processPhoto(file)}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </>
  );
}


function DeliveryProofViewer({
  delivery,
  onClose,
}: DeliveryProofViewerProps) {
  const titleId = useId();

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div className="driver-dialog-backdrop" onClick={onClose}>
      <div
        className="driver-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="driver-dialog-head">
          <div>
            <p className="driver-stop-kicker">ORDER {delivery.orderId}</p>
            <h2 id={titleId}>Delivery proof</h2>
            <p>{delivery.customer}</p>
          </div>
          <button
            type="button"
            className="driver-dialog-close"
            onClick={onClose}
            aria-label="Close delivery proof"
          >
            <X size={18} />
          </button>
        </div>

        {delivery.proofPhoto ? (
          <figure className="driver-proof-preview">
            {/* eslint-disable-next-line @next/next/no-img-element -- stored data URL */}
            <img src={delivery.proofPhoto} alt={`Delivery proof for order ${delivery.orderId}`} />
          </figure>
        ) : (
          <p className="driver-instructions">No photo was recorded for this stop.</p>
        )}

        <dl className="driver-proof-details">
          <div>
            <dt>Received by</dt>
            <dd>{delivery.proofReceivedBy || "Not recorded"}</dd>
          </div>
          <div>
            <dt>Delivered</dt>
            <dd>{formatDeliveryTime(delivery.deliveredAt) || "Not recorded"}</dd>
          </div>
          {delivery.proofNote && (
            <div>
              <dt>Note</dt>
              <dd>{delivery.proofNote}</dd>
            </div>
          )}
        </dl>

        <div className="driver-dialog-actions">
          <button type="button" className="driver-secondary-button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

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
  // Administrators run the whole workflow, so they see every route for today
  // rather than only the stops assigned to their own account.
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    let active = true;
    loadSignedInAccount(user)
      .then(({ role }) => {
        if (active) setIsAdmin(role === "Administrator");
      })
      .catch((error: unknown) => {
        console.error("Could not determine the account role.", error);
        if (active) setIsAdmin(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const now = new Date();
      const localDate = new Date(
        now.getTime() - now.getTimezoneOffset() * 60_000,
      )
        .toISOString()
        .slice(0, 10);
      setToday(localDate);
      setTodayLabel(
        now.toLocaleDateString(undefined, {
          weekday: "long",
          month: "long",
          day: "numeric",
        }),
      );
    });

    return () => window.cancelAnimationFrame(frame);
  }, []);

  const assignedFilters = useMemo(
    () =>
      isAdmin
        ? [where("deliveryDate", "==", today)]
        : [
            where("driverUid", "==", userId),
            where("deliveryDate", "==", today),
          ],
    [isAdmin, today, userId],
  );
  const demoFilters = useMemo(
    () => [where("isDemo", "==", true), where("deliveryDate", "==", today)],
    [today],
  );
  const assigned = useFirestoreCollection<DeliveryRecord>(
    "deliveries",
    assignedFilters,
    !!userId && !!today && isAdmin !== null,
  );
  const demo = useFirestoreCollection<DeliveryRecord>(
    "deliveries",
    demoFilters,
    !!userId && !!today && isAdmin !== null,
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

  const { completedStops, remainingPieces } = useMemo(() => {
    let completed = 0;
    let pieces = 0;

    for (const stop of route) {
      if (stop.status === "Delivered") {
        completed += 1;
        continue;
      }
      for (const item of stop.items) pieces += item.quantity;
    }

    return { completedStops: completed, remainingPieces: pieces };
  }, [route]);

  /**
   * Updates a delivery and, when it is linked to a customer order, the order
   * status in the same transaction so the customer portal stays in sync.
   */
  async function updateStop(
    deliveryId: string,
    expectedStatus: DriverStopStatus,
    deliveryChanges: Record<string, string>,
    orderStatus: "In Progress" | "Delivered",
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

      // A stop that carries stock draws it down once, in this transaction, and
      // records stockDeducted so the same load is never taken twice.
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

      let changes: Record<string, string | number> = deliveryChanges;
      if (stockReference) {
        const onHand = stockSnapshot?.exists()
          ? Number(stockSnapshot.data().quantity) || 0
          : 0;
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
          updatedAt: deliveryChanges.updatedAt,
          ...(orderStatus === "Delivered"
            ? { deliveredAt: deliveryChanges.deliveredAt }
            : {}),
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
        },
        "Delivered",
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
        {route
          .filter((delivery) => delivery.status === "In Progress")
          .map((delivery) => (
            <DriverTrackingSession key={delivery.id} delivery={delivery} />
          ))}

        <div className="driver-route-heading">
          <div>
            <h2 id="route-title">Today&apos;s route</h2>
          </div>
          <span className="driver-route-count">
            {route.length} stops <span aria-hidden="true">·</span> Calgary
          </span>
        </div>

        <div className="driver-toolbar">
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder="Search customer, order, address, or item"
            ariaLabel="Search delivery stops"
            className="sm:max-w-xs"
          />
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
