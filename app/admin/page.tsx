"use client";

import { useMemo, useState } from "react";
import type { AdminLossReport, AdminProduct } from "@/utils/types/types";
import {
  doc,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import AddInventoryDialog from "@/components/inventory/AddInventoryDialog";
import type {
  InventoryRecord,
  ProductCostRecord,
  ProductRecord,
  YardLossRecord,
} from "@/utils/types/types";
import { auth, db } from "@/utils/firebase";
import { cardClass, inputClass, primaryButton } from "@/styles/tailwind";

const money = (amount: number) =>
  amount.toLocaleString("en-CA", {
    style: "currency",
    currency: "CAD",
  });

interface ProductDeleteDialog {
  product: AdminProduct;
  mode: "confirm" | "blocked" | "error";
  message: string;
}

export default function AdminDashboard() {
  const {
    items: productRecords,
    loading: productsLoading,
    error: productsError,
  } = useFirestoreCollection<ProductRecord>("products");
  const { items: costRecords, error: costsError } =
    useFirestoreCollection<ProductCostRecord>("productCosts");
  const {
    items: inventoryRecords,
    loading: inventoryLoading,
    error: inventoryError,
  } = useFirestoreCollection<InventoryRecord>("inventory");
  const { items: lossRecords, error: lossesError } =
    useFirestoreCollection<YardLossRecord>("yardLossReports");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editCost, setEditCost] = useState("");
  const [editQuantity, setEditQuantity] = useState("");
  const [moistureEditingId, setMoistureEditingId] = useState<string | null>(null);
  const [editMoisture, setEditMoisture] = useState("");
  const [savingMoisture, setSavingMoisture] = useState(false);
  const [moistureError, setMoistureError] = useState("");
  const [moistureMessage, setMoistureMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingProduct, setDeletingProduct] = useState<string | null>(null);
  const [deleteDialog, setDeleteDialog] =
    useState<ProductDeleteDialog | null>(null);
  const [addingInventory, setAddingInventory] = useState(false);
  const costsBySku = useMemo(
    () => new Map(costRecords.map((record) => [record.id, record.cost])),
    [costRecords],
  );
  const inventoryBySku = useMemo(
    () => new Map(inventoryRecords.map((record) => [record.id, record])),
    [inventoryRecords],
  );
  const products: AdminProduct[] = useMemo(
    () =>
      productRecords.map((product) => ({
        id: product.id,
        sku: product.id,
        name: product.name,
        price: product.price,
        cost: costsBySku.get(product.id) ?? null,
        quantity: inventoryBySku.get(product.id)?.quantity ?? 0,
      })),
    [costsBySku, inventoryBySku, productRecords],
  );
  const reports: AdminLossReport[] = useMemo(
    () =>
      lossRecords.map((report) => ({
        id: report.id,
        sku: report.stockId,
        product:
          productRecords.find((product) => product.id === report.stockId)
            ?.name ?? report.stockId,
        quantity: report.quantity,
        reason: report.notes,
        status: report.status === "Pending review" ? "Pending" : report.status,
      })),
    [lossRecords, productRecords],
  );

  const { totalUnits, inventoryValue, lowStockCount, pendingReports } =
    useMemo(() => {
      let units = 0;
      let value = 0;
      let lowStock = 0;

      for (const product of products) {
        units += product.quantity;
        value += product.quantity * (product.cost ?? 0);

        const minimum =
          inventoryBySku.get(product.id)?.minimum ?? Number.POSITIVE_INFINITY;
        if (product.quantity < minimum) lowStock += 1;
      }

      return {
        totalUnits: units,
        inventoryValue: value,
        lowStockCount: lowStock,
        pendingReports: reports.filter((report) => report.status === "Pending")
          .length,
      };
    }, [products, inventoryBySku, reports]);

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();

    return products.filter(
      (product) =>
        product.name.toLowerCase().includes(term) ||
        product.sku.toLowerCase().includes(term),
    );
  }, [products, search]);

  async function saveProduct(id: string) {
    const name = editName.trim();
    const price = Number(editPrice);
    const costText = editCost.trim();
    const cost = costText ? Number(costText) : null;
    const inventory = inventoryBySku.get(id);
    const quantity = Number(editQuantity);

    if (!name || name.length > 120) {
      setActionError("Enter a product name up to 120 characters.");
      return;
    }
    if (!Number.isFinite(price) || price < 0 || price > 100_000_000) {
      setActionError("Enter a sale price between $0 and $100,000,000.");
      return;
    }
    if (
      cost !== null &&
      (!Number.isFinite(cost) || cost < 0 || cost > 100_000_000)
    ) {
      setActionError("Enter a unit cost between $0 and $100,000,000.");
      return;
    }
    if (
      inventory &&
      (!editQuantity.trim() ||
        !Number.isSafeInteger(quantity) ||
        quantity < 0 ||
        quantity > 1_000_000 ||
        (inventory.reserved ?? 0) > quantity)
    ) {
      setActionError(
        "Enter a whole-number quantity of at least the reserved stock, up to 1,000,000.",
      );
      return;
    }

    setSaving(true);
    setActionError("");
    setActionMessage("");
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "products", id), { name, price });
      if (inventory) {
        batch.update(doc(db, "inventory", id), { name, quantity });
      }
      const costRef = doc(db, "productCosts", id);
      if (cost === null) {
        batch.delete(costRef);
      } else {
        batch.set(costRef, { cost });
      }
      await batch.commit();
      setEditingId(null);
      setEditName("");
      setEditPrice("");
      setEditCost("");
      setEditQuantity("");
      setActionMessage(`Product ${id} was updated.`);
    } catch (error) {
      console.error("Could not update product details.", error);
      setActionError(
        "Product details could not be updated. Check your access and connection.",
      );
    } finally {
      setSaving(false);
    }
  }

  function getProductDeleteBlockMessage(product: AdminProduct) {
    const inventory = inventoryBySku.get(product.id);
    const reserved = inventory?.reserved ?? 0;
    if (reserved > 0) {
      return `Cannot delete ${product.sku} while ${reserved} unit(s) are reserved for unfulfilled orders.`;
    }
    if (
      lossRecords.some(
        (report) =>
          report.stockId === product.id && report.status === "Pending review",
      )
    ) {
      return `Resolve pending loss reports for ${product.sku} before deleting it.`;
    }
    return null;
  }

  function requestProductDeletion(product: AdminProduct) {
    setActionError("");
    setActionMessage("");
    const blockMessage = getProductDeleteBlockMessage(product);
    setDeleteDialog({
      product,
      mode: blockMessage ? "blocked" : "confirm",
      message:
        blockMessage ??
        `Delete ${product.name} (${product.sku})? This removes its catalog, inventory, and unit-cost records. Historical records will remain.`,
    });
  }

  async function confirmProductDeletion(product: AdminProduct) {
    const blockMessage = getProductDeleteBlockMessage(product);
    if (blockMessage) {
      setDeleteDialog({ product, mode: "blocked", message: blockMessage });
      return;
    }

    setDeletingProduct(product.id);
    setActionError("");
    setActionMessage("");
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, "products", product.id));
      if (inventoryBySku.has(product.id)) {
        batch.delete(doc(db, "inventory", product.id));
      }
      batch.delete(doc(db, "productCosts", product.id));
      await batch.commit();
      setDeleteDialog(null);
      if (editingId === product.id) {
        setEditingId(null);
        setEditName("");
        setEditPrice("");
        setEditCost("");
        setEditQuantity("");
      }
      if (moistureEditingId === product.id) {
        setMoistureEditingId(null);
        setEditMoisture("");
      }
      setActionMessage(`${product.name} (${product.sku}) was deleted.`);
    } catch (error) {
      console.error("Could not delete product.", error);
      setDeleteDialog({
        product,
        mode: "error",
        message:
          error instanceof Error
            ? error.message
            : "Product could not be deleted. Check your access and connection.",
      });
    } finally {
      setDeletingProduct(null);
    }
  }

  async function saveTargetMoisture(id: string) {
    const targetMoistureContent = Number(editMoisture);
    setMoistureError("");
    setMoistureMessage("");

    if (editMoisture.trim() === "" || !Number.isFinite(targetMoistureContent) || targetMoistureContent < 0) {
      setMoistureError("Enter a finite, nonnegative target moisture percentage.");
      return;
    }

    if (!navigator.onLine) {
      setMoistureError("Connect to the internet before saving target moisture.");
      return;
    }

    setSavingMoisture(true);
    try {
      await updateDoc(doc(db, "products", id), { targetMoistureContent });
      setMoistureEditingId(null);
      setEditMoisture("");
      setMoistureMessage(`Target moisture for ${id} was saved.`);
    } catch (error) {
      console.error("Could not update target moisture.", error);
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : "";
      setMoistureError(
        code === "permission-denied"
          ? "Permission denied. Check your administrator role and the deployed Firestore rules."
          : code === "not-found"
            ? "This product no longer exists. Refresh the page and try again."
            : "Target moisture could not be saved. Check your connection and try again.",
      );
    } finally {
      setSavingMoisture(false);
    }
  }

  async function updateReport(
    id: string,
    status: "Approved" | "Rejected"
  ) {
    const report = reports.find((item) => item.id === id);
    const user = auth.currentUser;

    if (!report || report.status !== "Pending") return;
    if (!user) {
      setActionError("Sign in again before reviewing a loss report.");
      return;
    }

    setSaving(true);
    setActionError("");
    setActionMessage("");
    try {
      await runTransaction(db, async (transaction) => {
        const reportRef = doc(db, "yardLossReports", id);
        const reportSnapshot = await transaction.get(reportRef);
        if (!reportSnapshot.exists()) {
          throw new Error("This loss report no longer exists.");
        }

        const currentReport = reportSnapshot.data() as YardLossRecord;
        if (currentReport.status !== "Pending review") {
          throw new Error("This loss report has already been reviewed.");
        }

        if (status === "Approved") {
          const inventoryRef = doc(db, "inventory", currentReport.stockId);
          const inventorySnapshot = await transaction.get(inventoryRef);
          if (!inventorySnapshot.exists()) {
            throw new Error("The reported inventory item could not be found.");
          }

          const quantity = inventorySnapshot.data().quantity;
          if (
            typeof quantity !== "number" ||
            quantity < currentReport.quantity
          ) {
            throw new Error(
              "There is not enough inventory to approve this report.",
            );
          }
          transaction.update(inventoryRef, {
            quantity: quantity - currentReport.quantity,
          });
        }

        transaction.update(reportRef, {
          status,
          reviewedBy: user.uid,
          reviewedAt: serverTimestamp(),
        });
      });
      setActionMessage(`Loss report ${id} was ${status.toLowerCase()}.`);
    } catch (error) {
      console.error("Could not review loss report.", error);
      setActionError(
        error instanceof Error
          ? error.message
          : "The loss report could not be updated.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="workspace-page flex-1 space-y-7 text-[var(--text-primary)]">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Admin Dashboard</h1>
      </header>

      {actionError && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {actionError}
        </p>
      )}
      {actionMessage && (
        <p role="status" className="text-sm text-[var(--success)]">
          {actionMessage}
        </p>
      )}
      {(productsError || costsError || lossesError || inventoryError) && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {productsError || costsError || lossesError || inventoryError}
        </p>
      )}
      {!productsLoading &&
        !inventoryLoading &&
        productRecords.length === 0 &&
        inventoryRecords.length === 0 && (
          <section className={cardClass}>
            <h2 className="text-lg font-semibold">No inventory records</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Add a product and its opening stock to start the inventory.
            </p>
          </section>
        )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
          <p className="text-sm text-[var(--text-muted)]">
            Inventory Cost Value
          </p>
          <p className="mt-2 text-3xl font-bold">{money(inventoryValue)}</p>
        </div>

        <div className={cardClass}>
          <p className="text-sm text-[var(--text-muted)]">
            Pending Loss Reports
          </p>
          <p className="mt-2 text-3xl font-bold">{pendingReports}</p>
        </div>
      </section>

      <section className={cardClass}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Inventory Management</h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-sm font-semibold text-[var(--warning)]">
              {lowStockCount} low-stock product(s)
            </span>
            <button
              type="button"
              onClick={() => setAddingInventory(true)}
              className={primaryButton}
            >
              Add inventory
            </button>
          </div>
        </div>

        <label
          htmlFor="admin-inventory-search"
          className="mb-2 block text-sm font-semibold"
        >
          Search Inventory
        </label>
        <input
          id="admin-inventory-search"
          type="search"
          placeholder="Search by product name or SKU..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className={inputClass}
        />

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[1040px] text-left text-sm">
            <thead className="bg-[var(--surface-muted)] text-[var(--text-secondary)]">
              <tr>
                <th className="p-3">SKU</th>
                <th className="p-3">Product</th>
                <th className="p-3">Sale Price</th>
                <th className="p-3">Unit Cost</th>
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
                  <td className="p-3">
                    {editingId === product.id ? (
                      <input
                        type="text"
                        maxLength={120}
                        value={editName}
                        onChange={(event) => setEditName(event.target.value)}
                        aria-label={`Product name for ${product.sku}`}
                        className="w-48 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-muted)] px-2 py-2 text-[var(--text-primary)]"
                      />
                    ) : (
                      product.name
                    )}
                  </td>
                  <td className="p-3">
                    {editingId === product.id ? (
                      <input
                        type="number"
                        min={0}
                        max={100_000_000}
                        step="0.01"
                        value={editPrice}
                        onChange={(event) => setEditPrice(event.target.value)}
                        aria-label={`Sale price for ${product.name}`}
                        className="w-32 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-muted)] px-2 py-2 text-[var(--text-primary)]"
                      />
                    ) : (
                      money(product.price)
                    )}
                  </td>
                  <td className="p-3">
                    {editingId === product.id ? (
                      <input
                        type="number"
                        min={0}
                        max={100_000_000}
                        step="0.01"
                        value={editCost}
                        onChange={(event) => setEditCost(event.target.value)}
                        aria-label={`Unit cost for ${product.name}`}
                        className="w-32 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-muted)] px-2 py-2 text-[var(--text-primary)]"
                      />
                    ) : product.cost === null ? (
                      "—"
                    ) : (
                      money(product.cost)
                    )}
                  </td>
                  <td className="p-3">
                    {editingId === product.id ? (
                      inventoryBySku.has(product.id) ? (
                        <input
                          type="number"
                          min={inventoryBySku.get(product.id)?.reserved ?? 0}
                          max={1_000_000}
                          step={1}
                          value={editQuantity}
                          onChange={(event) =>
                            setEditQuantity(event.target.value)
                          }
                          aria-label={`Available stock quantity for ${product.name}`}
                          className="w-24 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-muted)] px-2 py-2 text-[var(--text-primary)]"
                        />
                      ) : (
                        <span className="text-[var(--text-muted)]">
                          No stock record
                        </span>
                      )
                    ) : (
                      inventoryBySku.has(product.id) ? (
                        <span
                          className={
                            product.quantity <
                            (inventoryBySku.get(product.id)?.minimum ??
                              Number.POSITIVE_INFINITY)
                              ? "font-semibold text-[var(--warning)]"
                              : "font-semibold text-[var(--accent)]"
                          }
                        >
                          {product.quantity.toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">
                          No stock record
                        </span>
                      )
                    )}
                  </td>
                  <td className="p-3">
                    {editingId === product.id ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => saveProduct(product.id)}
                          disabled={saving || deletingProduct !== null}
                          className={`${primaryButton} disabled:opacity-50`}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditName("");
                            setEditPrice("");
                            setEditCost("");
                            setEditQuantity("");
                          }}
                          className="rounded-lg border border-[var(--border-hover)] px-3 py-2 text-sm hover:bg-[var(--surface-raised)]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={saving || deletingProduct !== null}
                          onClick={() => {
                            setEditingId(product.id);
                            setEditName(product.name);
                            setEditPrice(String(product.price));
                            setEditCost(
                              product.cost === null ? "" : String(product.cost),
                            );
                            setEditQuantity(
                              inventoryBySku.has(product.id)
                                ? String(product.quantity)
                                : "",
                            );
                            setActionError("");
                            setActionMessage("");
                          }}
                          className={`${primaryButton} disabled:opacity-50`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={saving || deletingProduct !== null}
                          onClick={() => requestProductDeletion(product)}
                          aria-label={`Delete ${product.sku}`}
                          className="rounded-lg border border-[var(--danger)] px-3 py-2 text-sm font-semibold text-[var(--danger)] hover:bg-[var(--danger-surface)] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {deletingProduct === product.id
                            ? "Deleting…"
                            : "Delete"}
                        </button>
                      </div>
                    )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filteredProducts.length === 0 && (
              <p className="py-8 text-center text-sm text-[var(--text-muted)]">
                No matching products found.
              </p>
            )}
          </div>
        </section>

        <section className={cardClass}>
          <h2 className="text-xl font-bold">Product Target Moisture</h2>
          {moistureError && <p role="alert" className="mt-3 text-sm text-red-500">{moistureError}</p>}
          {moistureMessage && <p role="status" className="mt-3 text-sm text-green-600">{moistureMessage}</p>}
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="bg-[var(--surface-muted)] text-[var(--text-secondary)]">
                <tr><th className="p-3">SKU</th><th className="p-3">Product</th><th className="p-3">Target moisture</th><th className="p-3">Action</th></tr>
              </thead>
              <tbody>
                {productRecords.map((product) => (
                  <tr key={product.id} className="border-t border-[var(--border)]">
                    <td className="p-3 font-medium">{product.id}</td>
                    <td className="p-3">{product.name}</td>
                    <td className="p-3">
                      {moistureEditingId === product.id ? (
                        <input type="number" min="0" step="any" value={editMoisture}
                          onChange={(event) => setEditMoisture(event.target.value)}
                          aria-label={`Target moisture percentage for ${product.name}`}
                          className="w-28 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-muted)] px-2 py-2 text-[var(--text-primary)]" />
                      ) : typeof product.targetMoistureContent === "number" && Number.isFinite(product.targetMoistureContent) && product.targetMoistureContent >= 0 ? (
                        `${product.targetMoistureContent}%`
                      ) : "Not configured"}
                    </td>
                    <td className="p-3">
                      {moistureEditingId === product.id ? (
                        <div className="flex gap-2">
                          <button type="button" disabled={savingMoisture} onClick={() => saveTargetMoisture(product.id)} className={`${primaryButton} disabled:opacity-50`}>{savingMoisture ? "Saving…" : "Save"}</button>
                          <button type="button" disabled={savingMoisture} onClick={() => { setMoistureEditingId(null); setEditMoisture(""); setMoistureError(""); }} className="rounded-lg border border-[var(--border-hover)] px-3 py-2 text-sm hover:bg-[var(--surface-raised)] disabled:opacity-50">Cancel</button>
                        </div>
                      ) : (
                        <button type="button" disabled={savingMoisture} onClick={() => { setMoistureEditingId(product.id); setEditMoisture(typeof product.targetMoistureContent === "number" && Number.isFinite(product.targetMoistureContent) && product.targetMoistureContent >= 0 ? String(product.targetMoistureContent) : ""); setMoistureError(""); setMoistureMessage(""); }} className={`${primaryButton} disabled:opacity-50`}>Edit target</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!productsLoading && productRecords.length === 0 && <p className="py-8 text-center text-sm text-[var(--text-muted)]">No products available.</p>}
          </div>
        </section>

        <section className={cardClass}>
          <h2 className="text-xl font-bold">
            Loss Report Approval Queue
          </h2>

          <div className="space-y-3">
            {productsLoading && (
              <p role="status" className="text-sm text-[var(--text-muted)]">
                Loading inventory…
              </p>
            )}
            {reports.map((report) => (
              <div
                key={report.id}
                className="flex flex-col gap-4 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-1">
                  <p className="font-semibold">
                    {report.product}
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    {report.sku} · {report.quantity} unit(s)
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Reason: {report.reason}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={
                      report.status === "Approved"
                        ? "text-sm font-semibold text-[var(--accent)]"
                        : report.status === "Rejected"
                          ? "text-sm font-semibold text-red-500"
                          : "text-sm font-semibold text-amber-500"
                    }
                  >
                    {report.status}
                  </span>

                  {report.status === "Pending" && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          updateReport(report.id, "Approved");
                        }}
                        disabled={saving}
                        className={`${primaryButton} disabled:opacity-50`}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => updateReport(report.id, "Rejected")}
                        disabled={saving}
                        className="rounded-lg bg-[var(--danger-strong)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--danger-strong)] disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      {addingInventory && (
        <AddInventoryDialog
          products={productRecords}
          inventory={inventoryRecords}
          onClose={() => setAddingInventory(false)}
          onSaved={(message) => {
            setAddingInventory(false);
            setActionError("");
            setActionMessage(message);
          }}
        />
      )}
      {deleteDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              deletingProduct === null
            ) {
              setDeleteDialog(null);
            }
          }}
        >
          <section
            className="w-full max-w-lg -translate-y-80 rounded-xl bg-[var(--surface)] p-6 text-[var(--text-primary)] shadow-xl"
            role={deleteDialog.mode === "confirm" ? "dialog" : "alertdialog"}
            aria-modal="true"
            aria-labelledby="product-delete-title"
            aria-describedby="product-delete-message"
          >
            <h2 id="product-delete-title" className="text-xl font-bold">
              {deleteDialog.mode === "confirm"
                ? "Delete product?"
                : deleteDialog.mode === "blocked"
                  ? "Product cannot be deleted"
                  : "Product deletion failed"}
            </h2>
            <div
              id="product-delete-message"
              className="mt-3 text-sm text-[var(--text-secondary)]"
            >
              {deleteDialog.message}
            </div>
            <div className="mt-6 flex justify-end gap-3">
              {deleteDialog.mode === "confirm" ? (
                <>
                  <button
                    type="button"
                    disabled={deletingProduct !== null}
                    onClick={() => setDeleteDialog(null)}
                    className="rounded-lg border border-[var(--border-hover)] px-4 py-2 text-sm font-semibold hover:bg-[var(--surface-raised)] disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deletingProduct !== null}
                    onClick={() =>
                      void confirmProductDeletion(deleteDialog.product)
                    }
                    className="rounded-lg bg-[var(--danger-strong)] px-4 py-2 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-50"
                  >
                    {deletingProduct === deleteDialog.product.id
                      ? "Deleting…"
                      : "Delete product"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setDeleteDialog(null)}
                  className="rounded-lg border border-[var(--border-hover)] px-4 py-2 text-sm font-semibold hover:bg-[var(--surface-raised)]"
                >
                  Close
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
