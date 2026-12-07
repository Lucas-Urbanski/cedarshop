"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Package,
  MapPin,
  Plus,
  SlidersHorizontal,
  UserRound,
} from "lucide-react";
import SearchField from "@/components/SearchField";

import AddInventoryDialog from "@/components/inventory/AddInventoryDialog";
import { useYard } from "@/components/yard/YardProvider";
import {
  YardHeading,
  YardBadge,
  YardDialog,
  EmptyState,
} from "@/components/yard/YardUI";
import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import { doc, runTransaction, where } from "firebase/firestore";
import { auth, db } from "@/utils/firebase";

import type {
  CustomerOrderRecord,
  ProductRecord,
  YardCustomerProfile,
  YardLocation,
  YardStock,
} from "@/utils/types/types";
import { estimateWoodWeightLbs } from "@/utils/woodWeight";

const locations: readonly YardLocation[] = [
  "Outdoor yard",
  "Warehouse",
  "Kiln",
];

function displayWorkOrderItems(items: string) {
  return items.replace(/\s+—\s+/g, " - ");
}

function displayOrderId(id: string) {
  return `CS-${id.slice(0, 8).toUpperCase()}`;
}

function estimatedWeightLabel(item: YardStock) {
  const weight = estimateWoodWeightLbs(
    item.quantity,
    item.dryWeightPerUnitLbs,
    item.moisturePercent,
  );

  return weight === null
    ? "Weight profile not set"
    : `Est. ${weight.toLocaleString()} lb`;
}

export default function InventoryPage() {
  const { data, update } = useYard();
  const piecesByArea = useMemo(() => {
    const totals = new Map<string, number>();

    for (const item of data.inventory) {
      totals.set(
        item.location,
        (totals.get(item.location) ?? 0) + item.quantity,
      );
    }

    return totals;
  }, [data.inventory]);
  const { items: products, error: productsError } =
    useFirestoreCollection<ProductRecord>("products");

  // Demo payment moves an order to "In Progress"; the yard builds it here and
  // marks it "Ready" so an administrator can schedule a driver.
  const workOrderFilters = useMemo(
    () => [where("status", "in", ["In Progress", "Ready"])],
    [],
  );
  const workOrders = useFirestoreCollection<CustomerOrderRecord>(
    "orders",
    workOrderFilters,
  );
  const customers = useFirestoreCollection<YardCustomerProfile>("users");
  const customerNameById = useMemo(
    () =>
      new Map(
        customers.items.map((customer) => [
          customer.id,
          customer.fullName || customer.email || customer.id,
        ]),
      ),
    [customers.items],
  );
  const ordersToBuild = workOrders.items.filter(
    (order) => order.status === "In Progress",
  );
  const readyOrders = workOrders.items.filter(
    (order) => order.status === "Ready",
  );
  const [readyingId, setReadyingId] = useState<string | null>(null);
  const [workOrderMessage, setWorkOrderMessage] = useState("");
  const [workOrderError, setWorkOrderError] = useState("");

  const [search, setSearch] = useState("");
  const [location, setLocation] = useState("All locations");
  const [lowOnly, setLowOnly] = useState(false);
  const [editing, setEditing] = useState<YardStock | null>(null);
  const [addingInventory, setAddingInventory] = useState(false);
  const [inventoryMessage, setInventoryMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const items = data.inventory.filter((item) => {
    const matchesSearch = `${item.name} ${item.id} ${item.bay}`
      .toLowerCase()
      .includes(search.toLowerCase());

    const matchesLocation =
      location === "All locations" || item.location === location;

    const matchesStock = !lowOnly || item.quantity < item.minimum;

    return matchesSearch && matchesLocation && matchesStock;
  });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!editing) return;

    const form = new FormData(event.currentTarget);
    const quantity = Number(form.get("quantity"));
    const bay = String(form.get("bay")).trim();
    const reason = String(form.get("reason")).trim();
    const nextLocation = String(form.get("location")) as YardLocation;
    const dryWeightText = String(form.get("dryWeightPerUnitLbs") ?? "").trim();
    const moistureText = String(form.get("moisturePercent") ?? "").trim();
    const dryWeightPerUnitLbs = dryWeightText
      ? Number(dryWeightText)
      : editing.dryWeightPerUnitLbs;
    const moisturePercent = moistureText
      ? Number(moistureText)
      : editing.moisturePercent;

    if (
      !Number.isSafeInteger(quantity) ||
      quantity < 0 ||
      quantity > 1_000_000 ||
      !bay ||
      bay.length > 24 ||
      !reason ||
      reason.length > 240 ||
      !locations.includes(nextLocation) ||
      (dryWeightPerUnitLbs !== undefined &&
        (!Number.isFinite(dryWeightPerUnitLbs) ||
          dryWeightPerUnitLbs <= 0 ||
          dryWeightPerUnitLbs > 100_000_000)) ||
      (moisturePercent !== undefined &&
        (!Number.isFinite(moisturePercent) ||
          moisturePercent < 0 ||
          moisturePercent > 100_000_000)) ||
      (dryWeightPerUnitLbs === undefined) !== (moisturePercent === undefined)
    ) {
      setError(
        "Enter valid stock details. Weight estimates require both a positive oven-dry weight and non-negative moisture content.",
      );
      return;
    }

    setSaving(true);
    const saved = await update(
      (current) => ({
        ...current,
        inventory: current.inventory.map((item) =>
          item.id === editing.id
            ? {
                ...item,
                quantity,
                bay,
                location: nextLocation,
                ...(dryWeightPerUnitLbs !== undefined &&
                moisturePercent !== undefined
                  ? { dryWeightPerUnitLbs, moisturePercent }
                  : {}),
              }
            : item,
        ),
      }),
      `${editing.id}: stock set to ${quantity} pieces, ${nextLocation} / ${bay}. Reason: ${reason}`,
    );

    if (saved) {
      setEditing(null);
    } else {
      setError("Save failed. Check your connection and try again.");
    }
    setSaving(false);
  }

  async function markReady(order: CustomerOrderRecord & { id: string }) {
    const user = auth.currentUser;

    if (!user) {
      setWorkOrderError("Sign in again before updating this order.");
      return;
    }

    setReadyingId(order.id);
    setWorkOrderError("");
    setWorkOrderMessage("");

    try {
      await runTransaction(db, async (transaction) => {
        const reference = doc(db, "orders", order.id);
        const snapshot = await transaction.get(reference);

        if (!snapshot.exists()) {
          throw new Error("This order no longer exists.");
        }
        if (snapshot.data().status !== "In Progress") {
          throw new Error(
            "This order was already updated. The list has refreshed.",
          );
        }

        transaction.update(reference, {
          status: "Ready",
          readyAt: new Date().toISOString(),
          readyBy: user.uid,
        });
      });

      setWorkOrderMessage(`${displayOrderId(order.id)} is ready for delivery.`);
    } catch (caughtError: unknown) {
      console.error("Could not mark the order ready.", caughtError);
      setWorkOrderError(
        caughtError instanceof Error
          ? caughtError.message
          : "The order could not be marked ready.",
      );
    } finally {
      setReadyingId(null);
    }
  }

  return (
    <>
      <YardHeading title="Yard inventory" />

      <section className="yard-work-orders" aria-label="Work orders">
        <header className="yard-work-orders-heading">
          <div className="yard-work-orders-title">
            <h2>
              Work orders
              <span className="yard-work-orders-total">
                {ordersToBuild.length + readyOrders.length}
              </span>
            </h2>
          </div>
          <div className="yard-work-orders-summary" aria-label="Work order summary">
            <span className="yard-work-orders-summary-item build">
              <span aria-hidden="true" />
              {ordersToBuild.length} to build
            </span>
            <span className="yard-work-orders-summary-item ready">
              <span aria-hidden="true" />
              {readyOrders.length} ready
            </span>
          </div>
        </header>

        {workOrderError && (
          <p className="yard-form-error" role="alert">
            {workOrderError}
          </p>
        )}
        {workOrderMessage && (
          <p className="yard-notice" role="status">
            {workOrderMessage}
          </p>
        )}

        {ordersToBuild.length + readyOrders.length === 0 &&
          !workOrders.loading && (
            <div className="yard-work-orders-empty">
              <span className="yard-work-orders-empty-icon">
                <CheckCircle2 size={22} aria-hidden="true" />
              </span>
              <div>
                <strong>All caught up</strong>
                <p>No work orders are waiting on the yard.</p>
              </div>
            </div>
          )}

        <div className="yard-work-order-grid">
          {ordersToBuild.map((order) => (
            <article key={order.id} className="yard-work-order">
              <header className="yard-work-order-header">
                <div className="yard-work-order-reference">
                  <span className="yard-work-order-icon">
                    <Package size={18} aria-hidden="true" />
                  </span>
                  <span>
                    <small>Work order</small>
                    <strong>{displayOrderId(order.id)}</strong>
                    {order.paymentMode === "demo" && <small>Demo payment — no charge</small>}
                  </span>
                </div>
                <YardBadge tone="amber">To build</YardBadge>
              </header>
              <div className="yard-work-order-body">
                <h3>{order.productType || displayWorkOrderItems(order.items)}</h3>
                {order.dimensions && (
                  <p className="yard-work-order-dimensions">
                    {order.dimensions}
                  </p>
                )}
                <div className="yard-work-order-details">
                  <div className="yard-work-order-quantity">
                    <strong>{order.quantity}</strong>
                    <span>{order.unit}</span>
                  </div>
                  <div className="yard-work-order-meta">
                    <span>
                      <UserRound size={15} aria-hidden="true" />
                      {customerNameById.get(order.customerUid) ?? "Customer"}
                    </span>
                    <span>
                      <CalendarDays size={15} aria-hidden="true" />
                      {order.deliveryDate
                        ? `Needed ${order.deliveryDate}`
                        : "No date requested"}
                    </span>
                  </div>
                </div>
              </div>
              <footer className="yard-work-order-footer">
                <button
                  className="yard-button"
                  type="button"
                  disabled={readyingId === order.id}
                  onClick={() => markReady(order)}
                >
                  {readyingId === order.id
                    ? "Marking ready…"
                    : "Mark ready for delivery"}
                  {readyingId !== order.id && (
                    <ArrowRight size={17} aria-hidden="true" />
                  )}
                </button>
              </footer>
            </article>
          ))}

          {readyOrders.map((order) => (
            <article key={order.id} className="yard-work-order ready">
              <header className="yard-work-order-header">
                <div className="yard-work-order-reference">
                  <span className="yard-work-order-icon">
                    <Package size={18} aria-hidden="true" />
                  </span>
                  <span>
                    <small>Work order</small>
                    <strong>{displayOrderId(order.id)}</strong>
                    {order.paymentMode === "demo" && <small>Demo payment — no charge</small>}
                  </span>
                </div>
                <YardBadge tone="green">Ready</YardBadge>
              </header>
              <div className="yard-work-order-body">
                <h3>{order.productType || displayWorkOrderItems(order.items)}</h3>
                {order.dimensions && (
                  <p className="yard-work-order-dimensions">
                    {order.dimensions}
                  </p>
                )}
                <div className="yard-work-order-details">
                  <div className="yard-work-order-quantity">
                    <strong>{order.quantity}</strong>
                    <span>{order.unit}</span>
                  </div>
                  <div className="yard-work-order-meta">
                    <span>
                      <UserRound size={15} aria-hidden="true" />
                      {customerNameById.get(order.customerUid) ?? "Customer"}
                    </span>
                    <span>
                      <CheckCircle2 size={15} aria-hidden="true" />
                      {order.deliveryId
                        ? "Delivery scheduled"
                        : "Waiting to be scheduled"}
                    </span>
                  </div>
                </div>
              </div>
              <footer className="yard-work-order-footer ready">
                <span>
                  <CheckCircle2 size={16} aria-hidden="true" />
                  Ready for delivery
                </span>
              </footer>
            </article>
          ))}
        </div>
      </section>

      {productsError && (
        <p className="yard-form-error" role="alert">
          {productsError}
        </p>
      )}
      {inventoryMessage && (
        <p className="yard-notice" role="status">
          {inventoryMessage}
        </p>
      )}

      <div className="yard-location-grid">
        {["Outdoor yard", "Warehouse", "Kiln"].map((area) => (
          <button
            key={area}
            onClick={() =>
              setLocation(location === area ? "All locations" : area)
            }
            className={`yard-location-card ${
              location === area ? "selected" : ""
            }`}
            aria-pressed={location === area}
          >
            <MapPin size={21} />

            <span>
              <strong>{area}</strong>
              <small>{piecesByArea.get(area) ?? 0} pieces on hand</small>
            </span>
          </button>
        ))}
      </div>

      <section className="yard-panel">
        <div className="yard-toolbar">
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder="Search product, SKU or bay…"
            ariaLabel="Search inventory"
            className="sm:max-w-xs"
          />

          <div className="yard-toolbar-actions">
            <select
              aria-label="Filter storage location"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            >
              {["All locations", "Outdoor yard", "Warehouse", "Kiln"].map(
                (area) => (
                  <option key={area}>{area}</option>
                ),
              )}
            </select>

            <button
              className={`yard-button secondary ${lowOnly ? "selected" : ""}`}
              aria-pressed={lowOnly}
              onClick={() => setLowOnly(!lowOnly)}
            >
              <SlidersHorizontal size={16} />
              Low stock
            </button>

            <button
              className="yard-button"
              type="button"
              onClick={() => setAddingInventory(true)}
            >
              <Plus size={17} />
              Add inventory
            </button>
          </div>
        </div>

        <div className="yard-section-head">
          <h2>
            Stock list
            <span className="yard-inline-count">{items.length}</span>
          </h2>
        </div>

        <div className="yard-table-wrap">
          <table className="yard-table">
            <thead>
              <tr>
                <th>Product / SKU</th>
                <th>Storage</th>
                <th>On hand</th>
                <th>Status</th>
                <th>
                  <span className="yard-sr-only">Actions</span>
                </th>
              </tr>
            </thead>

            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="yard-product">
                      <span className="yard-square-icon">
                        <Package size={21} />
                      </span>

                      <div>
                        <strong>{item.name}</strong>
                        <small>
                          {item.id} · {item.dimensions}
                        </small>
                      </div>
                    </div>
                  </td>

                  <td>
                    {item.location}
                    <small>Bay {item.bay}</small>
                  </td>

                  <td>
                    <strong>{item.quantity}</strong>
                    <small>Min. {item.minimum}</small>
                    {item.reserved ? (
                      <small>{item.reserved} reserved for orders</small>
                    ) : null}
                    <small>{estimatedWeightLabel(item)}</small>
                  </td>

                  <td>
                    <YardBadge
                      tone={item.quantity < item.minimum ? "amber" : "green"}
                    >
                      {item.quantity < item.minimum ? "Low stock" : "In stock"}
                    </YardBadge>
                  </td>

                  <td>
                    <button
                      className="yard-button secondary"
                      aria-label={`Update ${item.name}`}
                      onClick={() => {
                        setEditing(item);
                        setError("");
                      }}
                    >
                      Update
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!items.length && (
          <EmptyState>
            No stock matches these filters. Try another product or location.
          </EmptyState>
        )}
      </section>

      {editing && (
        <YardDialog title="Update inventory" onClose={() => setEditing(null)}>
          <form className="yard-form" onSubmit={save}>
            <p>
              {editing.name} · {editing.id}
            </p>

            <label>
              Pieces On Hand
              <input
                name="quantity"
                type="number"
                min="0"
                max="1000000"
                step="1"
                required
                defaultValue={editing.quantity}
              />
            </label>

            <div className="yard-form-grid">
              <label>
                Storage location
                <select name="location" defaultValue={editing.location}>
                  {["Outdoor yard", "Warehouse", "Kiln"].map((area) => (
                    <option key={area}>{area}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="yard-form-grid">
              <label>
                Weight Per Piece
                <input
                  name="dryWeightPerUnitLbs"
                  type="number"
                  min="0.01"
                  step="1"
                  defaultValue={editing.dryWeightPerUnitLbs ?? "0"}
                />
              </label>

              <label>
                Moisture Content (%)
                <input
                  name="moisturePercent"
                  type="number"
                  min="0"
                  step="0.1"
                  defaultValue={editing.moisturePercent ?? "0"}
                />
              </label>
            </div>

            <label>
              Reason For Adjustment
              <textarea
                name="reason"
                required
                maxLength={240}
                placeholder="For example: physical stock count completed"
              />
            </label>
            {error && (
              <p className="yard-form-error" role="alert">
                {error}
              </p>
            )}

            <div className="yard-form-actions">
              <button
                type="button"
                className="yard-button secondary"
                onClick={() => setEditing(null)}
              >
                Cancel
              </button>

              <button className="yard-button" type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save inventory"}
              </button>
            </div>
          </form>
        </YardDialog>
      )}

      {addingInventory && (
        <AddInventoryDialog
          products={products}
          inventory={data.inventory}
          onClose={() => setAddingInventory(false)}
          onSaved={(message) => {
            setAddingInventory(false);
            setInventoryMessage(message);
          }}
        />
      )}
    </>
  );
}
